import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { io } from 'socket.io-client';
import './styles.css';

const SERVER_URL = import.meta.env.VITE_SERVER_URL
  ?? `${window.location.protocol}//${window.location.hostname}:3000`;

const PIECES = {
  p: '\u265F', r: '\u265C', n: '\u265E', b: '\u265D', q: '\u265B', k: '\u265A',
  P: '\u2659', R: '\u2656', N: '\u2658', B: '\u2657', Q: '\u2655', K: '\u2654',
};

function fenToBoard(fen) {
  const placement = fen.split(' ')[0];
  return placement.split('/').map((rank) => {
    const row = [];
    for (const char of rank) {
      if (/\d/.test(char)) {
        for (let i = 0; i < Number(char); i += 1) row.push('');
      } else {
        row.push(char);
      }
    }
    return row;
  });
}

function squareName(row, col) {
  return `${'abcdefgh'[col]}${8 - row}`;
}

function copyToClipboard(text) {
  navigator.clipboard?.writeText(text).catch(() => {});
}

function rememberSeat(roomId, { color, playerId, opponentId, spectatorLink, state, token }) {
  if (color) sessionStorage.setItem(`room:${roomId}:color`, color);
  if (playerId) sessionStorage.setItem(`room:${roomId}:playerId`, playerId);
  if (opponentId) sessionStorage.setItem(`room:${roomId}:opponentId`, opponentId);
  sessionStorage.setItem(`room:${roomId}:spectatorLink`, spectatorLink ?? `/spectate/${roomId}`);
  if (token) sessionStorage.setItem(`room:${roomId}:token`, token);
  if (state) sessionStorage.setItem(`room:${roomId}:initialState`, JSON.stringify(state));
}

function secondsLeft(deadline, now) {
  if (!deadline) return 0;
  return Math.max(0, Math.ceil((deadline - now) / 1000));
}

function useSocket() {
  const socketRef = useRef(null);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    const socket = io(SERVER_URL, { transports: ['websocket', 'polling'] });
    socketRef.current = socket;

    socket.on('connect', () => setConnected(true));
    socket.on('disconnect', () => setConnected(false));

    return () => socket.disconnect();
  }, []);

  return { socket: socketRef.current, connected };
}

