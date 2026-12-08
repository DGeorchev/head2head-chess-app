'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { startServer, match } = require('../helpers/server');

let server;
test.before(async () => { server = await startServer({ CORS_ORIGIN: 'https://chess.example.com' }); });
test.after(async () => { await server.stop(); });

test('GET /health reports status and active room count', async () => {
  const { status, body } = await server.get('/health');
  assert.equal(status, 200);
  assert.equal(body.status, 'ok');
  assert.equal(typeof body.activeRooms, 'number');
});

test('GET /api/spectate/:roomId returns public state for a live room', async () => {
  const { roomId } = await match(server, 'HttpW', 'HttpB');
  const { status, body } = await server.get(`/api/spectate/${roomId}`);
  assert.equal(status, 200);
  assert.equal(body.status, 'active');
  assert.deepEqual([body.white, body.black].sort(), ['HttpB', 'HttpW']);
  assert.ok(!JSON.stringify(body).includes('token'));
});

test('unknown rooms, games and routes return JSON 404s', async () => {
  for (const route of ['/api/spectate/nope', '/api/games/nope', '/definitely/not/a/route']) {
    const { status, body } = await server.get(route);
    assert.equal(status, 404, route);
    assert.equal(typeof body.error, 'string', route);
  }
});

test('GET /api/games clamps a bad limit instead of failing', async () => {
  for (const limit of ['abc', '-5', '0', '100000']) {
    const { status, body } = await server.get(`/api/games?limit=${limit}`);
    assert.equal(status, 200, limit);
    assert.ok(Array.isArray(body));
  }
});

test('CORS uses the configured origin and answers preflight', async () => {
  const res = await fetch(`${server.url}/health`);
  assert.equal(res.headers.get('access-control-allow-origin'), 'https://chess.example.com');

  const preflight = await fetch(`${server.url}/api/games`, { method: 'OPTIONS' });
  assert.equal(preflight.status, 204);
});

test('does not advertise the framework', async () => {
  const res = await fetch(`${server.url}/health`);
  assert.equal(res.headers.get('x-powered-by'), null);
});
