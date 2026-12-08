'use strict';

const { saveGame }                              = require('../db');
const { rooms, getPlayerColor, roomPublicState } = require('./roomState');
const { parseMove } = require('./validation');

const RECONNECT_GRACE_MS = Number(process.env.RECONNECT_GRACE_MS) || 30000;
const disconnectTimers = new Map();

function timerKey(roomId, color) {
  return `${roomId}:${color}`;
}

function clearDisconnectTimer(roomId, color) {
  const key = timerKey(roomId, color);
  const timer = disconnectTimers.get(key);
  if (!timer) return;
  clearTimeout(timer);
  disconnectTimers.delete(key);
}

function detectGameEnd(room) {
  const chess = room.chess;

  if (chess.isCheckmate()) {
    const loser = chess.turn();
    room.result = {
      outcome: loser === 'w' ? 'black' : 'white',
      reason:  'checkmate',
    };
    return true;
  }
  if (chess.isStalemate()) {
    room.result = { outcome: 'draw', reason: 'stalemate' };
    return true;
  }
  if (chess.isThreefoldRepetition()) {
    room.result = { outcome: 'draw', reason: 'threefold' };
    return true;
  }
  if (chess.isInsufficientMaterial()) {
    room.result = { outcome: 'draw', reason: 'insufficient' };
    return true;
  }
  if (chess.isDraw()) {
    room.result = { outcome: 'draw', reason: 'fiftymove' };
    return true;
  }

  return false;
}

const PGN_RESULT = { white: '1-0', black: '0-1', draw: '1/2-1/2' };

function applyPgnHeaders(room) {
  const chess = room.chess;
  chess.setHeader('Event', 'Head 2 Head Chess');
  chess.setHeader('Site', 'Online');
  chess.setHeader('Date', (room.startedAt ?? new Date().toISOString()).slice(0, 10).replace(/-/g, '.'));
  chess.setHeader('White', room.white?.playerId ?? '?');
  chess.setHeader('Black', room.black?.playerId ?? '?');
  chess.setHeader('Result', PGN_RESULT[room.result?.outcome] ?? '*');
}

async function finalizeGame(room) {
  room.status = 'finished';

  try {
    const gameId = await saveGame({
      roomId:      room.roomId,
      whiteId:     room.white.playerId,
      blackId:     room.black.playerId,
      outcome:     room.result.outcome,
      reason:      room.result.reason,
      pgn:         room.chess.pgn({ maxWidth: 80, newline: '\n' }),
      moveHistory: room.moveHistory,
      startedAt:   room.startedAt,
    });
    console.log(`[Game] Room ${room.roomId} saved — DB id #${gameId}`);
  } catch (err) {
    console.error('[Game] DB save failed:', err.message);
  }

  setTimeout(() => {
    rooms.delete(room.roomId);
    console.log(`[Cleanup] Room ${room.roomId} purged from memory.`);
  }, 60000);
}

async function endGame(io, room, result, message) {
  if (!room || room.status === 'finished') return;

  clearDisconnectTimer(room.roomId, 'w');
  clearDisconnectTimer(room.roomId, 'b');
  room.whiteReconnectBy = null;
  room.blackReconnectBy = null;
  room.drawOffer = null;
  room.result = result;
  room.resultMessage = message ?? null;
  room.status = 'finished';
  applyPgnHeaders(room);

  io.to(room.roomId).emit('game:over', {
    ...room.result,
    message: room.resultMessage,
    pgn: room.chess.pgn(),
  });

  await finalizeGame(room);
  io.to(room.roomId).emit('game:state', roomPublicState(room));
}

function scheduleForfeit(io, room, color) {
  if (!room || room.status !== 'active') return;

  const player = color === 'w' ? room.white : room.black;
  if (!player || player.connected) return;

  const key = timerKey(room.roomId, color);
  if (disconnectTimers.has(key)) return;

  const deadline = Date.now() + RECONNECT_GRACE_MS;
  if (color === 'w') room.whiteReconnectBy = deadline;
  else room.blackReconnectBy = deadline;

  io.to(room.roomId).emit('game:state', roomPublicState(room));

  const timer = setTimeout(() => {
    disconnectTimers.delete(key);
    const current = rooms.get(room.roomId);
    if (!current || current.status !== 'active') return;

    const currentPlayer = color === 'w' ? current.white : current.black;
    if (!currentPlayer || currentPlayer.connected) return;

    const label = color === 'w' ? 'White' : 'Black';
    console.log(`[Game] ${label} did not reconnect — forfeit in room ${current.roomId}`);
    endGame(io, current, {
      outcome: color === 'w' ? 'black' : 'white',
      reason:  'disconnect',
    }, `${label} did not reconnect. Game forfeited.`);
  }, RECONNECT_GRACE_MS);

  disconnectTimers.set(key, timer);
}

function armReconnectTimers(io, room) {
  if (!room || room.status !== 'active') return;
  if (room.white && !room.white.connected) scheduleForfeit(io, room, 'w');
  if (room.black && !room.black.connected) scheduleForfeit(io, room, 'b');
}

