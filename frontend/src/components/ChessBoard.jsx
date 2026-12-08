import { fenToBoard, pieceGlyph, squareName } from '../lib/chess';

export default function ChessBoard({ fen, selected, onSquareClick, orientation }) {
  const board = fenToBoard(fen);
  const flipped = orientation === 'black';
  const displayBoard = flipped
    ? [...board].reverse().map((row) => [...row].reverse())
    : board;

  return (
    <div className="board" role="grid" aria-label="Chess board">
      {displayBoard.map((row, displayRow) => row.map((piece, displayCol) => {
        const rowIndex = flipped ? 7 - displayRow : displayRow;
        const colIndex = flipped ? 7 - displayCol : displayCol;
        const square = squareName(rowIndex, colIndex);
        const isDark = (rowIndex + colIndex) % 2 === 1;
        const isSelected = selected === square;
        return (
          <button
            key={square}
            type="button"
            className={`square ${isDark ? 'dark' : 'light'} ${isSelected ? 'selected' : ''}`}
            onClick={() => onSquareClick(square)}
            aria-label={piece ? `${square}, ${piece === piece.toUpperCase() ? 'white' : 'black'} piece` : square}
            aria-pressed={isSelected}
          >
            <span className={piece === piece.toUpperCase() ? 'white-piece' : 'black-piece'}>{pieceGlyph(piece)}</span>
            <small>{square}</small>
          </button>
        );
      }))}
    </div>
  );
}
