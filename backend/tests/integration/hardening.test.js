'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { startServer, once, waitFor, match, sleep } = require('../helpers/server');

let server;
test.before(async () => { server = await startServer({ RATE_LIMIT_MAX: '20', RATE_LIMIT_WINDOW_MS: '5000' }); });
test.after(async () => { await server.stop(); });

test('garbage payloads do not crash the server', async () => {
  const s = await server.connect();
  const errors = [];
  s.on('error', (e) => errors.push(e.message));

  s.emit('queue:join', null);
  s.emit('room:create_private', 'a string');
  s.emit('room:join_private', { roomId: {}, playerId: 5 });
  s.emit('spectate:join', 123);
  s.emit('game:move', { roomId: ['x'], move: 'e2e4' });
  s.emit('game:resign');
  s.emit('game:rejoin', { roomId: 1, token: {} });
  await sleep(300);

  assert.ok(errors.length > 0, 'client should be told about rejected requests');
  const { body } = await server.get('/health');
  assert.equal(body.status, 'ok');
});

test('a flooding socket is rate limited, others are unaffected', async () => {
  const flooder = await server.connect();
  const bystander = await server.connect();
  let limited = 0;
  flooder.on('error', (e) => { if (/Rate limit/.test(e.message)) limited += 1; });

  for (let i = 0; i < 50; i += 1) flooder.emit('spectate:join', { roomId: 'nope' });
  await sleep(300);
  assert.equal(limited, 30, '50 events with a budget of 20 -> 30 rejected');

  const joined = once(bystander, 'queue:joined');
  bystander.emit('queue:join', { playerId: 'Bystander' });
  assert.equal((await joined).position, 1);
  bystander.disconnect(); // leave the shared queue so later tests pair correctly
  await sleep(100);
});

test('games finishing at the same moment are all saved (serialized writes)', async () => {
  // Pair players one match at a time (they share a single global queue)...
  const games = [];
  for (const n of [1, 2, 3, 4, 5, 6]) games.push(await match(server, `Cw${n}`, `Cb${n}`));
  // ...then end every game in the same tick.
  const saved = games.map((g) => waitFor(g.white.socket, 'game:state', (s) => s.status === 'finished'));
  games.forEach((g) => g.white.socket.emit('game:resign', { roomId: g.roomId }));
  await Promise.all(saved);

  const { body } = await server.get('/api/games?limit=100');
  const ids = new Set(body.map((g) => g.room_id));
  for (const g of games) assert.ok(ids.has(g.roomId), `game ${g.roomId} missing from history`);
});

test('an unhandled handler error is reported to the client without killing the process', async () => {
  const s = await server.connect();
  const err = once(s, 'error');
  s.emit('queue:join', null); // destructuring null throws inside the handler
  assert.ok((await err).message);
  assert.doesNotMatch(server.logs(), /Unhandled|UnhandledPromiseRejection/);
  const { body } = await server.get('/health');
  assert.equal(body.status, 'ok');
});
