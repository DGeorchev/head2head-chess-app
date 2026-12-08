'use strict';

const sqlite3 = require('sqlite3').verbose();
const fs = require('fs');
const path = require('path');

const DB_PATH = process.env.DB_PATH || path.join(__dirname, '..', 'data', 'chess_games.db');
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

const db = new sqlite3.Database(DB_PATH, (err) => {
  if (err) {
    console.error('[DB] Failed to open database:', err.message);
    process.exit(1);
  }
  console.log('[DB] Connected to SQLite database at', DB_PATH);
});

//Enable wal mode for better concurrent read performance
db.run('PRAGMA journal_mode=WAL;');
db.run('PRAGMA foreign_keys=ON;');

function initDb() {
  return new Promise((resolve, reject) => {
    db.serialize(() => {
      //games table: one row per completed game
      db.run(
        `CREATE TABLE IF NOT EXISTS games (
          id          INTEGER PRIMARY KEY AUTOINCREMENT,
          room_id     TEXT    NOT NULL UNIQUE,
          white_id    TEXT    NOT NULL,
          black_id    TEXT    NOT NULL,
          outcome     TEXT    NOT NULL, -- 'white', 'black', 'draw'
          reason      TEXT    NOT NULL, -- 'checkmate', 'stalemate', 'resignation', 'threefold', 'insufficient', 'fiftymove', 'agreement'
          pgn         TEXT    NOT NULL,
          move_count  INTEGER NOT NULL DEFAULT 0,
          started_at  TEXT    NOT NULL,
          ended_at    TEXT    NOT NULL DEFAULT (datetime('now'))
        )`,
        (err) => {
          if (err) return reject(err);
        }
      );

      //Moves table: individual moves replay
      db.run(
        `CREATE TABLE IF NOT EXISTS moves (
          id          INTEGER PRIMARY KEY AUTOINCREMENT,
          game_id     INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE,
          ply         INTEGER NOT NULL,  -- half-move number, starts at 1
          san         TEXT    NOT NULL,  -- Standard Algebraic Notation
          fen         TEXT    NOT NULL,  -- FEN after this move
          moved_at    TEXT    NOT NULL DEFAULT (datetime('now'))
        )`,
        (err) => {
          if (err) return reject(err);
          resolve();
        }
      );
    });
  });
}

// Promise wrappers so multi-step writes can be awaited and rolled back cleanly.
function run(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function onDone(err) {
      if (err) return reject(err);
      resolve({ lastID: this.lastID, changes: this.changes });
    });
  });
}

// A single connection shares one transaction state, so concurrent saveGame calls
// would hit "cannot start a transaction within a transaction". Queue them.
let writeQueue = Promise.resolve();

function saveGame(gameData) {
  const job = writeQueue.then(() => saveGameTransaction(gameData));
  writeQueue = job.catch(() => {}); // keep the queue alive after a failure
  return job;
}

async function saveGameTransaction(gameData) {
  const { roomId, whiteId, blackId, outcome, reason, pgn, moveHistory = [], startedAt } = gameData;

  await run('BEGIN IMMEDIATE');
  try {
    const { lastID: gameId } = await run(
      `INSERT INTO games (room_id, white_id, black_id, outcome, reason, pgn, move_count, started_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [roomId, whiteId, blackId, outcome, reason, pgn, moveHistory.length, startedAt]
    );

    for (let i = 0; i < moveHistory.length; i += 1) {
      const move = moveHistory[i];
      await run(
        'INSERT INTO moves (game_id, ply, san, fen) VALUES (?, ?, ?, ?)',
        [gameId, i + 1, move.san, move.fen]
      );
    }

    await run('COMMIT');
    return gameId;
  } catch (err) {
    await run('ROLLBACK').catch(() => {}); // the original error is the useful one
    throw err;
  }
}

function closeDb() {
  return new Promise((resolve) => db.close(() => resolve()));
}

function getGameByRoom(roomId) {
  return new Promise((resolve, reject) => {
    db.get(`SELECT * FROM games WHERE room_id = ?`, [roomId], (err, row) => {
      if (err) return reject(err);
      resolve(row || null);
    });
  });
}


function getMovesForGame(gameId) {
  return new Promise((resolve, reject) => {
    db.all(
      `SELECT ply, san, fen, moved_at FROM moves WHERE game_id = ? ORDER BY ply ASC`,
      [gameId],
      (err, rows) => {
        if (err) return reject(err);
        resolve(rows);
      }
    );
  });
}

function getRecentGames(limit = 20) {
  return new Promise((resolve, reject) => {
    db.all(
      `SELECT id, room_id, white_id, black_id, outcome, reason, move_count, started_at, ended_at
       FROM games ORDER BY id DESC LIMIT ?`,
      [limit],
      (err, rows) => {
        if (err) return reject(err);
        resolve(rows);
      }
    );
  });
}

module.exports = { initDb, saveGame, getGameByRoom, getMovesForGame, getRecentGames, closeDb };
