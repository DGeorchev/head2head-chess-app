'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  rooms, createRoom, createPlayer, getPlayerColor, roomPublicState,
} = require('../../src/lib/roomState');

test('createPlayer trims the name and issues a unique token', () => {
  const a = createPlayer('s1', '  Alice ');
  const b = createPlayer('s2', 'Bob');
  assert.equal(a.playerId, 'Alice');
  assert.equal(a.connected, true);
  assert.notEqual(a.token, b.token);
});

test('createRoom registers a waiting room with the start position', () => {
  const room = createRoom('room-1');
  assert.equal(rooms.get('room-1'), room);
  assert.equal(room.status, 'waiting');
  assert.equal(room.chess.turn(), 'w');
  assert.ok(room.createdAt <= Date.now());
  rooms.delete('room-1');
});

test('getPlayerColor maps a socket id to its seat', () => {
  const room = createRoom('room-2');
  room.white = createPlayer('sock-w', 'White');
  room.black = createPlayer('sock-b', 'Black');
  assert.equal(getPlayerColor(room, 'sock-w'), 'w');
  assert.equal(getPlayerColor(room, 'sock-b'), 'b');
  assert.equal(getPlayerColor(room, 'someone-else'), null);
  rooms.delete('room-2');
});

test('roomPublicState never leaks socket ids or tokens', () => {
  const room = createRoom('room-3');
  room.white = createPlayer('secret-socket-id', 'White');
  room.black = createPlayer('another-socket-id', 'Black');
  room.drawOffer = 'b';

  const state = roomPublicState(room);
  const serialized = JSON.stringify(state);
  assert.equal(state.white, 'White');
  assert.equal(state.drawOffer, 'black');
  assert.equal(state.whiteConnected, true);
  assert.ok(!serialized.includes('secret-socket-id'));
  assert.ok(!serialized.includes(room.white.token));
  rooms.delete('room-3');
});

test('roomPublicState reports a missing seat as null / disconnected', () => {
  const room = createRoom('room-4');
  const state = roomPublicState(room);
  assert.equal(state.white, null);
  assert.equal(state.whiteConnected, false);
  assert.equal(state.drawOffer, null);
  rooms.delete('room-4');
});
