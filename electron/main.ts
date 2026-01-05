
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { searchTPB } from './search'
import { startStream, stopStream } from './torrent'

import * as electron from 'electron'

// Handle default export interop for Electron
const electronAPI = (electron as any).default || electron

const __dirname = path.dirname(fileURLToPath(import.meta.url))

// Environment check to prevent crash when running in Node (vite launcher issue)
if (!electronAPI.app) {
  console.log('Detected Node.js environment. Waiting for Electron launch...')
  // Keep alive to prevent vite from restarting/exiting
  setInterval(() => { }, 100000)
} else {
  // We are in Electron
  const { app, BrowserWindow, ipcMain } = electronAPI

  // The built directory structure
  //
  // ├─┬─┬ dist
  // │ │ └── index.html
  // │ │
  // │ ├─┬ dist-electron
  // │ │ ├── main.js
  // │ │ └── preload.mjs
  // │
  process.env.APP_ROOT = path.join(__dirname, '..')

  // 🚧 Use ['ENV_NAME'] avoid vite:define plugin - Vite@2.x
  const VITE_DEV_SERVER_URL = process.env['VITE_DEV_SERVER_URL']
  const MAIN_DIST = path.join(process.env.APP_ROOT, 'dist-electron')
  const RENDERER_DIST = path.join(process.env.APP_ROOT, 'dist')

  process.env.VITE_PUBLIC = VITE_DEV_SERVER_URL ? path.join(process.env.APP_ROOT, 'public') : RENDERER_DIST

  let win: any | null

  function createWindow() {
    win = new BrowserWindow({
      icon: path.join(process.env.VITE_PUBLIC, 'electron-vite.svg'),
      webPreferences: {
        preload: path.join(__dirname, 'preload.mjs'),
      },
    })

    // Test active push message to Renderer-process.
    win.webContents.on('did-finish-load', () => {
      win?.webContents.send('main-process-message', (new Date).toLocaleString())
    })

    if (VITE_DEV_SERVER_URL) {
      win.loadURL(VITE_DEV_SERVER_URL)
    } else {
      // win.loadFile('dist/index.html')
      win.loadFile(path.join(RENDERER_DIST, 'index.html'))
    }
  }

  // Quit when all windows are closed, except on macOS. There, it's common
  // for applications and their menu bar to stay active until the user quits
  // explicitly with Cmd + Q.
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit()
      win = null
    }
  })

  app.on('activate', () => {
    // On OS X it's common to re-create a window in the app when the
    // dock icon is clicked and there are no other windows open.
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow()
    }
  })

  // IPC Handlers
  ipcMain.handle('search-torrent', async (_event, query) => {
    return await searchTPB(query);
  });

  ipcMain.handle('play-torrent', async (_event, magnet) => {
    return await startStream(magnet);
  });

  ipcMain.handle('stop-torrent', async (_event, magnet) => {
    return await stopStream(magnet);
  });

  ipcMain.handle('open-player-window', async (_event, { magnet, title }) => {
    try {
      // Start the stream first
      const { url, fileName } = await startStream(magnet);

      // Create new window
      let playerWin: any = new BrowserWindow({
        width: 800,
        height: 600,
        title: title || fileName,
        backgroundColor: '#000', // Black background for video
        webPreferences: {
          preload: path.join(__dirname, 'preload.mjs'),
        },
      });

      // Construct URL for player route
      const playerUrl = new URL(VITE_DEV_SERVER_URL || `file://${path.join(RENDERER_DIST, 'index.html')}`);
      playerUrl.hash = '#player';
      playerUrl.searchParams.set('url', url);
      playerUrl.searchParams.set('title', title);
      // playerUrl.searchParams.set('magnet', magnet); // Avoid passing long magnet link in URL to prevent 403/length limits

      playerWin.loadURL(playerUrl.href);

      // Handle window close to stop torrent
      playerWin.on('closed', () => {
        stopStream(magnet);
        playerWin = null;
      });

      return { success: true };
    } catch (err: any) {
      console.error('Failed to open player window:', err);
      throw err;
    }
  });

  app.whenReady().then(createWindow)
}
