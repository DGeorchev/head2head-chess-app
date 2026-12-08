// Solid glyphs for both sides (colored in CSS). The U+FE0E suffix stops browsers
// from drawing them as emoji.
const TEXT = '︎';
export const PIECES = {
  p: `♟${TEXT}`, r: `♜${TEXT}`, n: `♞${TEXT}`,
  b: `♝${TEXT}`, q: `♛${TEXT}`, k: `♚${TEXT}`,
};

// Glyph for a FEN piece letter, either case ('' for an empty square)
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

// Piece letter on a square, e.g. pieceAt(board, 'e2') -> 'P'
export function pieceAt(board, square) {
  const col = 'abcdefgh'.indexOf(square[0]);
  const row = 8 - Number(square[1]);
  return board[row]?.[col] ?? '';
}

// 'w', 'b', or null for an empty square
export function pieceColor(piece) {
  if (!piece) return null;
  return piece === piece.toUpperCase() ? 'w' : 'b';
}

// True if a pawn moving from -> to reaches the last rank
export function isPromotionMove(board, from, to) {
  const piece = pieceAt(board, from);
  if (piece.toLowerCase() !== 'p') return false;
  const targetRank = to[1];
  return (piece === 'P' && targetRank === '8') || (piece === 'p' && targetRank === '1');
}

// Turns the flat move list into numbered pairs: [{ number, white, black }]
export function groupMoves(moveHistory) {
  const rows = [];
  moveHistory.forEach((move, index) => {
    if (index % 2 === 0) rows.push({ number: index / 2 + 1, white: move.san, black: null });
    else rows[rows.length - 1].black = move.san;
  });
  return rows;
}
