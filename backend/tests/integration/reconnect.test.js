'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { startServer, once, waitFor, match } = require('../helpers/server');

let server;
// Short grace period so the forfeit test does not wait 30s.
test.before(async () => { server = await startServer({ RECONNECT_GRACE_MS: '1200' }); });
test.after(async () => { await server.stop(); });

test('a dropped player can rejoin with their token and the game continues', async () => {
  const { white, black, roomId } = await match(server, 'ReWhite', 'ReBlack');

  const dropped = waitFor(black.socket, 'game:state', (s) => s.whiteConnected === false && s.blackConnected === true);
  white.socket.disconnect();
  const droppedState = await dropped;
  assert.ok(droppedState.whiteReconnectBy > Date.now(), 'deadline should be in the future');

  const again = await server.connect();
  const restored = waitFor(black.socket, 'game:state', (s) => s.whiteConnected === true);
  const rejoined = once(again, 'game:rejoined');
  again.emit('game:rejoin', { roomId, token: white.token });

  const back = await rejoined;
  const live = await restored;
  assert.equal(back.color, 'w');
  assert.equal(live.status, 'active');
  assert.equal(live.result, null);
  assert.equal(live.whiteReconnectBy, null);

  // The new socket really owns the white seat: it can move.
  const moved = waitFor(black.socket, 'game:state', (s) => s.moveHistory.length === 1);
  again.emit('game:move', { roomId, move: { from: 'e2', to: 'e4' } });
  await moved;
});

test('rejoin fails with a wrong token or unknown room', async () => {
  const { white, roomId } = await match(server, 'TokW', 'TokB');
  const intruder = await server.connect();

  let err = once(intruder, 'error');
  intruder.emit('game:rejoin', { roomId, token: 'not-a-real-token' });
  assert.match((await err).message, /Could not rejoin/);

  err = once(intruder, 'error');
  intruder.emit('game:rejoin', { roomId: 'nope', token: white.token });
  assert.match((await err).message, /not found/i);

  err = once(intruder, 'error');
  intruder.emit('game:rejoin', {});
  assert.match((await err).message, /required/i);
});

test('a player who never reconnects forfeits after the grace period', async () => {
  const { white, black } = await match(server, 'ForWhite', 'ForBlack');
  const over = once(black.socket, 'game:over', 5000);
  white.socket.disconnect();

  const result = await over;
  assert.equal(result.reason, 'disconnect');
  assert.equal(result.outcome, 'black');
  assert.match(result.message, /did not reconnect/i);
});

test('rejoining in time prevents the forfeit', async () => {
  const { white, black, roomId } = await match(server, 'KeepW', 'KeepB');
  let gameOver = false;
  black.socket.on('game:over', () => { gameOver = true; });

  white.socket.disconnect();
  const again = await server.connect();
  const rejoined = once(again, 'game:rejoined');
  again.emit('game:rejoin', { roomId, token: white.token });
  await rejoined;

  await new Promise((resolve) => setTimeout(resolve, 1800)); // longer than the grace period
  assert.equal(gameOver, false);
});
