'use strict';

const { v4: uuidv4 } = require('uuid');
const { rooms, createRoom, createPlayer, roomPublicState } = require('./roomState');
const { armReconnectTimers } = require('./gameManager');

// for waiting players
const queue = [];


//Validates a playerId to prevent XSS and injection.
//Allows alphanumeric, hyphens, and underscores. 2-20 chars.
 
function isValidPlayerId(id) {
    const regex = /^[a-zA-Z0-9_-]{2,20}$/;
    return typeof id === 'string' && regex.test(id.trim());
}


function enqueue(socketId, playerId) {
    if (!isValidPlayerId(playerId)) {
        return 'Invalid playerId. Only letters, numbers, hyphens, and underscores are allowed (2-20 chars).';
    }
    if (queue.some((p) => p.socketId === socketId)) {
        return 'You are already in the queue.';
    }
    queue.push({ socketId, playerId: playerId.trim() });
    return null;
}


function dequeue(socketId) {
    const idx = queue.findIndex((p) => p.socketId === socketId);
    if (idx !== -1) queue.splice(idx, 1);
}


function queueDepth() {
    return queue.length;
}


function tryMatchmaking(io) {
    if (queue.length < 2) return;

    const playerA = queue.shift();
    const playerB = queue.shift();

    const roomId = uuidv4();
    const room = createRoom(roomId);

    const [white, black] =
        Math.random() < 0.5 ? [playerA, playerB] : [playerB, playerA];

    room.white = createPlayer(white.socketId, white.playerId);
    room.black = createPlayer(black.socketId, black.playerId);
    room.status = 'active';
    room.startedAt = new Date().toISOString();

    const whiteSocket = io.sockets.sockets.get(room.white.socketId);
    const blackSocket = io.sockets.sockets.get(room.black.socketId);

    if (whiteSocket) whiteSocket.join(roomId);
    if (blackSocket) blackSocket.join(roomId);

    console.log(
        `[Matchmaking] Room ${roomId} — white: ${white.playerId}, black: ${black.playerId}`
    );

    const spectatorLink = `/spectate/${roomId}`;

    const state = roomPublicState(room);

    whiteSocket?.emit('game:joined', {
        roomId,
        color: 'w',
        token: room.white.token,
        opponentId: room.black.playerId,
        spectatorLink,
        state,
    });

    blackSocket?.emit('game:joined', {
        roomId,
        color: 'b',
        token: room.black.token,
        opponentId: room.white.playerId,
        spectatorLink,
        state,
    });

    io.to(roomId).emit('game:state', state);
    armReconnectTimers(io, room);
}


function createPrivateRoom(socketId, playerId) {
    if (!isValidPlayerId(playerId)) {
        return { error: 'Invalid playerId. Only letters, numbers, hyphens, and underscores are allowed (2-20 chars).' };
    }

    const roomId = uuidv4();
    const room = createRoom(roomId);

    room.white = createPlayer(socketId, playerId);

    console.log(`[Private Room] Room ${roomId} created by host: ${playerId}`);

    return {
        roomId,
        color: 'w',
        token: room.white.token,
        inviteLink: `http://localhost:3000/join/${roomId}`,
        room
    };
}

function joinPrivateRoom(socketId, playerId, roomId) {
    if (!roomId) return { error: 'roomId is required.' };
    if (!isValidPlayerId(playerId)) {
        return { error: 'Invalid playerId. Only letters, numbers, hyphens, and underscores are allowed (2-20 chars).' };
    }

    const room = rooms.get(roomId);

    if (!room) {
        return { error: 'Game invite link is invalid or expired.' };
    }
    if (room.status !== 'waiting') {
        return { error: 'This game has already started or finished.' };
    }

    room.black = createPlayer(socketId, playerId);
    room.status = 'active';
    room.startedAt = new Date().toISOString();

    console.log(`[Private Room] Player 2 (${playerId}) accepted invite for room ${roomId}. Game starting!`);

    return {
        room,
        state: roomPublicState(room)
    };
}

module.exports = {
    enqueue,
    dequeue,
    queueDepth,
    tryMatchmaking,
    createPrivateRoom,
    joinPrivateRoom
};