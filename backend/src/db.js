'use strict';

const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const DB_PATH = path.join(__dirname, '..', 'data', 'chess_games.db');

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

function saveGame(gameData) {
  const { roomId, whiteId, blackId, outcome, reason, pgn, moveHistory, startedAt } = gameData;

  return new Promise((resolve, reject) => {
    db.serialize(() => {
      db.run('BEGIN TRANSACTION');

      db.run(
        `INSERT INTO games (room_id, white_id, black_id, outcome, reason, pgn, move_count, started_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [roomId, whiteId, blackId, outcome, reason, pgn, moveHistory.length, startedAt],
        function (err) {
          if (err) {
            db.run('ROLLBACK');
            return reject(err);
          }

          const gameId = this.lastID;

          if (!moveHistory || moveHistory.length === 0) {
            db.run('COMMIT');
            return resolve(gameId);
          }

          const stmt = db.prepare(
            `INSERT INTO moves (game_id, ply, san, fen) VALUES (?, ?, ?, ?)`
          );

          moveHistory.forEach((move, index) => {
            stmt.run([gameId, index + 1, move.san, move.fen], (err) => {
              if (err) console.error('[DB] Move insert error:', err.message);
            });
          });

          stmt.finalize((err) => {
            if (err) {
              db.run('ROLLBACK');
              return reject(err);
            }
            db.run('COMMIT', (err) => {
              if (err) return reject(err);
              resolve(gameId);
            });
          });
        }
      );
    });
  });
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

module.exports = { initDb, saveGame, getGameByRoom, getMovesForGame, getRecentGames };