function App() {
  const { socket, connected } = useSocket();
  const [route, setRoute] = useState(() => window.location.pathname);

  useEffect(() => {
    const onPopState = () => setRoute(window.location.pathname);
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  function navigate(path) {
    window.history.pushState({}, '', path);
    setRoute(path);
  }

  const page = useMemo(() => {
    if (route.startsWith('/game/')) {
      return <GamePage socket={socket} roomId={route.replace('/game/', '')} mode="player" />;
    }
    if (route.startsWith('/spectate/')) {
      return <GamePage socket={socket} roomId={route.replace('/spectate/', '')} mode="spectator" />;
    }
    if (route.startsWith('/join/')) {
      return <JoinPrivatePage socket={socket} roomId={route.replace('/join/', '')} navigate={navigate} />;
    }
    if (route === '/history') {
      return <HistoryPage />;
    }
    return <HomePage socket={socket} navigate={navigate} />;
  }, [route, socket]);

  return (
    <>
      <header className="nav">
        <button className="link" onClick={() => navigate('/')}>Head 2 Head Chess</button>
        <button className="link" onClick={() => navigate('/history')}>Game history</button>
        <span className={connected ? 'status online' : 'status offline'}>
          {connected ? 'WS connected' : 'WS disconnected'}
        </span>
      </header>
      {page}
    </>
  );
}

function HomePage({ socket, navigate }) {
  const [playerId, setPlayerId] = useState('Gosho');
  const [message, setMessage] = useState('');
  const [privateRoom, setPrivateRoom] = useState(null);

  useEffect(() => {
    if (!socket) return;

    const onQueueJoined = ({ position }) => setMessage(`You joined the queue. Position: ${position}`);
    const onGameJoined = ({ roomId, color, opponentId, spectatorLink, state, token }) => {
      rememberSeat(roomId, {
        color,
        playerId,
        opponentId: opponentId ?? 'Unknown',
        spectatorLink,
        state,
        token,
      });
      navigate(`/game/${roomId}`);
    };
    const onPrivateCreated = ({ roomId, color, token }) => {
      rememberSeat(roomId, { color, playerId, token });
      setPrivateRoom({ roomId });
      setMessage('Private room created. Send the invite link to another player.');
    };
    const onError = ({ message }) => setMessage(message || 'Socket error.');

    socket.on('queue:joined', onQueueJoined);
    socket.on('game:joined', onGameJoined);
    socket.on('room:private_created', onPrivateCreated);
    socket.on('error', onError);

    return () => {
      socket.off('queue:joined', onQueueJoined);
      socket.off('game:joined', onGameJoined);
      socket.off('room:private_created', onPrivateCreated);
      socket.off('error', onError);
    };
  }, [socket, navigate, playerId]);

  function joinQueue() {
    if (!playerId.trim()) return setMessage('Enter player name first.');
    socket?.emit('queue:join', { playerId: playerId.trim() });
  }

  function createPrivateRoom() {
    if (!playerId.trim()) return setMessage('Enter player name first.');
    socket?.emit('room:create_private', { playerId: playerId.trim() });
  }

  const fullInviteLink = privateRoom
    ? `${window.location.origin}/join/${privateRoom.roomId}`
    : '';

  return (
    <main className="page">
      <section className="hero card">
        <h1>Head 2 Head Chess</h1>
        <p>Real-time chess with matchmaking, private rooms, spectators and completed-game history.</p>
        <label>
          Player name
          <input value={playerId} onChange={(e) => setPlayerId(e.target.value)} placeholder="Example: Pesho" />
        </label>
        <div className="actions">
          <button onClick={joinQueue}>Join matchmaking queue</button>
          <button className="secondary" onClick={createPrivateRoom}>Create private room</button>
        </div>
        {message && <p className="message">{message}</p>}
      </section>

      {privateRoom && (
        <section className="card">
          <h2>Private invite created</h2>
          <p>Room ID: <code>{privateRoom.roomId}</code></p>
          <p>Invite link:</p>
          <div className="copy-row">
            <input readOnly value={fullInviteLink} />
            <button onClick={() => copyToClipboard(fullInviteLink)}>Copy</button>
            <button className="secondary" onClick={() => navigate(`/game/${privateRoom.roomId}`)}>Open room</button>
          </div>
        </section>
      )}

      <section className="grid">
        <InfoCard title="Matchmaking" text="Two players join the queue. Each player is randomly assigned black or white" />
        <InfoCard title="Private room" text="One player creates a room, sends the link, and the second player joins as black." />
        <InfoCard title="Spectator mode" text="A spectator joins a room in read-only mode and receives the same game state updates." />
      </section>
    </main>
  );
}

function InfoCard({ title, text }) {
  return (
    <article className="card">
      <h2>{title}</h2>
      <p>{text}</p>
    </article>
  );
}

function JoinPrivatePage({ socket, roomId, navigate }) {
  const [playerId, setPlayerId] = useState('Pesho');
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!socket) return;
    const onGameJoined = ({ roomId, color, opponentId, spectatorLink, state, token }) => {
      rememberSeat(roomId, {
        color,
        playerId,
        opponentId: opponentId ?? 'Unknown',
        spectatorLink,
        state,
        token,
      });
      navigate(`/game/${roomId}`);
    };
    const onError = ({ message }) => setMessage(message || 'Could not join private room.');
    socket.on('game:joined', onGameJoined);
    socket.on('error', onError);
    return () => {
      socket.off('game:joined', onGameJoined);
      socket.off('error', onError);
    };
  }, [socket, navigate, playerId]);

  function joinRoom() {
    if (!playerId.trim()) return setMessage('Enter player name first.');
    socket?.emit('room:join_private', { roomId, playerId: playerId.trim() });
  }

  return (
    <main className="page narrow">
      <section className="card">
        <h1>Join private chess room</h1>
        <p>Room ID: <code>{roomId}</code></p>
        <label>
          Player name
          <input value={playerId} onChange={(e) => setPlayerId(e.target.value)} />
        </label>
        <div className="actions">
          <button onClick={joinRoom}>Join room</button>
        </div>
        {message && <p className="message">{message}</p>}
      </section>
    </main>
  );
}

