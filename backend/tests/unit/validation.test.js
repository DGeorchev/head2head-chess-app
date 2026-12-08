'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { isValidPlayerId, isValidRoomId, parseMove } = require('../../src/lib/validation');

test('isValidPlayerId accepts 2-20 chars of letters, digits, - and _', () => {
  for (const ok of ['ab', 'Magnus_C', 'player-1', 'A'.repeat(20)]) {
    assert.equal(isValidPlayerId(ok), true, ok);
  }
});

test('isValidPlayerId rejects bad names and non-strings', () => {
  for (const bad of ['a', 'A'.repeat(21), 'has space', '<script>', 'ünï', '', '  ', null, undefined, 42, {}]) {
    assert.equal(isValidPlayerId(bad), false, String(bad));
  }
});

test('isValidRoomId requires a non-empty string of sane length', () => {
  assert.equal(isValidRoomId('abc'), true);
  for (const bad of ['', 'x'.repeat(65), null, 7, {}, []]) {
    assert.equal(isValidRoomId(bad), false);
  }
});

test('parseMove returns a clean move object', () => {
  assert.deepEqual(parseMove({ from: 'e2', to: 'e4' }), { from: 'e2', to: 'e4' });
  assert.deepEqual(parseMove({ from: 'a7', to: 'a8', promotion: 'n' }), { from: 'a7', to: 'a8', promotion: 'n' });
});

test('parseMove strips unknown fields', () => {
  assert.deepEqual(parseMove({ from: 'e2', to: 'e4', evil: 'x' }), { from: 'e2', to: 'e4' });
});

test('parseMove rejects malformed moves', () => {
  const bad = [
    null, undefined, 'e2e4', 5, {},
    { from: 'e2' }, { to: 'e4' },
    { from: 'e9', to: 'e4' }, { from: 'i2', to: 'e4' }, { from: 'E2', to: 'e4' },
    { from: ['e2'], to: 'e4' },
    { from: 'e7', to: 'e8', promotion: 'k' },
    { from: 'e7', to: 'e8', promotion: 'Q' },
  ];
  for (const move of bad) assert.equal(parseMove(move), null, JSON.stringify(move));
});
