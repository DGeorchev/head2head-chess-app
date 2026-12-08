import { pieceGlyph } from '../lib/chess';

const CHOICES = ['q', 'r', 'b', 'n'];

export default function PromotionPicker({ color, onPick, onCancel }) {
  return (
    <div className="promotion-box" role="dialog" aria-label="Choose promotion piece">
      <strong>Promote to:</strong>
      <div className="promotion-options">
        {CHOICES.map((piece) => {
          const glyph = pieceGlyph(piece);
          return (
            <button key={piece} type="button" onClick={() => onPick(piece)} aria-label={`Promote to ${piece}`}>
              <span className={color === 'w' ? 'white-piece' : 'black-piece'}>{glyph}</span>
            </button>
          );
        })}
        <button type="button" className="secondary" onClick={onCancel}>Cancel</button>
      </div>
    </div>
  );
}
