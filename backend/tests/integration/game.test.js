'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { startServer, once, waitFor, match, sleep } = require('../helpers/server');

let server;
test.before(async () => { server = await startServer(); });
test.after(async () => { await server.stop(); });

/**
 * Plays [socket, from, to, promotion?] moves from the start position, waiting for
 * `watcher` to see each one applied before sending the next.
 */
async function play(roomId, watcher, moves) {
  for (let i = 0; i < moves.length; i += 1) {
    const [socket, from, to, promotion] = moves[i];
    const applied = waitFor(watcher, 'game:state', (s) => s.moveHistory.length === i + 1);
    socket.emit('game:move', { roomId, move: promotion ? { from, to, promotion } : { from, to } });
    await applied;
  }
}

test('matchmaking pairs two players with opposite colors', async () => {
  const { white, black, roomId } = await match(server, 'Alice', 'Bob');
  assert.ok(roomId);
  assert.equal(white.color, 'w');
  assert.equal(black.color, 'b');
  assert.notEqual(white.token, black.token);
  assert.equal(white.opponentId, black.state.black);
  assert.equal(white.state.status, 'active');
  assert.equal(white.state.fen.split(' ')[0], 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR');
});

test('a legal move is broadcast to both players and spectators', async () => {
  const { white, black, roomId } = await match(server, 'MoveW', 'MoveB');
  const spectator = await server.connect();
  const joined = once(spectator, 'spectate:joined');
  spectator.emit('spectate:join', { roomId });
  await joined;

  const toBlack = waitFor(black.socket, 'game:state', (s) => s.moveHistory.length === 1);
  const toSpectator = waitFor(spectator, 'game:state', (s) => s.moveHistory.length === 1);
  white.socket.emit('game:move', { roomId, move: { from: 'e2', to: 'e4' } });

  const [b, s] = await Promise.all([toBlack, toSpectator]);
  assert.equal(b.moveHistory[0].san, 'e4');
  assert.equal(b.turn, 'b');
  assert.deepEqual(b.fen, s.fen);
});

test('rejects wrong turn, illegal moves and malformed payloads', async () => {
  const { white, black, roomId } = await match(server, 'RuleW', 'RuleB');

  let err = once(black.socket, 'move:error');
  black.socket.emit('game:move', { roomId, move: { from: 'e7', to: 'e5' } });
  assert.match((await err).message, /not your turn/i);

  err = once(white.socket, 'move:error');
  white.socket.emit('game:move', { roomId, move: { from: 'e2', to: 'e5' } });
  assert.match((await err).message, /Illegal move/);

  err = once(white.socket, 'move:error');
  white.socket.emit('game:move', { roomId, move: { from: 'z9', to: 'e4' } });
  assert.match((await err).message, /Invalid move payload/);

  err = once(white.socket, 'move:error');
  white.socket.emit('game:move', { roomId, move: null });
  assert.match((await err).message, /Invalid move payload/);
});

test('spectators cannot move and unknown rooms are reported', async () => {
  const { roomId } = await match(server, 'SpecW', 'SpecB');
  const spectator = await server.connect();
  const joined = once(spectator, 'spectate:joined');
  spectator.emit('spectate:join', { roomId });
  await joined;

  const err = once(spectator, 'move:error');
  spectator.emit('game:move', { roomId, move: { from: 'e2', to: 'e4' } });
  assert.match((await err).message, /Spectators cannot make moves/);

  const missing = once(spectator, 'error');
  spectator.emit('spectate:join', { roomId: 'does-not-exist' });
  assert.match((await missing).message, /not found/i);
});

test("fool's mate ends in checkmate and is saved with moves and PGN headers", async () => {
  const { white, black, roomId } = await match(server, 'FoolW', 'FoolB');
  const over = once(white.socket, 'game:over');
  const saved = waitFor(white.socket, 'game:state', (s) => s.status === 'finished');

  await play(roomId, white.socket, [
    [white.socket, 'f2', 'f3'],
    [black.socket, 'e7', 'e5'],
    [white.socket, 'g2', 'g4'],
  ]);
  black.socket.emit('game:move', { roomId, move: { from: 'd8', to: 'h4' } });

  const result = await over;
  assert.equal(result.outcome, 'black');
  assert.equal(result.reason, 'checkmate');
  await saved;

  const { status, body } = await server.get(`/api/games/${roomId}`);
  assert.equal(status, 200);
  // Colors are random, so derive the expected names from the seats we were given.
  const whiteName = white.state.white;
  const blackName = black.state.black;
  assert.equal(body.white_id, whiteName);
  assert.equal(body.black_id, blackName);
  assert.equal(body.outcome, 'black');
  assert.equal(body.move_count, 4);
  assert.deepEqual(body.moves.map((m) => m.san), ['f3', 'e5', 'g4', 'Qh4#']);
  assert.deepEqual(body.moves.map((m) => m.ply), [1, 2, 3, 4]);
  assert.ok(body.pgn.includes(`[White "${whiteName}"]`));
  assert.ok(body.pgn.includes(`[Black "${blackName}"]`));
  assert.match(body.pgn, /\[Result "0-1"\]/);

  const list = await server.get('/api/games');
  assert.ok(list.body.some((g) => g.room_id === roomId));
});

test('pawn promotion honors the chosen piece', async () => {
  const { white, black, roomId } = await match(server, 'PromoW', 'PromoB');

  await play(roomId, white.socket, [
    [white.socket, 'a2', 'a4'],
    [black.socket, 'b7', 'b5'],
    [white.socket, 'a4', 'b5'],
    [black.socket, 'a7', 'a6'],
    [white.socket, 'b5', 'a6'],
    [black.socket, 'c8', 'b7'],
    [white.socket, 'a6', 'b7'],
    [black.socket, 'g8', 'f6'],
    [white.socket, 'b7', 'a8', 'n'],
  ]);

  const { body } = await server.get(`/api/spectate/${roomId}`);
  assert.equal(body.moveHistory.at(-1).san, 'bxa8=N');
});

test('resignation ends the game and is persisted', async () => {
  const { white, black, roomId } = await match(server, 'ResW', 'ResB');
  const over = once(black.socket, 'game:over');
  const saved = waitFor(black.socket, 'game:state', (s) => s.status === 'finished');
  white.socket.emit('game:resign', { roomId });

  const result = await over;
  assert.deepEqual([result.outcome, result.reason], ['black', 'resignation']);
  await saved;
  const { body } = await server.get(`/api/games/${roomId}`);
  assert.equal(body.reason, 'resignation');
  assert.equal(body.move_count, 0);
  assert.deepEqual(body.moves, []);
});

test('draw offers: accept rules, offer cleared by a move, agreement ends the game', async () => {
  const { white, black, roomId } = await match(server, 'DrawW', 'DrawB');

  let err = once(white.socket, 'error');
  white.socket.emit('game:accept_draw', { roomId });
  assert.match((await err).message, /No draw offer/);

  let offered = once(black.socket, 'game:draw_offered');
  white.socket.emit('game:offer_draw', { roomId });
  assert.equal((await offered).by, 'white');

  err = once(white.socket, 'error');
  white.socket.emit('game:accept_draw', { roomId });
  assert.match((await err).message, /Waiting for your opponent/);

  const cleared = waitFor(black.socket, 'game:state', (s) => s.moveHistory.length === 1 && s.drawOffer === null);
  white.socket.emit('game:move', { roomId, move: { from: 'e2', to: 'e4' } });
  await cleared;

  offered = once(black.socket, 'game:draw_offered');
  white.socket.emit('game:offer_draw', { roomId });
  await offered;

  const over = once(white.socket, 'game:over');
  black.socket.emit('game:accept_draw', { roomId });
  const result = await over;
  assert.deepEqual([result.outcome, result.reason], ['draw', 'agreement']);
});

test('queue rejects invalid names and double-queueing', async () => {
  const s = await server.connect();
  let err = once(s, 'error');
  s.emit('queue:join', { playerId: '<b>x</b>' });
  assert.match((await err).message, /Invalid playerId/);

  const joined = once(s, 'queue:joined');
  s.emit('queue:join', { playerId: 'Solo' });
  assert.equal((await joined).position, 1);

  err = once(s, 'error');
  s.emit('queue:join', { playerId: 'Solo' });
  assert.match((await err).message, /already in the queue/);
  await sleep(10);
});
