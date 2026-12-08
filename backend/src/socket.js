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

        // Rate-limit rejections surface here; tell the client instead of dropping silently.
        socket.on('error', (err) => {
            socket.emit('error', { message: err?.message || 'Request rejected.' });
        });

        // Wrap every handler so a thrown error or rejected promise can never
        // become an unhandled rejection / crash the process.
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

        // for joining queue
        on('queue:join', ({ playerId } = {}) => {
            const err = enqueue(socket.id, playerId);
            if (err) return socket.emit('error', { message: err });

            socket.emit('queue:joined', { position: queueDepth() });
            console.log(`[Queue] ${playerId} joined (depth: ${queueDepth()})`);

            tryMatchmaking(io);
        });

        // create orivate room
        on('room:create_private', ({ playerId } = {}) => {
            const result = createPrivateRoom(socket.id, playerId);

            if (result.error) {
                return socket.emit('error', { message: result.error });
            }

            // host joins
            socket.join(result.roomId);

            socket.emit('room:private_created', {
                roomId: result.roomId,
                color: result.color,
                token: result.token,
                inviteLink: result.inviteLink
            });
        });

        //join orivate room
        on('room:join_private', ({ roomId, playerId } = {}) => {
            const result = joinPrivateRoom(socket.id, playerId, roomId);

            if (result.error) {
                return socket.emit('error', { message: result.error });
            }

            const { room, state } = result;

            // second player joins private
            socket.join(roomId);

            // tell black he has joined
            socket.emit('game:joined', {
                roomId,
                color: 'b',
                token: room.black.token,
                opponentId: room.white.playerId,
                spectatorLink: `/spectate/${roomId}`,
                state,
            });

            // tell white-host that player black joined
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

            // tell both players game
            io.to(roomId).emit('game:state', state);
            armReconnectTimers(io, room);
        });

        on('game:rejoin', ({ roomId, token } = {}) => {
            handleRejoin(io, socket, roomId, token);
        });

        // join for spectator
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

        // game:move
        on('game:move', ({ roomId, move } = {}) => {
            handleMove(io, socket, roomId, move);
        });

        //game:resign
        on('game:resign', ({ roomId } = {}) => {
            handleResign(io, socket, roomId);
        });

        // game:offer_draw 
        on('game:offer_draw', ({ roomId } = {}) => {
            handleOfferDraw(io, socket, roomId);
        });

        // game:accept_draw
        on('game:accept_draw', ({ roomId } = {}) => {
            handleAcceptDraw(io, socket, roomId);
        });

        // disconnect 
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