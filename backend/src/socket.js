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

function registerSocketHandlers(io) {
    io.on('connection', (socket) => {
        console.log(`[WS] Connected:    ${socket.id}`);

        // for joining queue
        socket.on('queue:join', ({ playerId } = {}) => {
            const err = enqueue(socket.id, playerId);
            if (err) return socket.emit('error', { message: err });

            socket.emit('queue:joined', { position: queueDepth() });
            console.log(`[Queue] ${playerId} joined (depth: ${queueDepth()})`);

            tryMatchmaking(io);
        });

        // create orivate room
        socket.on('room:create_private', ({ playerId } = {}) => {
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
        socket.on('room:join_private', ({ roomId, playerId } = {}) => {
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

        socket.on('game:rejoin', ({ roomId, token } = {}) => {
            handleRejoin(io, socket, roomId, token);
        });

        // join for spectator
        socket.on('spectate:join', ({ roomId } = {}) => {
            const room = rooms.get(roomId);
            if (!room) {
                return socket.emit('error', { message: `Room ${roomId} not found.` });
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
        socket.on('game:move', ({ roomId, move } = {}) => {
            handleMove(io, socket, roomId, move);
        });

        //game:resign
        socket.on('game:resign', ({ roomId } = {}) => {
            handleResign(io, socket, roomId);
        });

        // game:offer_draw 
        socket.on('game:offer_draw', ({ roomId } = {}) => {
            handleOfferDraw(io, socket, roomId);
        });

        // game:accept_draw
        socket.on('game:accept_draw', ({ roomId } = {}) => {
            handleAcceptDraw(io, socket, roomId);
        });

        // disconnect 
        socket.on('disconnect', (reason) => {
            console.log(`[WS] Disconnected: ${socket.id} (${reason})`);
            dequeue(socket.id);
            handleDisconnect(io, socket.id);
            for (const room of rooms.values()) {
                if (room.spectators && room.spectators.has(socket.id)) {
                    room.spectators.delete(socket.id);
                    break;
                }
            }
        });
    });
}

module.exports = { registerSocketHandlers };