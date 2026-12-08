'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { startServer } = require('../helpers/server');

let server;
let dir;

test.before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chess-static-'));
  fs.mkdirSync(path.join(dir, 'assets'));
  fs.writeFileSync(path.join(dir, 'index.html'), '<!doctype html><title>app shell</title>');
  fs.writeFileSync(path.join(dir, 'assets', 'app.js'), 'console.log("hi")');
  server = await startServer({ STATIC_DIR: dir });
});
test.after(async () => {
  await server.stop();
  fs.rmSync(dir, { recursive: true, force: true });
});

const text = async (route) => {
  const res = await fetch(server.url + route);
  return { status: res.status, type: res.headers.get('content-type') ?? '', body: await res.text() };
};

test('serves the app shell at / and for client-side routes', async () => {
  for (const route of ['/', '/history', '/game/abc-123', '/join/xyz', '/spectate/q']) {
    const res = await text(route);
    assert.equal(res.status, 200, route);
    assert.match(res.body, /app shell/, route);
  }
});

test('serves static assets with the right type', async () => {
  const res = await text('/assets/app.js');
  assert.equal(res.status, 200);
  assert.match(res.type, /javascript/);
});

test('API routes still return JSON, never the app shell', async () => {
  const missing = await text('/api/does-not-exist');
  assert.equal(missing.status, 404);
  assert.match(missing.type, /json/);

  const health = await text('/health');
  assert.match(health.body, /"status":"ok"/);

  const game = await text('/api/games/nope');
  assert.equal(game.status, 404);
  assert.match(game.type, /json/);
});
