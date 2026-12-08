import { useEffect, useRef, useState } from 'react';
import Badge from '../components/Badge';
import ChessBoard from '../components/ChessBoard';
import MoveList from '../components/MoveList';
import PromotionPicker from '../components/PromotionPicker';
import { SERVER_URL } from '../config';
import { fenToBoard, isPromotionMove, pieceAt, pieceColor } from '../lib/chess';
import { getSavedState, getSeat, rememberSeat } from '../lib/session';
import { copyToClipboard, secondsLeft } from '../lib/utils';

export default function GamePage({ socket, roomId, mode }) {
  const [state, setState] = useState(() => getSavedState(roomId));
  const [selected, setSelected] = useState(null);
  const [pendingPromotion, setPendingPromotion] = useState(null);
  const [message, setMessage] = useState('');
  const [now, setNow] = useState(() => Date.now());
  const stateVersion = useRef(0);

  const { color: playerColor, playerId } = getSeat(roomId);
  const spectatorLink = `${window.location.origin}/spectate/${roomId}`;
  const isSpectator = mode === 'spectator';
  const mySide = playerColor === 'w' ? 'white' : playerColor === 'b' ? 'black' : null;

  // Listen for game events, and on every (re)connect rejoin the room or spectate it.
  useEffect(() => {
    if (!socket) return undefined;

    const onState = (nextState) => {
      stateVersion.current += 1;
      setState(nextState);
    };
    const onMoveError = ({ message: text }) => setMessage(text || 'Illegal move.');
    const onGameOver = (result) => {
      setMessage(result.message || `Game over: ${result.outcome} (${result.reason})`);
    };
    const onSpectateJoined = () => setMessage('Spectator mode joined.');
    const onPlayerJoined = () => setMessage('Opponent joined. Game started.');
    const onRejoined = ({ color, opponentId, spectatorLink: link, state: nextState, token }) => {
      rememberSeat(roomId, {
        color,
        playerId: getSeat(roomId).playerId,
        opponentId,
        spectatorLink: link,
        state: nextState,
        token,
      });
      if (nextState) onState(nextState);
      if (nextState?.status === 'active') {
        setMessage((prev) => (
          prev.startsWith('Connection lost') || prev.startsWith('You lost connection') ? '' : prev
        ));
      }
    };
    const onError = ({ message: text }) => setMessage(text || 'Socket error.');
    const onSocketDisconnect = () => {
      if (!isSpectator) setMessage('Connection lost. Rejoining…');
    };

    function announce() {
      if (isSpectator) {
        socket.emit('spectate:join', { roomId });
        return;
      }
      const { token } = getSeat(roomId);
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

  // Fetch the current state over REST as a fallback, unless a socket update already came in.
  useEffect(() => {
    const versionAtStart = stateVersion.current;
    const controller = new AbortController();
    async function fetchInitialState() {
      try {
        const response = await fetch(`${SERVER_URL}/api/spectate/${encodeURIComponent(roomId)}`, {
          signal: controller.signal,
        });
        if (response.ok) {
          const snapshot = await response.json();
          if (stateVersion.current === versionAtStart) setState(snapshot);
          return;
        }
        setMessage(`Could not load room state (${response.status}).`);
      } catch (err) {
        if (err.name !== 'AbortError') setMessage('Could not reach the game server for room state.');
      }
    }
    fetchInitialState();
    return () => controller.abort();
  }, [roomId]);

  // Only tick every second while a player is in the reconnect countdown.
  const whiteDown = state?.status === 'active' && state?.white && state.whiteConnected === false;
  const blackDown = state?.status === 'active' && state?.black && state.blackConnected === false;
  useEffect(() => {
    if (!whiteDown && !blackDown) return undefined;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [whiteDown, blackDown]);

  function sendMove(from, to, promotion) {
    const move = promotion ? { from, to, promotion } : { from, to };
    socket?.emit('game:move', { roomId, move });
    setSelected(null);
    setPendingPromotion(null);
    setMessage('');
  }

  function handleSquareClick(square) {
    if (isSpectator) return setMessage('Spectators cannot move pieces.');
    if (!state || state.status !== 'active') return setMessage('Game is not active.');
    if (!playerColor) return setMessage('Open this page from matchmaking/private join so your color is known.');
    if (state.turn !== playerColor) return setMessage('It is not your turn.');
    if (pendingPromotion) return setMessage('Choose a promotion piece first.');

    const board = fenToBoard(state.fen);
    const clickedIsOwn = pieceColor(pieceAt(board, square)) === playerColor;

    if (!selected) {
      if (!clickedIsOwn) return setMessage('Select one of your own pieces.');
      setSelected(square);
      return setMessage(`Selected ${square}. Choose target square.`);
    }

    if (square === selected) {
      setSelected(null);
      return setMessage('');
    }
    if (clickedIsOwn) {
      setSelected(square);
      return setMessage(`Selected ${square}. Choose target square.`);
    }

    if (isPromotionMove(board, selected, square)) {
      setPendingPromotion({ from: selected, to: square });
      return setMessage('');
    }
    return sendMove(selected, square);
  }

  function disconnectLine(colorName, deadline, isSelf) {
    const left = secondsLeft(deadline, now);
    if (isSelf) return `You lost connection. Rejoin within ${left}s or the game is forfeited.`;
    return `${colorName} disconnected. ${left}s left to reconnect, then the game is forfeited.`;
  }

  const seatLabel = playerColor === 'w' ? 'White' : playerColor === 'b' ? 'Black' : 'Unknown';

  return (
    <main className="page two-column">
      <section className="card board-panel">
        <div className="game-header">
          <div>
            <h1>{isSpectator ? 'Spectator board' : 'Game board'}</h1>
            <p className="muted">Room: <code>{roomId}</code></p>
          </div>
          <Badge>{isSpectator ? 'Spectator' : `${playerId ?? 'Player'} / ${seatLabel}`}</Badge>
        </div>

        {state ? (
          <ChessBoard
            fen={state.fen}
            selected={selected}
            onSquareClick={handleSquareClick}
            orientation={!isSpectator && playerColor === 'b' ? 'black' : 'white'}
          />
        ) : (
          <div className="loading">Waiting for game state...</div>
        )}

        {pendingPromotion && (
          <PromotionPicker
            color={playerColor}
            onPick={(piece) => sendMove(pendingPromotion.from, pendingPromotion.to, piece)}
            onCancel={() => {
              setPendingPromotion(null);
              setSelected(null);
            }}
          />
        )}

        {(whiteDown || blackDown) && (
          <div className="warn-box">
            {whiteDown && <p>{disconnectLine('White', state.whiteReconnectBy, !isSpectator && playerColor === 'w')}</p>}
            {blackDown && <p>{disconnectLine('Black', state.blackReconnectBy, !isSpectator && playerColor === 'b')}</p>}
          </div>
        )}
        {message && <p className="message" role="status">{message}</p>}
      </section>

      <aside className="card side-panel">
        <h2>Game info</h2>
        <p><strong>Status:</strong> {state?.status ?? 'unknown'}</p>
        <p><strong>Turn:</strong> {state?.turn === 'w' ? 'White' : state?.turn === 'b' ? 'Black' : '-'}</p>
        <p><strong>White:</strong> {state?.white ?? '-'}</p>
        <p><strong>Black:</strong> {state?.black ?? '-'}</p>
        <p><strong>Spectator link:</strong></p>
        <div className="copy-row compact">
          <input readOnly value={spectatorLink} aria-label="Spectator link" />
          <button type="button" onClick={() => copyToClipboard(spectatorLink)}>Copy</button>
        </div>

        {!isSpectator && state?.status === 'active' && (
          <div className="actions vertical">
            <button type="button" className="danger" onClick={() => socket?.emit('game:resign', { roomId })}>
              Resign
            </button>
            <button
              type="button"
              className="secondary"
              onClick={() => {
                socket?.emit('game:offer_draw', { roomId });
                setMessage('Draw offer sent.');
              }}
            >
              Offer draw
            </button>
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
            <button type="button" onClick={() => socket?.emit('game:accept_draw', { roomId })}>Accept draw</button>
          </div>
        )}

        {state?.result && (
          <div className="result-box">
            <strong>Result:</strong> {state.result.outcome} / {state.result.reason}
          </div>
        )}

        <h2>Move history</h2>
        <MoveList moveHistory={state?.moveHistory ?? []} />

        <h2>PGN</h2>
        <pre className="pgn">{state?.pgn || 'No moves yet.'}</pre>
      </aside>
    </main>
  );
}
