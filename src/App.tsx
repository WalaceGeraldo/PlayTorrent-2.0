import { useState } from 'react'
import './App.css'

interface TorrentResult {
  title: string;
  magnet: string;
  seeders: number;
  leechers: number;
  size: string;
}

function App() {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<TorrentResult[]>([])
  const [loading, setLoading] = useState(false)
  const [streamUrl, setStreamUrl] = useState<string | null>(null)
  const [playingTitle, setPlayingTitle] = useState('')
  const [status, setStatus] = useState('')
  const [playingMagnet, setPlayingMagnet] = useState<string | null>(null)

  // Determine view based on hash
  const isPlayer = window.location.hash.startsWith('#player');

  // Player View Logic
  if (isPlayer) {
    const params = new URLSearchParams(window.location.search);
    const videoUrl = params.get('url');
    const title = params.get('title') || 'Reproduzindo';
    // const magnet = params.get('magnet'); // Not strictly needed here unless for specialized back logic

    const handleBack = () => {
      // Just close the window
      window.close();
    };

    return (
      <div className="player-container" style={{ height: '100vh', width: '100vw', background: '#000' }}>
        {/* Simple header or overlay could go here */}
        <video
          src={videoUrl || ''}
          controls
          autoPlay
          style={{ width: '100%', height: '100%' }}
        ></video>
        {/* Optional: Add a close/back button overlay if not using native window controls 
         <button onClick={handleBack} style={{position: 'absolute', top: 10, left: 10, zIndex: 10}}>Fechar</button>
         */}
      </div>
    );
  }

  // Search View Logic (default)
  const search = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!query) return;

    setLoading(true);
    setResults([]);
    try {
      const res = await (window as any).ipcRenderer.invoke('search-torrent', query);
      setResults(res);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }

  const play = async (magnet: string, title: string) => {
    setLoading(true);
    setStatus(`Abrindo player para: ${title}...`);
    try {
      // Invoke open-player-window instead of local playback
      await (window as any).ipcRenderer.invoke('open-player-window', { magnet, title });
      setStatus('Player aberto em nova janela.');
    } catch (err) {
      console.error(err);
      setStatus('Erro ao abrir player.');
    } finally {
      setLoading(false);
      // Clear status after a moment
      setTimeout(() => setStatus(''), 3000);
    }
  }

  return (
    <div className="container">
      <h1 className="app-title">Reprodutor de Torrent</h1>

      <form onSubmit={search} className="search-form">
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Busque por um filme..."
          className="search-input"
        />
        <button type="submit" className="search-btn" disabled={loading}>
          {loading ? 'Buscando...' : 'Buscar'}
        </button>
      </form>

      {status && <div className="status-msg">{status}</div>}

      <div className="results-list">
        {results.map((item, idx) => (
          <div key={idx} className="result-item">
            <div className="result-info">
              <div className="result-title">{item.title}</div>
              <div className="result-meta">
                Tamanho: {item.size} | Seeds: {item.seeders} | Peers: {item.leechers}
              </div>
            </div>
            <button onClick={() => play(item.magnet, item.title)} className="play-btn">
              Assistir Agora
            </button>
          </div>
        ))}
        {results.length === 0 && !loading && <div className="no-results">Nenhum resultado encontrado ou busca não iniciada.</div>}
      </div>
    </div>
  )
}

export default App
