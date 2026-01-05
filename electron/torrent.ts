import http from 'node:http';
import WebTorrent from 'webtorrent';

// Use a global client instance
// Casting to any to avoid strict TS issues if types are missing, usually WebTorrent has types
const client = new (WebTorrent as any)();


// Function to start streaming
export function startStream(magnetLink: string): Promise<{ url: string, fileName: string }> {
    return new Promise((resolve, reject) => {
        // Helper to handle the torrent once it's ready
        const onTorrentReady = (torrent: any) => {
            if (!torrent.files || torrent.files.length === 0) {
                reject(new Error('No files found in torrent'));
                return;
            }

            console.log('Torrent ready:', torrent.infoHash);

            // Find the largest file
            const file = torrent.files.reduce((a: any, b: any) => a.length > b.length ? a : b);

            // Create HTTP server to stream the file manually since torrent.createServer is failing
            let server: any;


            // Import http module dynamically or assume global in Node environment? 
            // Better to use require('http') since we are in Electron Main (Node)
            // const http = require('http'); // Removed in favor of top-level import

            try {
                server = http.createServer((req: any, res: any) => {
                    const total = file.length;
                    const fileName = file.name;
                    const mimeType = fileName.endsWith('.mp4') ? 'video/mp4' :
                        fileName.endsWith('.mkv') ? 'video/x-matroska' :
                            fileName.endsWith('.webm') ? 'video/webm' : 'application/octet-stream';

                    if (req.headers.range) {
                        const range = req.headers.range;
                        const parts = range.replace(/bytes=/, "").split("-");
                        const partialstart = parts[0];
                        const partialend = parts[1];
                        const start = parseInt(partialstart, 10);
                        const end = partialend ? parseInt(partialend, 10) : total - 1;
                        const chunksize = (end - start) + 1;

                        // Handle obscure edge case where start > end
                        if (start > end) {
                            res.writeHead(416, { 'Content-Range': `bytes */${total}` });
                            res.end();
                            return;
                        }

                        const fileStream = file.createReadStream({ start, end });
                        res.writeHead(206, {
                            'Content-Range': 'bytes ' + start + '-' + end + '/' + total,
                            'Accept-Ranges': 'bytes',
                            'Content-Length': chunksize,
                            'Content-Type': mimeType
                        });
                        fileStream.pipe(res);

                        // Handle stream errors
                        fileStream.on('error', (err: any) => {
                            console.error('Stream error:', err);
                            res.end();
                        });
                    } else {
                        res.writeHead(200, { 'Content-Length': total, 'Content-Type': mimeType });
                        file.createReadStream().pipe(res);
                    }
                });
            } catch (err) {
                console.warn('Manual server creation failed:', err);
                reject(err);
                return;
            }

            if (!server) {
                reject(new Error('Failed to create server'));
                return;
            }

            // Attach server to torrent object so we can close it later if needed (though we remove torrent which closes streams?)
            // We should probably explicitly close server when torrent is removed.
            // For now, let's store it.
            (torrent as any).server = server;

            // If server is not listening, listen. If it is, just use it.
            const onServerReady = () => {
                const port = (server.address() as any).port;
                const url = `http://localhost:${port}`;
                console.log('Streaming at:', url);
                resolve({ url: url, fileName: file.name });
            };

            if (server.listening) {
                onServerReady();
            } else {
                server.listen(0, () => {
                    onServerReady();
                });
                server.on('error', (err: any) => {
                    console.error('Server error:', err);
                    reject(err);
                });
            }
        };

        const addNew = () => {
            console.log('Adding new torrent session...');
            try {
                client.add(magnetLink, {
                    // path: 'tmp/downloads' 
                }, (torrent) => {
                    onTorrentReady(torrent);
                });
            } catch (e) {
                console.error('Exception adding torrent:', e);
                reject(e);
            }
        };

        // Check for existing torrent using magnet link
        // Note: client.get() can return null, undefined, or the object.
        const checkExisting = async () => {
            let existing = client.get(magnetLink);
            if (existing && typeof (existing as any).then === 'function') {
                try { existing = await existing; } catch (e) { console.warn(e); }
            }
            return existing;
        };

        checkExisting().then((existing) => {
            if (existing) {
                console.log('Found existing torrent infoHash:', existing.infoHash || 'undefined');
                console.log('Removing existing torrent object.');

                client.remove(existing as any, (err) => {
                    if (err) {
                        console.warn('Error during removal callback:', err);
                    } else {
                        console.log('Removal successful.');
                    }
                    addNew();
                });
            } else {
                console.log('No existing torrent found. Adding new.');
                addNew();
            }
        });

        client.on('error', (err) => {
            console.error('Client global error:', err);
            // Don't reject global client error here as it might be unrelated to this specific add
        });
    });
}

export async function stopStream(magnetLink: string): Promise<boolean> {
    return new Promise(async (resolve) => {
        let existing = client.get(magnetLink);
        if (existing && typeof (existing as any).then === 'function') {
            try {
                existing = await existing;
            } catch (e) {
                console.warn('Error resolving existing torrent in stopStream:', e);
            }
        }

        if (!existing) {
            resolve(true);
            return;
        }

        console.log('Stopping stream for:', magnetLink);
        // Use object if possible
        client.remove(existing as any, (err) => {
            if (err) {
                console.error('Error stopping stream:', err);
                resolve(false);
            } else {
                console.log('Stream stopped successfully.');
                resolve(true);
            }
        });
    });
}
