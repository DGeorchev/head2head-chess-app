import { groupMoves } from '../lib/chess';

export default function MoveList({ moveHistory }) {
  const rows = groupMoves(moveHistory);
  if (rows.length === 0) return <p className="muted">No moves yet.</p>;

  return (
    <ol className="moves">
      {rows.map((row) => (
        <li key={row.number}>
          <span className="muted">{row.number}.</span> {row.white} {row.black ?? ''}
        </li>
      ))}
    </ol>
  );
}
