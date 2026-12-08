'use strict';

const SQUARE_RE = /^[a-h][1-8]$/;
const PROMOTIONS = new Set(['q', 'r', 'b', 'n']);
const PLAYER_ID_RE = /^[a-zA-Z0-9_-]{2,20}$/;

function isValidPlayerId(id) {
  return typeof id === 'string' && PLAYER_ID_RE.test(id.trim());
}

function isValidRoomId(id) {
  return typeof id === 'string' && id.length > 0 && id.length <= 64;
}

// Returns a clean { from, to, promotion } object, or null if the payload is malformed.
function parseMove(move) {
  if (!move || typeof move !== 'object') return null;
  const { from, to, promotion } = move;
  if (typeof from !== 'string' || typeof to !== 'string') return null;
  if (!SQUARE_RE.test(from) || !SQUARE_RE.test(to)) return null;
  if (promotion !== undefined && !PROMOTIONS.has(promotion)) return null;
  return promotion ? { from, to, promotion } : { from, to };
}

module.exports = { isValidPlayerId, isValidRoomId, parseMove };
