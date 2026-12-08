'use strict';

const path = require('path');

// Central place for environment-driven settings.
module.exports = {
  PORT: Number(process.env.PORT) || 3000,
  // Where the React app is served; used to build invite links.
  // Render sets RENDER_EXTERNAL_URL automatically, so deploys need no extra config.
  CLIENT_URL: (process.env.CLIENT_URL || process.env.RENDER_EXTERNAL_URL || 'http://localhost:5173')
    .replace(/\/+$/, ''),
  // Built frontend to serve (one-service deployments). Ignored if the folder has no index.html.
  STATIC_DIR: process.env.STATIC_DIR || path.join(__dirname, '..', '..', 'frontend', 'dist'),
  // Allowed browser origin for REST + Socket.IO. '*' is fine for local dev only.
  CORS_ORIGIN: process.env.CORS_ORIGIN || '*',
  // Waiting (private) rooms nobody joined are purged after this long.
  WAITING_ROOM_TTL_MS: Number(process.env.WAITING_ROOM_TTL_MS) || 30 * 60 * 1000,
  // Per-socket rate limit: max events per window.
  RATE_LIMIT_MAX: Number(process.env.RATE_LIMIT_MAX) || 30,
  RATE_LIMIT_WINDOW_MS: Number(process.env.RATE_LIMIT_WINDOW_MS) || 5000,
};
