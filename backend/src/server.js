'use strict';

const express    = require('express');
const http       = require('http');
const { Server } = require('socket.io');

const { initDb, getGameByRoom, getRecentGames } = require('./db');
const { registerSocketHandlers }                = require('./socket');
const { rooms, roomPublicState }                = require('./lib/roomState');

// init app and http

const PORT = process.env.PORT || 3000;

const app    = express();
const server = http.createServer(app);
const io     = new Server(server, {
  cors: { origin: '*', methods: ['GET', 'POST'] },
});

app.use(express.json());
app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.sendStatus(204);
  }

  next();
});

// rest routes
app.get('/health', (_req, res) => {
  res.json({ status: 'ok', activeRooms: rooms.size });
});

app.get('/api/spectate/:roomId', (req, res) => {
  const room = rooms.get(req.params.roomId);
  if (!room) return res.status(404).json({ error: 'Room not found.' });
  res.json(roomPublicState(room));
});

app.get('/api/games', async (_req, res) => {
  try {
    res.json(await getRecentGames(20));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/games/:roomId', async (req, res) => {
  try {
    const game = await getGameByRoom(req.params.roomId);
    if (!game) return res.status(404).json({ error: 'Game not found.' });
    res.json(game);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// websocket handlers

registerSocketHandlers(io);

//boot

(async () => {
  try {
    await initDb();
    console.log('[DB]     Schema ready');

    server.listen(PORT, () => {
      console.log(`[Server] HTTP  → http://localhost:${PORT}`);
      console.log(`[Server] WS    → ws://localhost:${PORT}`);
    });
  } catch (err) {
    console.error('[Server] Startup failed:', err);
    process.exit(1);
  }
})();
