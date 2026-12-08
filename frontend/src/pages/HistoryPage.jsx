import { useEffect, useState } from 'react';
import { SERVER_URL } from '../config';

export default function HistoryPage() {
  const [games, setGames] = useState([]);
  const [selectedGame, setSelectedGame] = useState(null);
  const [message, setMessage] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    async function loadGames() {
      try {
        const response = await fetch(`${SERVER_URL}/api/games`, { signal: controller.signal });
        if (!response.ok) throw new Error(`Server responded with ${response.status}`);
        setGames(await response.json());
      } catch (err) {
        if (err.name !== 'AbortError') setMessage(`Could not load completed games. ${err.message}`);
      }
    }
    loadGames();
    return () => controller.abort();
  }, []);

  async function openGame(roomId) {
    try {
      const response = await fetch(`${SERVER_URL}/api/games/${encodeURIComponent(roomId)}`);
      if (!response.ok) throw new Error();
      setSelectedGame(await response.json());
      setMessage('');
    } catch {
      setMessage('Could not load selected game.');
    }
  }

  return (
    <main className="page two-column">
      <section className="card">
        <h1>Completed games</h1>
        {message && <p className="message" role="status">{message}</p>}
        {games.length === 0 && !message ? (
          <p className="muted">No completed games yet.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Room</th>
                <th>White</th>
                <th>Black</th>
                <th>Outcome</th>
                <th>Reason</th>
                <th>Moves</th>
              </tr>
            </thead>
            <tbody>
              {games.map((game) => (
                <tr
                  key={game.id}
                  tabIndex={0}
                  className={selectedGame?.room_id === game.room_id ? 'active-row' : ''}
                  onClick={() => openGame(game.room_id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      openGame(game.room_id);
                    }
                  }}
                >
                  <td><code>{game.room_id.slice(0, 8)}...</code></td>
                  <td>{game.white_id}</td>
                  <td>{game.black_id}</td>
                  <td>{game.outcome}</td>
                  <td>{game.reason}</td>
                  <td>{game.move_count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
      <aside className="card">
        <h2>Selected game</h2>
        {selectedGame ? (
          <>
            <p><strong>Room:</strong> {selectedGame.room_id}</p>
            <p><strong>Result:</strong> {selectedGame.outcome} / {selectedGame.reason}</p>
            <pre className="pgn">{selectedGame.pgn || 'No moves.'}</pre>
          </>
        ) : <p className="muted">Click a completed game to inspect its PGN.</p>}
      </aside>
    </main>
  );
}
