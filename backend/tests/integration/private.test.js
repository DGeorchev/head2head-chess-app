'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { startServer, once } = require('../helpers/server');

let server;
test.before(async () => {
  server = await startServer({ CLIENT_URL: 'https://chess.example.com/' });
});
test.after(async () => { await server.stop(); });

async function createRoom(name) {
  const host = await server.connect();
  const created = once(host, 'room:private_created');
  host.emit('room:create_private', { playerId: name });
  return { host, room: await created };
}

test('creating a room returns white seat, token and a CLIENT_URL based invite link', async () => {
  const { room } = await createRoom('Host');
  assert.equal(room.color, 'w');
  assert.ok(room.token);
  assert.equal(room.inviteLink, `https://chess.example.com/join/${room.roomId}`);
});

test('a guest joins as black and both players get the active game', async () => {
  const { host, room } = await createRoom('HostA');
  const hostJoined = once(host, 'game:joined');

  const guest = await server.connect();
  const guestJoined = once(guest, 'game:joined');
  guest.emit('room:join_private', { roomId: room.roomId, playerId: 'GuestA' });

  const [g, h] = await Promise.all([guestJoined, hostJoined]);
  assert.equal(g.color, 'b');
  assert.equal(g.opponentId, 'HostA');
  assert.equal(h.color, 'w');
  assert.equal(h.opponentId, 'GuestA');
  assert.equal(g.state.status, 'active');
});

test('the host cannot join their own room', async () => {
  const { host, room } = await createRoom('Lonely');
  const err = once(host, 'error');
  host.emit('room:join_private', { roomId: room.roomId, playerId: 'Lonely' });
  assert.match((await err).message, /own room/i);
});

test('a third player cannot join a room that already started', async () => {
  const { room } = await createRoom('HostB');
  const guest = await server.connect();
  const joined = once(guest, 'game:joined');
  guest.emit('room:join_private', { roomId: room.roomId, playerId: 'GuestB' });
  await joined;

  const late = await server.connect();
  const err = once(late, 'error');
  late.emit('room:join_private', { roomId: room.roomId, playerId: 'Late' });
  assert.match((await err).message, /already started/i);
});

test('joining an unknown room or with a bad name fails', async () => {
  const guest = await server.connect();
  let err = once(guest, 'error');
  guest.emit('room:join_private', { roomId: 'missing-room', playerId: 'Valid' });
  assert.match((await err).message, /invalid or expired/i);

  const { room } = await createRoom('HostC');
  err = once(guest, 'error');
  guest.emit('room:join_private', { roomId: room.roomId, playerId: 'bad name!' });
  assert.match((await err).message, /Invalid playerId/);
});

test('the host can drop before the guest arrives and rejoin by token', async () => {
  const { host, room } = await createRoom('Flaky');
  host.disconnect();

  const guest = await server.connect();
  const joined = once(guest, 'game:joined');
  guest.emit('room:join_private', { roomId: room.roomId, playerId: 'Patient' });
  const seat = await joined;
  assert.equal(seat.color, 'b');
  assert.equal(seat.state.whiteConnected, false);

  const again = await server.connect();
  const rejoined = once(again, 'game:rejoined');
  again.emit('game:rejoin', { roomId: room.roomId, token: room.token });
  const back = await rejoined;
  assert.equal(back.state.whiteConnected, true);
  assert.equal(back.state.status, 'active');
});
