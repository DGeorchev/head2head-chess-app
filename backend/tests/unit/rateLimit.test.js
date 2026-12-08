'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createRateLimiter } = require('../../src/lib/rateLimit');

/** Minimal stand-in for a Socket.IO socket: captures the middleware passed to use(). */
function fakeSocket() {
  const socket = { middleware: null, use(fn) { socket.middleware = fn; } };
  return socket;
}

function send(socket) {
  let error = null;
  socket.middleware(['evt'], (err) => { error = err ?? null; });
  return error;
}

test('allows up to max events, then rejects with an Error', () => {
  const socket = fakeSocket();
  createRateLimiter({ max: 3, windowMs: 60000 })(socket);

  assert.equal(send(socket), null);
  assert.equal(send(socket), null);
  assert.equal(send(socket), null);
  const err = send(socket);
  assert.ok(err instanceof Error);
  assert.match(err.message, /Rate limit/);
});

test('counter resets after the window passes', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 1000 });
  const socket = fakeSocket();
  createRateLimiter({ max: 1, windowMs: 1000 })(socket);

  assert.equal(send(socket), null);
  assert.ok(send(socket) instanceof Error);

  t.mock.timers.tick(1000);
  assert.equal(send(socket), null);
});

test('each socket has an independent budget', () => {
  const attach = createRateLimiter({ max: 1, windowMs: 60000 });
  const a = fakeSocket();
  const b = fakeSocket();
  attach(a);
  attach(b);

  assert.equal(send(a), null);
  assert.ok(send(a) instanceof Error);
  assert.equal(send(b), null);
});
