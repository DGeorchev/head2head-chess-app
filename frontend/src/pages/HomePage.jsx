import { useEffect, useState } from 'react';
import InfoCard from '../components/InfoCard';
import { validatePlayerName } from '../config';
import { rememberSeat } from '../lib/session';
import { copyToClipboard } from '../lib/utils';

export default function HomePage({ socket, connected, navigate }) {
  const [playerId, setPlayerId] = useState('');
  const [message, setMessage] = useState('');
  const [privateRoom, setPrivateRoom] = useState(null);

  useEffect(() => {
    if (!socket) return undefined;

    const onQueueJoined = ({ position }) => setMessage(`You joined the queue. Position: ${position}`);
    const onGameJoined = ({ roomId, color, opponentId, spectatorLink, state, token }) => {
      rememberSeat(roomId, {
        color,
        playerId: playerId.trim(),
        opponentId: opponentId ?? 'Unknown',
        spectatorLink,
        state,
        token,
      });
      navigate(`/game/${roomId}`);
    };
    const onPrivateCreated = ({ roomId, color, token }) => {
      rememberSeat(roomId, { color, playerId: playerId.trim(), token });
      setPrivateRoom({ roomId });
      setMessage('Private room created. Send the invite link to another player.');
    };
    const onError = ({ message: text }) => setMessage(text || 'Socket error.');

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

  function submit(event, emitName) {
    event.preventDefault();
    const problem = validatePlayerName(playerId);
    if (problem) return setMessage(problem);
    if (!socket?.connected) return setMessage('Not connected to the server yet.');
    setMessage('');
    socket.emit(emitName, { playerId: playerId.trim() });
    return undefined;
  }

  const fullInviteLink = privateRoom
    ? `${window.location.origin}/join/${privateRoom.roomId}`
    : '';

  return (
    <main className="page">
      <section className="hero card">
        <h1>Head 2 Head Chess</h1>
        <p>Real-time chess with matchmaking, private rooms, spectators and completed-game history.</p>
        <form onSubmit={(e) => submit(e, 'queue:join')}>
          <label>
            Player name
            <input
              value={playerId}
              onChange={(e) => setPlayerId(e.target.value)}
              placeholder="Example: Pesho"
              maxLength={20}
              autoComplete="nickname"
            />
          </label>
          <div className="actions">
            <button type="submit" disabled={!connected}>Join matchmaking queue</button>
            <button type="button" className="secondary" disabled={!connected} onClick={(e) => submit(e, 'room:create_private')}>
              Create private room
            </button>
          </div>
        </form>
        {!connected && (
          <p className="muted" role="status">Connecting to the server... this can take up to a minute if it was asleep.</p>
        )}
        {message && <p className="message" role="status">{message}</p>}
        <p className="muted hint">
          Trying it alone? Create a private room, then open the invite link in a second browser tab
          and join with another name.
        </p>
      </section>

      {privateRoom && (
        <section className="card">
          <h2>Private invite created</h2>
          <p>Room ID: <code>{privateRoom.roomId}</code></p>
          <p>Invite link:</p>
          <div className="copy-row">
            <input readOnly value={fullInviteLink} aria-label="Invite link" />
            <button type="button" onClick={() => copyToClipboard(fullInviteLink)}>Copy</button>
            <button type="button" className="secondary" onClick={() => navigate(`/game/${privateRoom.roomId}`)}>
              Open room
            </button>
          </div>
        </section>
      )}

      <section className="grid">
        <InfoCard title="Matchmaking" text="Two players join the queue. Each player is randomly assigned black or white." />
        <InfoCard title="Private room" text="One player creates a room, sends the link, and the second player joins as black." />
        <InfoCard title="Spectator mode" text="A spectator joins a room in read-only mode and receives the same game state updates." />
      </section>
    </main>
  );
}
