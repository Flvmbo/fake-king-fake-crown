import { CARD_BY_ID, cardIdOf } from '@fkfc/engine';
import { cardImage, cardName } from '../lib/text';
import { actions, useGame } from '../store';
import { Sheet } from './Sheet';

/**
 * A card name you can open: tap for the full card, hover (or keyboard focus) on a wide
 * screen for a quick look. Used wherever a card is mentioned: the log, prompts, offers.
 */
export function CardChip({ card, thumb = false }: { card: string; thumb?: boolean }) {
  return (
    <button
      type="button"
      className={`card-chip${thumb ? ' is-thumb' : ''}`}
      onClick={() => actions.peek(card)}
      aria-label={`${cardName(card)}: show the card`}
    >
      {thumb ? <img src={cardImage(card)} alt="" /> : cardName(card)}
      <span className="card-chip-pop" aria-hidden="true">
        <img src={cardImage(card)} alt="" loading="lazy" />
      </span>
    </button>
  );
}

/** The card asked for, full size, with its text. */
export function CardPeek() {
  const card = useGame((s) => s.peek);
  if (!card) return null;
  const def = CARD_BY_ID.get(cardIdOf(card));
  return (
    <Sheet title={def?.name ?? 'Card'} onClose={() => actions.peek(null)}>
      <div className="peek">
        <img src={cardImage(card)} alt="" />
        <div>
          <p className="card-deck">
            {def?.deck === 'king' ? 'King deck' : 'Noble deck'}, {def?.qty}{' '}
            {def?.qty === 1 ? 'copy' : 'copies'}
          </p>
          {def?.text.map((t, i) => (
            <p key={i}>
              {i > 0 && <strong>Or: </strong>}
              {t}
            </p>
          ))}
        </div>
      </div>
    </Sheet>
  );
}
