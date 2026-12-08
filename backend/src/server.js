'use strict';

const express    = require('express');
const fs         = require('fs');
const path       = require('path');
const http       = require('http');
const { Server } = require('socket.io');

const config = require('./config');
const { initDb, closeDb, getGameByRoom, getMovesForGame, getRecentGames } = require('./db');
const { registerSocketHandlers }                = require('./socket');
const { rooms, roomPublicState }                = require('./lib/roomState');

const app    = express();
const server = http.createServer(app);
const io     = new Server(server, {
  cors: { origin: config.CORS_ORIGIN, methods: ['GET', 'POST'] },
});

app.disable('x-powered-by');
app.use(express.json({ limit: '10kb' }));
app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', config.CORS_ORIGIN);
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  return next();
});

// Never leak internal error text to clients; log it server-side instead.
function internalError(res, err) {
  console.error('[HTTP] Request failed:', err);
  res.status(500).json({ error: 'Internal server error.' });
}

// rest routes
app.get('/health', (_req, res) => {
  res.json({ status: 'ok', activeRooms: rooms.size });
});

app.get('/api/spectate/:roomId', (req, res) => {
  const room = rooms.get(req.params.roomId);
  if (!room) return res.status(404).json({ error: 'Room not found.' });
  return res.json(roomPublicState(room));
});

app.get('/api/games', async (req, res) => {
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 20, 1), 100);
  try {
    res.json(await getRecentGames(limit));
  } catch (err) {
    internalError(res, err);
  }
});

app.get('/api/games/:roomId', async (req, res) => {
  try {
    const game = await getGameByRoom(req.params.roomId);
    if (!game) return res.status(404).json({ error: 'Game not found.' });
    const moves = await getMovesForGame(game.id);
    return res.json({ ...game, moves });
  } catch (err) {
    return internalError(res, err);
  }
});

// Serve the built React app when it exists (production / Docker). In local dev the
// Vite server handles the frontend, so this is skipped.
const serveFrontend = fs.existsSync(path.join(config.STATIC_DIR, 'index.html'));
if (serveFrontend) {
  app.use(express.static(config.STATIC_DIR, { index: false, maxAge: '1h' }));
  // Client-side routes like /game/:id and /history must return the app shell.
  app.get(/^\/(?!api\/|socket\.io\/|health$)/, (_req, res) => {
    res.sendFile(path.join(config.STATIC_DIR, 'index.html'));
  });
  console.log(`[Server] Serving frontend from ${config.STATIC_DIR}`);
}

app.use((_req, res) => res.status(404).json({ error: 'Not found.' }));

// websocket handlers
registerSocketHandlers(io);

// Purge private rooms nobody ever joined so they don't pile up in memory.
const sweeper = setInterval(() => {
  const cutoff = Date.now() - config.WAITING_ROOM_TTL_MS;
  for (const [roomId, room] of rooms) {
    if (room.status === 'waiting' && room.createdAt < cutoff) {
      rooms.delete(roomId);
      console.log(`[Cleanup] Waiting room ${roomId} expired.`);
    }
  }
}, 60 * 1000);
sweeper.unref();

// boot
(async () => {
  try {
    await initDb();
    console.log('[DB]     Schema ready');

    server.listen(config.PORT, () => {
      console.log(`[Server] HTTP  → http://localhost:${config.PORT}`);
      console.log(`[Server] WS    → ws://localhost:${config.PORT}`);
    });
  } catch (err) {
    console.error('[Server] Startup failed:', err);
    process.exit(1);
  }
})();

// graceful shutdown: stop accepting connections, flush the DB, then exit
let shuttingDown = false;
async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[Server] ${signal} received, shutting down...`);
  clearInterval(sweeper);
  io.close();
  await closeDb();
  process.exit(0);
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
