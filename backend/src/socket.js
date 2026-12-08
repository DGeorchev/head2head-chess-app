'use strict';

const { rooms, roomPublicState, getPlayerColor } = require('./lib/roomState');
const {
    enqueue,
    dequeue,
    queueDepth,
    tryMatchmaking,
    createPrivateRoom,
    joinPrivateRoom
} = require('./lib/matchmaking');
const {
    armReconnectTimers,
    handleRejoin,
    handleMove,
    handleResign,
    handleOfferDraw,
    handleAcceptDraw,
    handleDisconnect
} = require('./lib/gameManager');
const { isValidRoomId } = require('./lib/validation');
const { createRateLimiter } = require('./lib/rateLimit');
const { RATE_LIMIT_MAX, RATE_LIMIT_WINDOW_MS } = require('./config');

const attachRateLimit = createRateLimiter({ max: RATE_LIMIT_MAX, windowMs: RATE_LIMIT_WINDOW_MS });

function registerSocketHandlers(io) {
    io.on('connection', (socket) => {
        console.log(`[WS] Connected:    ${socket.id}`);

        attachRateLimit(socket);

        // Rate-limit rejections end up here; let the client know.
        socket.on('error', (err) => {
            socket.emit('error', { message: err?.message || 'Request rejected.' });
        });

        // Wrap every handler so an error or rejected promise can't crash the server.
        const on = (event, handler) => {
            socket.on(event, (...args) => {
                const fail = (err) => {
                    console.error(`[WS] Handler "${event}" failed:`, err);
                    socket.emit('error', { message: 'Internal server error.' });
                };
                try {
                    const out = handler(...args);
                    if (out && typeof out.catch === 'function') out.catch(fail);
                } catch (err) {
                    fail(err);
                }
            });
        };

        // join the matchmaking queue
        on('queue:join', ({ playerId } = {}) => {
            const err = enqueue(socket.id, playerId);
            if (err) return socket.emit('error', { message: err });

            socket.emit('queue:joined', { position: queueDepth() });
            console.log(`[Queue] ${playerId} joined (depth: ${queueDepth()})`);

            tryMatchmaking(io);
        });

        // create a private room
        on('room:create_private', ({ playerId } = {}) => {
            const result = createPrivateRoom(socket.id, playerId);

            if (result.error) {
                return socket.emit('error', { message: result.error });
            }

            socket.join(result.roomId);

            socket.emit('room:private_created', {
                roomId: result.roomId,
                color: result.color,
                token: result.token,
                inviteLink: result.inviteLink
            });
        });

        // join a private room
        on('room:join_private', ({ roomId, playerId } = {}) => {
            const result = joinPrivateRoom(socket.id, playerId, roomId);

            if (result.error) {
                return socket.emit('error', { message: result.error });
            }

            const { room, state } = result;

            socket.join(roomId);

            // confirm the seat to the guest (black)
            socket.emit('game:joined', {
                roomId,
                color: 'b',
                token: room.black.token,
                opponentId: room.white.playerId,
                spectatorLink: `/spectate/${roomId}`,
                state,
            });

            // let the host (white) know the guest arrived
            if (room.white.socketId) {
                io.to(room.white.socketId).emit('game:joined', {
                    roomId,
                    color: 'w',
                    token: room.white.token,
                    opponentId: playerId,
                    spectatorLink: `/spectate/${roomId}`,
                    state,
                });
            }

            // send the starting position to both players
            io.to(roomId).emit('game:state', state);
            armReconnectTimers(io, room);
        });

        on('game:rejoin', ({ roomId, token } = {}) => {
            handleRejoin(io, socket, roomId, token);
        });

        // watch a game as a spectator
        on('spectate:join', ({ roomId } = {}) => {
            const room = isValidRoomId(roomId) ? rooms.get(roomId) : null;
            if (!room) {
                return socket.emit('error', { message: 'Room not found.' });
            }

            if (getPlayerColor(room, socket.id)) {
                return socket.emit('error', { message: 'Players cannot join as spectators.' });
            }

            room.spectators.add(socket.id);
            socket.join(roomId);
            socket.emit('spectate:joined', { roomId });
            socket.emit('game:state', roomPublicState(room));

            console.log(`[Spectate] ${socket.id} watching room ${roomId}`);
        });

        on('game:move', ({ roomId, move } = {}) => {
            handleMove(io, socket, roomId, move);
        });

        on('game:resign', ({ roomId } = {}) => {
            handleResign(io, socket, roomId);
        });

        on('game:offer_draw', ({ roomId } = {}) => {
            handleOfferDraw(io, socket, roomId);
        });

        on('game:accept_draw', ({ roomId } = {}) => {
            handleAcceptDraw(io, socket, roomId);
        });

        on('disconnect', (reason) => {
            console.log(`[WS] Disconnected: ${socket.id} (${reason})`);
            dequeue(socket.id);
            handleDisconnect(io, socket.id);
            for (const room of rooms.values()) {
                room.spectators.delete(socket.id);
            }
        });
    });
}

module.exports = { registerSocketHandlers };