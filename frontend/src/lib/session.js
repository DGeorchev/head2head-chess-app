// Remembers your seat (color, token, ...) in this tab so a refresh can rejoin the game.

const key = (roomId, field) => `room:${roomId}:${field}`;

export function rememberSeat(roomId, { color, playerId, opponentId, spectatorLink, state, token }) {
  if (color) sessionStorage.setItem(key(roomId, 'color'), color);
  if (playerId) sessionStorage.setItem(key(roomId, 'playerId'), playerId);
  if (opponentId) sessionStorage.setItem(key(roomId, 'opponentId'), opponentId);
  sessionStorage.setItem(key(roomId, 'spectatorLink'), spectatorLink ?? `/spectate/${roomId}`);
  if (token) sessionStorage.setItem(key(roomId, 'token'), token);
  if (state) sessionStorage.setItem(key(roomId, 'initialState'), JSON.stringify(state));
}

export function getSeat(roomId) {
  return {
    color: sessionStorage.getItem(key(roomId, 'color')),
    playerId: sessionStorage.getItem(key(roomId, 'playerId')),
    token: sessionStorage.getItem(key(roomId, 'token')),
  };
}

export function getSavedState(roomId) {
  const raw = sessionStorage.getItem(key(roomId, 'initialState'));
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}
