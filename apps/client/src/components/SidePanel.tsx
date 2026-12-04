import type { Effect, GameView } from '@fkfc/engine';
import { useEffect, useRef, useState } from 'react';
import { useNames } from '../lib/hooks';
import { cardsIn, describe, effectText } from '../lib/text';
import { quip } from '../lib/voice';
import { CardChip } from './CardPeek';
import { actions, useGame } from '../store';

export function Effects({ game }: { game: GameView }) {
  const n = useNames();
  const me = game.me;
  const [error, setError] = useState<string | null>(null);
  if (game.effects.length === 0) return null;

  function action(e: Effect) {
    if (!me || game.pending || game.phase === 'ended') return null;
    if (e.kind === 'badBlood' && (e.a === me || e.b === me)) {
      const other = e.a === me ? e.b : e.a;
      return (
        <button
          className="btn-outline"
          onClick={async () =>
            setError(await actions.act({ type: 'settleBadBlood', effectId: e.id }))
          }
        >
          Pay {n(other)} 200 to end it
        </button>
      );
    }
    if (e.kind === 'indebted' && e.debtor !== me && e.creditor !== me) {
      return (
        <button
          className="btn-outline"
          onClick={async () => setError(await actions.act({ type: 'freeDebtor', effectId: e.id }))}
        >
          Pay {n(e.creditor)} 200 to free {n(e.debtor)}
        </button>
      );
    }
    return null;
  }

  return (
    <section className="effects" aria-label="Lasting effects">
      <h2>In effect</h2>
      <ul>
        {game.effects.map((e) => (
          <li key={e.id}>
            <p>{effectText(e, n, me)}</p>
            {action(e)}
          </li>
        ))}
      </ul>
      {error && <p className="error">{error}</p>}
    </section>
  );
}

export function EventLog({ game }: { game: GameView }) {
  const n = useNames();
  const log = useGame((s) => s.log);
  const end = useRef<HTMLLIElement>(null);
  const lines = log
    .map((l) => ({
      id: l.id,
      type: l.event.type,
      text: describe(l.event, n, game.me),
      quip: quip(l.event, l.id),
      cards: cardsIn(l.event),
    }))
    .filter((l): l is typeof l & { text: string } => l.text !== null);
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'nearest' });
  }, [lines.length]);
  return (
    <section className="log" aria-label="The court record">
      <h2>The court record</h2>
      <ol>
        {lines.map((l) => (
          <li key={l.id} className={`log-${l.type}`}>
            <span>{l.text}</span>
            {l.quip && <span className="log-quip">{l.quip}</span>}
            {l.cards.length > 0 && (
              <span className="log-cards">
                {l.cards.map((c) => (
                  <CardChip key={c} card={c} thumb />
                ))}
              </span>
            )}
          </li>
        ))}
        <li ref={end} aria-hidden="true" />
      </ol>
    </section>
  );
}
