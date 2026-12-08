import { useSocket } from './hooks/useSocket';
import { matchRoute, useRoute } from './hooks/useRoute';
import GamePage from './pages/GamePage';
import HistoryPage from './pages/HistoryPage';
import HomePage from './pages/HomePage';
import JoinPrivatePage from './pages/JoinPrivatePage';
import NotFoundPage from './pages/NotFoundPage';

function renderPage({ route, socket, connected, navigate }) {
  const { name, param } = matchRoute(route);

  switch (name) {
    case '':
      return <HomePage socket={socket} connected={connected} navigate={navigate} />;
    case 'game':
      return param ? <GamePage key={param} socket={socket} roomId={param} mode="player" /> : <NotFoundPage navigate={navigate} />;
    case 'spectate':
      return param ? <GamePage key={`s-${param}`} socket={socket} roomId={param} mode="spectator" /> : <NotFoundPage navigate={navigate} />;
    case 'join':
      return param ? <JoinPrivatePage socket={socket} connected={connected} roomId={param} navigate={navigate} /> : <NotFoundPage navigate={navigate} />;
    case 'history':
      return <HistoryPage />;
    default:
      return <NotFoundPage navigate={navigate} />;
  }
}

export default function App() {
  const { socket, connected } = useSocket();
  const { route, navigate } = useRoute();

  return (
    <>
      <header className="nav">
        <button type="button" className="link" onClick={() => navigate('/')}>Head 2 Head Chess</button>
        <button type="button" className="link" onClick={() => navigate('/history')}>Game history</button>
        <span className={connected ? 'status online' : 'status offline'}>
          {connected ? 'WS connected' : 'WS disconnected'}
        </span>
      </header>
      {renderPage({ route, socket, connected, navigate })}
    </>
  );
}