function handleRejoin(io, socket, roomId, token) {
  if (!roomId || typeof token !== 'string' || !token) {
    return socket.emit('error', { message: 'roomId and token are required to rejoin.' });
  }

  const room = rooms.get(roomId);
  if (!room) {
    return socket.emit('error', { message: 'Room not found or already closed.' });
  }

  let color = null;
  if (room.white?.token === token) color = 'w';
  else if (room.black?.token === token) color = 'b';
  else return socket.emit('error', { message: 'Could not rejoin this game.' });

  const player = color === 'w' ? room.white : room.black;
  player.socketId = socket.id;
  player.connected = true;
  clearDisconnectTimer(room.roomId, color);
  if (color === 'w') room.whiteReconnectBy = null;
  else room.blackReconnectBy = null;

  socket.join(room.roomId);

  const state = roomPublicState(room);
  socket.emit('game:rejoined', {
    roomId: room.roomId,
    color,
    token,
    opponentId: color === 'w' ? room.black?.playerId ?? null : room.white?.playerId ?? null,
    spectatorLink: `/spectate/${room.roomId}`,
    state,
  });
  io.to(room.roomId).emit('game:state', state);

  if (room.status === 'finished' && room.result) {
    socket.emit('game:over', {
      ...room.result,
      message: room.resultMessage,
      pgn: room.chess.pgn(),
    });
  }

  console.log(`[Game] ${color === 'w' ? 'White' : 'Black'} rejoined room ${room.roomId}`);
}

// player actions
async function handleMove(io, socket, roomId, move) {
  const room = rooms.get(roomId);

  if (!room) {
    return socket.emit('move:error', { message: 'Room not found.' });
  }
  if (room.status !== 'active') {
    return socket.emit('move:error', { message: 'Game is not active.' });
  }

  const color = getPlayerColor(room, socket.id);
  if (!color) {
    return socket.emit('move:error', { message: 'Spectators cannot make moves.' });
  }
  if (room.chess.turn() !== color) {
    return socket.emit('move:error', { message: 'It is not your turn.' });
  }
  const parsed = parseMove(move);
  if (!parsed) {
    return socket.emit('move:error', {
      message: 'Invalid move payload. Expected { from, to, promotion? } with squares like "e2".',
    });
  }

  let result;
  try {
    result = room.chess.move({
      from:      parsed.from,
      to:        parsed.to,
      promotion: parsed.promotion ?? 'q',
    });
  } catch {
    result = null;
  }

  if (!result) {
    return socket.emit('move:error', {
      message: `Illegal move: ${parsed.from}-${parsed.to}.`,
      fen:     room.chess.fen(),
    });
  }

  room.drawOffer = null;
  room.moveHistory.push({ san: result.san, fen: room.chess.fen(), color: result.color });

  io.to(roomId).emit('game:state', roomPublicState(room));

  if (detectGameEnd(room)) {
    await endGame(io, room, room.result);
  }
}

async function handleResign(io, socket, roomId) {
  const room = rooms.get(roomId);

  if (!room || room.status !== 'active') {
    return socket.emit('error', { message: 'No active game to resign from.' });
  }

  const color = getPlayerColor(room, socket.id);
  if (!color) {
    return socket.emit('error', { message: 'Only players can resign.' });
  }

  const label = color === 'w' ? 'White' : 'Black';
  console.log(`[Game] ${label} resigned in room ${roomId}`);

  await endGame(io, room, {
    outcome: color === 'w' ? 'black' : 'white',
    reason:  'resignation',
  }, `${label} resigned.`);
}

function handleOfferDraw(io, socket, roomId) {
  const room = rooms.get(roomId);
  if (!room || room.status !== 'active') {
    return socket.emit('error', { message: 'No active game.' });
  }

  const color = getPlayerColor(room, socket.id);
  if (!color) {
    return socket.emit('error', { message: 'Only players can offer a draw.' });
  }

  if (room.drawOffer && room.drawOffer !== color) {
    return handleAcceptDraw(io, socket, roomId);
  }

  room.drawOffer = color;
  io.to(roomId).emit('game:state', roomPublicState(room));

  const opponentSocketId = color === 'w' ? room.black?.socketId : room.white?.socketId;
  if (opponentSocketId) {
    io.to(opponentSocketId).emit('game:draw_offered', {
      by: color === 'w' ? 'white' : 'black',
    });
  }
}

async function handleAcceptDraw(io, socket, roomId) {
  const room = rooms.get(roomId);
  if (!room || room.status !== 'active') {
    return socket.emit('error', { message: 'No active game.' });
  }

  const color = getPlayerColor(room, socket.id);
  if (!color) {
    return socket.emit('error', { message: 'Only players can accept a draw.' });
  }
  if (!room.drawOffer) {
    return socket.emit('error', { message: 'No draw offer to accept.' });
  }
  if (room.drawOffer === color) {
    return socket.emit('error', { message: 'Waiting for your opponent to accept the draw.' });
  }

  console.log(`[Game] Draw agreed in room ${roomId}`);
  await endGame(io, room, { outcome: 'draw', reason: 'agreement' }, 'Draw by mutual agreement.');
}

function handleDisconnect(io, socketId) {
  for (const room of rooms.values()) {
    if (room.status === 'finished') continue;

    const color = getPlayerColor(room, socketId);
    if (!color) continue;

    const player = color === 'w' ? room.white : room.black;
    player.connected = false;
    player.socketId = null;

    const label = color === 'w' ? 'White' : 'Black';
    if (room.status === 'active') {
      console.log(`[Game] ${label} disconnected — ${RECONNECT_GRACE_MS / 1000}s to rejoin room ${room.roomId}`);
      scheduleForfeit(io, room, color);
    } else {
      console.log(`[Game] ${label} left waiting room ${room.roomId}`);
      io.to(room.roomId).emit('game:state', roomPublicState(room));
    }
  }
}

module.exports = {
  RECONNECT_GRACE_MS,
  armReconnectTimers,
  handleRejoin,
  handleMove,
  handleResign,
  handleOfferDraw,
  handleAcceptDraw,
  handleDisconnect,
};
