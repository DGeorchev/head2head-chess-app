// Dev: the Vite server and the backend are separate (backend on :3000).
// Production: the backend serves this app, so the API lives on the same origin.
export const SERVER_URL = import.meta.env.VITE_SERVER_URL
  ?? (import.meta.env.PROD
    ? window.location.origin
    : `${window.location.protocol}//${window.location.hostname}:3000`);

// Mirrors the backend rule in matchmaking.js (isValidPlayerId).
const PLAYER_NAME_RE = /^[a-zA-Z0-9_-]{2,20}$/;

export function validatePlayerName(name) {
  const trimmed = name.trim();
  if (!trimmed) return 'Enter a player name first.';
  if (!PLAYER_NAME_RE.test(trimmed)) {
    return 'Name must be 2-20 characters: letters, numbers, "-" or "_".';
  }
  return null;
}
