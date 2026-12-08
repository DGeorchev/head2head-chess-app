'use strict';

const { spawn } = require('node:child_process');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { io } = require('socket.io-client');

const SERVER_ENTRY = path.join(__dirname, '..', '..', 'src', 'server.js');

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.once('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

/** Boots the real server on a random port with a throwaway SQLite file. */
async function startServer(env = {}) {
  const port = await freePort();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chess-test-'));
  const child = spawn(process.execPath, [SERVER_ENTRY], {
    env: {
      ...process.env,
      PORT: String(port),
      DB_PATH: path.join(dir, 'test.db'),
      RECONNECT_GRACE_MS: '1500',
      // Hermetic: never pick up a locally built frontend unless a test asks for one.
      STATIC_DIR: path.join(dir, 'no-frontend'),
      ...env,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let logs = '';
  child.stdout.on('data', (d) => { logs += d; });
  child.stderr.on('data', (d) => { logs += d; });

  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`server did not start:\n${logs}`)), 8000);
    child.stdout.on('data', () => {
      if (logs.includes('[Server] HTTP')) {
        clearTimeout(timer);
        resolve();
      }
    });
    child.once('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`server exited early (${code}):\n${logs}`));
    });
  });

  const url = `http://127.0.0.1:${port}`;
  const sockets = new Set();

  function connect() {
    return new Promise((resolve, reject) => {
      const socket = io(url, { transports: ['websocket'], reconnection: false });
      sockets.add(socket);
      const timer = setTimeout(() => reject(new Error('connect timeout')), 4000);
      socket.once('connect', () => { clearTimeout(timer); resolve(socket); });
      socket.once('connect_error', (err) => { clearTimeout(timer); reject(err); });
    });
  }

  return {
    url,
    connect,
    logs: () => logs,
    get: async (route) => {
      const res = await fetch(url + route);
      return { status: res.status, body: await res.json() };
    },
    async stop() {
      for (const s of sockets) s.disconnect();
      await new Promise((resolve) => {
        if (child.exitCode !== null) return resolve();
        child.once('exit', resolve);
        child.kill();
        setTimeout(resolve, 3000).unref();
        return undefined;
      });
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}

/** Resolves with the next `event` payload, or rejects after `ms`. */
function once(socket, event, ms = 4000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`timeout waiting for "${event}"`)), ms);
    socket.once(event, (payload) => { clearTimeout(timer); resolve(payload); });
  });
}

/** Resolves with the first `event` payload satisfying `predicate`. */
function waitFor(socket, event, predicate, ms = 4000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, handler);
      reject(new Error(`timeout waiting for matching "${event}"`));
    }, ms);
    function handler(payload) {
      if (!predicate(payload)) return;
      clearTimeout(timer);
      socket.off(event, handler);
      resolve(payload);
    }
    socket.on(event, handler);
  });
}

/** Two sockets join the queue; returns seats keyed by color. */
async function match(server, nameA, nameB) {
  const a = await server.connect();
  const b = await server.connect();
  const joinedA = once(a, 'game:joined');
  const joinedB = once(b, 'game:joined');
  a.emit('queue:join', { playerId: nameA });
  b.emit('queue:join', { playerId: nameB });
  const seats = [
    { socket: a, ...(await joinedA) },
    { socket: b, ...(await joinedB) },
  ];
  return {
    roomId: seats[0].roomId,
    white: seats.find((s) => s.color === 'w'),
    black: seats.find((s) => s.color === 'b'),
  };
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

module.exports = { startServer, once, waitFor, match, sleep };
