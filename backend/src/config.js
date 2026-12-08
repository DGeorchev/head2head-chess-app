'use strict';

const path = require('path');

// Settings come from environment variables, with defaults for local development.
module.exports = {
  PORT: Number(process.env.PORT) || 3000,
    // Where the frontend lives, used for invite links. Render sets RENDER_EXTERNAL_URL itself.
  CLIENT_URL: (process.env.CLIENT_URL || process.env.RENDER_EXTERNAL_URL || 'http://localhost:5173')
    .replace(/\/+$/, ''),
  // Built frontend to serve. Skipped if the folder has no index.html (e.g. local dev).
  STATIC_DIR: process.env.STATIC_DIR || path.join(__dirname, '..', '..', 'frontend', 'dist'),
  // Browser origin allowed to call the API and sockets. '*' is only meant for local use.
  CORS_ORIGIN: process.env.CORS_ORIGIN || '*',
  // How long a private room waits for a second player before it is removed.
  WAITING_ROOM_TTL_MS: Number(process.env.WAITING_ROOM_TTL_MS) || 30 * 60 * 1000,
  // Rate limit per socket: at most this many events per window.
  RATE_LIMIT_MAX: Number(process.env.RATE_LIMIT_MAX) || 30,
  RATE_LIMIT_WINDOW_MS: Number(process.env.RATE_LIMIT_WINDOW_MS) || 5000,
};
