// Solid glyphs for both sides (colored via CSS); U+FE0E forces text, not emoji, rendering.
const TEXT = '︎';
export const PIECES = {
  p: `♟${TEXT}`, r: `♜${TEXT}`, n: `♞${TEXT}`,
  b: `♝${TEXT}`, q: `♛${TEXT}`, k: `♚${TEXT}`,
};

/** Glyph for a FEN piece letter of either case ('' for empty). */
export function pieceGlyph(piece) {
  return piece ? PIECES[piece.toLowerCase()] : '';
}

export function fenToBoard(fen) {
  const placement = fen.split(' ')[0];
  return placement.split('/').map((rank) => {
    const row = [];
    for (const char of rank) {
      if (/\d/.test(char)) {
        for (let i = 0; i < Number(char); i += 1) row.push('');
      } else {
        row.push(char);
      }
    }
    return row;
  });
}

export function squareName(row, col) {
  return `${'abcdefgh'[col]}${8 - row}`;
}

/** Piece letter on a square ('' when empty), e.g. pieceAt(board, 'e2') -> 'P'. */
export function pieceAt(board, square) {
  const col = 'abcdefgh'.indexOf(square[0]);
  const row = 8 - Number(square[1]);
  return board[row]?.[col] ?? '';
}

/** 'w' | 'b' | null for a FEN piece letter. */
export function pieceColor(piece) {
  if (!piece) return null;
  return piece === piece.toUpperCase() ? 'w' : 'b';
}

/** True when a pawn move from -> to lands on the last rank (needs promotion). */
export function isPromotionMove(board, from, to) {
  const piece = pieceAt(board, from);
  if (piece.toLowerCase() !== 'p') return false;
  const targetRank = to[1];
  return (piece === 'P' && targetRank === '8') || (piece === 'p' && targetRank === '1');
}

/** Groups flat half-moves into numbered pairs: [{ number, white, black }]. */
export function groupMoves(moveHistory) {
  const rows = [];
  moveHistory.forEach((move, index) => {
    if (index % 2 === 0) rows.push({ number: index / 2 + 1, white: move.san, black: null });
    else rows[rows.length - 1].black = move.san;
  });
  return rows;
}