function GamePage({ socket, roomId, mode }) {
  const [state, setState] = useState(() => {
    const saved = sessionStorage.getItem(`room:${roomId}:initialState`);
    return saved ? JSON.parse(saved) : null;
  });
  const [selected, setSelected] = useState(null);
  const [message, setMessage] = useState('');
  const [now, setNow] = useState(() => Date.now());
  const stateVersion = useRef(0);

  const playerColor = sessionStorage.getItem(`room:${roomId}:color`);
  const playerId = sessionStorage.getItem(`room:${roomId}:playerId`);
  const spectatorLink = `${window.location.origin}/spectate/${roomId}`;
  const isSpectator = mode === 'spectator';
  const mySide = playerColor === 'w' ? 'white' : playerColor === 'b' ? 'black' : null;

  useEffect(() => {
    if (!socket) return;

    const onState = (nextState) => {
      stateVersion.current += 1;
      setState(nextState);
    };
    const onMoveError = ({ message }) => setMessage(message || 'Illegal move.');
    const onGameOver = (result) => {
      setMessage(result.message || `Game over: ${result.outcome} (${result.reason})`);
    };
    const onSpectateJoined = () => setMessage('Spectator mode joined.');
    const onPlayerJoined = () => setMessage('Opponent joined. Game started.');
    const onRejoined = ({ color, opponentId, spectatorLink: link, state: nextState, token }) => {
      rememberSeat(roomId, {
        color,
        playerId: sessionStorage.getItem(`room:${roomId}:playerId`),
        opponentId,
        spectatorLink: link,
        state: nextState,
        token,
      });
      if (nextState) onState(nextState);
      if (nextState?.status === 'active') {
        setMessage((prev) => (
          prev.startsWith('Connection lost') || prev.startsWith('You lost connection')
            ? ''
            : prev
        ));
      }
    };
    const onError = ({ message }) => setMessage(message || 'Socket error.');
    const onSocketDisconnect = () => {
      if (!isSpectator) setMessage('Connection lost. Rejoining…');
    };

    function announce() {
      if (isSpectator) {
        socket.emit('spectate:join', { roomId });
        return;
      }
      const token = sessionStorage.getItem(`room:${roomId}:token`);
      if (token) socket.emit('game:rejoin', { roomId, token });
    }

    socket.on('game:state', onState);
    socket.on('move:error', onMoveError);
    socket.on('game:over', onGameOver);
    socket.on('spectate:joined', onSpectateJoined);
    socket.on('game:joined', onPlayerJoined);
    socket.on('game:rejoined', onRejoined);
    socket.on('error', onError);
    socket.on('disconnect', onSocketDisconnect);
    socket.on('connect', announce);
    if (socket.connected) announce();

    return () => {
      socket.off('game:state', onState);
      socket.off('move:error', onMoveError);
      socket.off('game:over', onGameOver);
      socket.off('spectate:joined', onSpectateJoined);
      socket.off('game:joined', onPlayerJoined);
      socket.off('game:rejoined', onRejoined);
      socket.off('error', onError);
      socket.off('disconnect', onSocketDisconnect);
      socket.off('connect', announce);
    };
  }, [socket, roomId, isSpectator]);

  useEffect(() => {
    const versionAtStart = stateVersion.current;
    let cancelled = false;
    async function fetchInitialState() {
      try {
        const response = await fetch(`${SERVER_URL}/api/spectate/${roomId}`);
        if (cancelled) return;
        if (response.ok) {
          if (stateVersion.current === versionAtStart) setState(await response.json());
          return;
        }
        setMessage(`Could not load room state (${response.status}).`);
      } catch {
        if (!cancelled) setMessage('Could not reach the game server for room state.');
      }
    }
    fetchInitialState();
    return () => {
      cancelled = true;
    };
  }, [roomId]);

  function handleSquareClick(square) {
    if (isSpectator) return setMessage('Spectators cannot move pieces.');
    if (!state || state.status !== 'active') return setMessage('Game is not active.');
    if (!playerColor) return setMessage('Open this page from matchmaking/private join so your color is known.');
    if (state.turn !== playerColor) return setMessage('It is not your turn.');

    if (!selected) {
      setSelected(square);
      setMessage(`Selected ${square}. Choose target square.`);
      return;
    }

    socket?.emit('game:move', {
      roomId,
      move: { from: selected, to: square, promotion: 'q' },
    });
    setSelected(null);
    setMessage('');
  }

  function resign() {
    socket?.emit('game:resign', { roomId });
  }

  function offerDraw() {
    socket?.emit('game:offer_draw', { roomId });
    setMessage('Draw offer sent.');
  }

  function acceptDraw() {
    socket?.emit('game:accept_draw', { roomId });
  }

  const whiteDown = state?.status === 'active' && state?.white && state.whiteConnected === false;
  const blackDown = state?.status === 'active' && state?.black && state.blackConnected === false;

  useEffect(() => {
    if (!whiteDown && !blackDown) return undefined;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [whiteDown, blackDown]);

  function disconnectLine(colorName, deadline, isSelf) {
    const left = secondsLeft(deadline, now);
    if (isSelf) return `You lost connection. Rejoin within ${left}s or the game is forfeited.`;
    return `${colorName} disconnected. ${left}s left to reconnect, then the game is forfeited.`;
  }

  return (
    <main className="page two-column">
      <section className="card board-panel">
        <div className="game-header">
          <div>
            <h1>{isSpectator ? 'Spectator board' : 'Game board'}</h1>
            <p className="muted">Room: <code>{roomId}</code></p>
          </div>
          <Badge>{isSpectator ? 'Spectator' : `${playerId ?? 'Player'} / ${playerColor === 'w' ? 'White' : playerColor === 'b' ? 'Black' : 'Unknown'}`}</Badge>
        </div>

        {state ? (
          <ChessBoard fen={state.fen} selected={selected} onSquareClick={handleSquareClick} orientation={playerColor === 'b' ? 'black' : 'white'} />
        ) : (
          <div className="loading">Waiting for game state...</div>
        )}
        {(whiteDown || blackDown) && (
          <div className="warn-box">
            {whiteDown && <p>{disconnectLine('White', state.whiteReconnectBy, !isSpectator && playerColor === 'w')}</p>}
            {blackDown && <p>{disconnectLine('Black', state.blackReconnectBy, !isSpectator && playerColor === 'b')}</p>}
          </div>
        )}
        {message && <p className="message">{message}</p>}
      </section>

      <aside className="card side-panel">
        <h2>Game info</h2>
        <p><strong>Status:</strong> {state?.status ?? 'unknown'}</p>
        <p><strong>Turn:</strong> {state?.turn === 'w' ? 'White' : state?.turn === 'b' ? 'Black' : '-'}</p>
        <p><strong>White:</strong> {state?.white ?? '-'}</p>
        <p><strong>Black:</strong> {state?.black ?? '-'}</p>
        <p><strong>Spectator link:</strong></p>
        <div className="copy-row compact">
          <input readOnly value={spectatorLink} />
          <button onClick={() => copyToClipboard(spectatorLink)}>Copy</button>
        </div>

        {!isSpectator && state?.status === 'active' && (
          <div className="actions vertical">
            <button className="danger" onClick={resign}>Resign</button>
            <button className="secondary" onClick={offerDraw}>Offer draw</button>
          </div>
        )}

        {state?.status === 'active' && state?.drawOffer && !isSpectator && state.drawOffer === mySide && (
          <div className="draw-box">
            <p>Draw offer sent. Waiting for the opponent.</p>
          </div>
        )}

        {state?.status === 'active' && state?.drawOffer && !isSpectator && state.drawOffer !== mySide && (
          <div className="draw-box">
            <p>{state.drawOffer} offered a draw.</p>
            <button onClick={acceptDraw}>Accept draw</button>
          </div>
        )}

        {state?.result && (
          <div className="result-box">
            <strong>Result:</strong> {state.result.outcome} / {state.result.reason}
          </div>
        )}

        <h2>Move history</h2>
        <ol className="moves">
          {(state?.moveHistory ?? []).map((move, index) => (
            <li key={`${move.san}-${index}`}>{move.san} <span className="muted">({move.color})</span></li>
          ))}
        </ol>

        <h2>PGN</h2>
        <pre className="pgn">{state?.pgn || 'No moves yet.'}</pre>
      </aside>
    </main>
  );
}

function ChessBoard({ fen, selected, onSquareClick, orientation }) {
  const board = fenToBoard(fen);
  const displayBoard = orientation === 'black'
    ? [...board].reverse().map((row) => [...row].reverse())
    : board;

  return (
    <div className="board">
      {displayBoard.map((row, displayRow) => row.map((piece, displayCol) => {
        const rowIndex = orientation === 'black' ? 7 - displayRow : displayRow;
        const colIndex = orientation === 'black' ? 7 - displayCol : displayCol;
        const square = squareName(rowIndex, colIndex);
        const isDark = (rowIndex + colIndex) % 2 === 1;
        const isSelected = selected === square;
        return (
          <button
            key={square}
            className={`square ${isDark ? 'dark' : 'light'} ${isSelected ? 'selected' : ''}`}
            onClick={() => onSquareClick(square)}
            title={square}
          >
            <span className={piece === piece.toUpperCase() ? 'white-piece' : 'black-piece'}>{PIECES[piece] ?? ''}</span>
            <small>{square}</small>
          </button>
        );
      }))}
    </div>
  );
}

function HistoryPage() {
  const [games, setGames] = useState([]);
  const [selectedGame, setSelectedGame] = useState(null);
  const [message, setMessage] = useState('');

  useEffect(() => {
    async function loadGames() {
      try {
        const response = await fetch(`${SERVER_URL}/api/games`);
        if (!response.ok) {
          throw new Error(`Server responded with ${response.status}`);
        }
        setGames(await response.json());
      } catch (err) {
        setMessage(`Could not load completed games. ${err.message}`);
      }
    }
    loadGames();
  }, []);

  async function openGame(roomId) {
    try {
      const response = await fetch(`${SERVER_URL}/api/games/${roomId}`);
      if (!response.ok) throw new Error();
      setSelectedGame(await response.json());
    } catch {
      setMessage('Could not load selected game.');
    }
  }

  return (
    <main className="page two-column">
      <section className="card">
        <h1>Completed games</h1>
        {message && <p className="message">{message}</p>}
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
              <tr key={game.id} onClick={() => openGame(game.room_id)}>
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
      </section>
      <aside className="card">
        <h2>Selected game</h2>
        {selectedGame ? (
          <>
            <p><strong>Room:</strong> {selectedGame.room_id}</p>
            <p><strong>Result:</strong> {selectedGame.outcome} / {selectedGame.reason}</p>
            <pre className="pgn">{selectedGame.pgn}</pre>
          </>
        ) : <p className="muted">Click a completed game to inspect its PGN.</p>}
      </aside>
    </main>
  );
}

function Badge({ children }) {
  return <span className="badge">{children}</span>;
}

createRoot(document.getElementById('root')).render(<App />);
