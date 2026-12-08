import { useEffect, useState } from 'react';
import { validatePlayerName } from '../config';
import { rememberSeat } from '../lib/session';

export default function JoinPrivatePage({ socket, connected, roomId, navigate }) {
  const [playerId, setPlayerId] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!socket) return undefined;

    const onGameJoined = ({ roomId: joinedRoomId, color, opponentId, spectatorLink, state, token }) => {
      rememberSeat(joinedRoomId, {
        color,
        playerId: playerId.trim(),
        opponentId: opponentId ?? 'Unknown',
        spectatorLink,
        state,
        token,
      });
      navigate(`/game/${joinedRoomId}`);
    };
    const onError = ({ message: text }) => setMessage(text || 'Could not join private room.');

    socket.on('game:joined', onGameJoined);
    socket.on('error', onError);
    return () => {
      socket.off('game:joined', onGameJoined);
      socket.off('error', onError);
    };
  }, [socket, navigate, playerId]);

  function joinRoom(event) {
    event.preventDefault();
    const problem = validatePlayerName(playerId);
    if (problem) return setMessage(problem);
    if (!socket?.connected) return setMessage('Not connected to the server yet.');
    setMessage('');
    socket.emit('room:join_private', { roomId, playerId: playerId.trim() });
    return undefined;
  }

  return (
    <main className="page narrow">
      <form className="card" onSubmit={joinRoom}>
        <h1>Join private chess room</h1>
        <p>Room ID: <code>{roomId}</code></p>
        <label>
          Player name
          <input
            value={playerId}
            onChange={(e) => setPlayerId(e.target.value)}
            placeholder="Example: Gosho"
            maxLength={20}
            autoComplete="nickname"
          />
        </label>
        <div className="actions">
          <button type="submit" disabled={!connected}>Join room</button>
        </div>
        {!connected && (
          <p className="muted" role="status">Connecting to the server... this can take up to a minute if it was asleep.</p>
        )}
        {message && <p className="message" role="status">{message}</p>}
      </form>
    </main>
  );
}
