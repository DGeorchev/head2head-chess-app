'use strict';

const { Chess } = require('chess.js');
const { v4: uuidv4 } = require('uuid');

const rooms = new Map();

function createPlayer(socketId, playerId) {
  return {
    socketId,
    playerId: String(playerId).trim(),
    token: uuidv4(),
    connected: true,
  };
}

// create a room and register it
function createRoom(roomId) {
  const room = {
    roomId,
    chess:       new Chess(),
    white:       null,
    black:       null,
    spectators:  new Set(),
    status:      'waiting',
    moveHistory: [],
    createdAt:   Date.now(),
    startedAt:   null,
    result:      null,
    resultMessage: null,
    drawOffer:   null,
    whiteReconnectBy: null,
    blackReconnectBy: null,
  };
  rooms.set(roomId, room);
  return room;
}


function getPlayerColor(room, socketId) {
  if (room.white?.socketId === socketId) return 'w';
  if (room.black?.socketId === socketId) return 'b';
  return null;
}

function roomPublicState(room) {
  return {
    roomId:      room.roomId,
    fen:         room.chess.fen(),
    pgn:         room.chess.pgn(),
    turn:        room.chess.turn(),
    status:      room.status,
    white:       room.white?.playerId  ?? null,
    black:       room.black?.playerId  ?? null,
    moveHistory: room.moveHistory,
    result:      room.result,
    drawOffer:   room.drawOffer === 'w' ? 'white' : room.drawOffer === 'b' ? 'black' : null,
    whiteConnected: Boolean(room.white?.connected),
    blackConnected: Boolean(room.black?.connected),
    whiteReconnectBy: room.whiteReconnectBy,
    blackReconnectBy: room.blackReconnectBy,
  };
}

module.exports = { rooms, createRoom, createPlayer, getPlayerColor, roomPublicState };
