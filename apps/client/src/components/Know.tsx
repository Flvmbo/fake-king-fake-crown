// What you've learned that the table can't see: your face-down cards, hands you looked at,
// cards that changed hands with you. Gathered from your own view and event log.

import type { GameView } from '@fkfc/engine';
import { useNames } from '../lib/hooks';
import { useGame } from '../store';
import { CardChip } from './CardPeek';

export function Know({ game }: { game: GameView }) {
  const n = useNames();
  const log = useGame((s) => s.log);
  const seenHands = useGame((s) => s.seenHands);
  const seenFaceDown = useGame((s) => s.seenFaceDown);
  const me = game.me;
  if (!me) return null;
  const who = (id: string) => (id === me ? 'you' : n(id));

  const mine = game.players.flatMap((p) =>
    p.faceDown.filter((f) => f.card && f.placedBy === me).map((f) => ({ at: p.id, card: f.card! })),
  );
  const moved: { key: string; text: string; card: string }[] = [];
  for (const { id, event: e } of log) {
    if (e.type === 'tradeCompleted' && (e.offer.from === me || e.offer.to === me)) {
      const other = e.offer.from === me ? e.offer.to : e.offer.from;
      const gave = e.offer.from === me ? e.offer.give.card : e.card;
      const got = e.offer.from === me ? e.card : e.offer.give.card;
      if (gave) moved.push({ key: `${id}g`, text: `${n(other)} has your`, card: gave });
      if (got) moved.push({ key: `${id}t`, text: `You got from ${n(other)}:`, card: got });
    }
    if (e.type === 'cardTaken' && e.card && e.to && (e.from === me || e.to === me)) {
      moved.push(
        e.from === me
          ? { key: `${id}x`, text: `${n(e.to)} took your`, card: e.card }
          : { key: `${id}y`, text: `You took from ${n(e.from)}:`, card: e.card },
      );
    }
  }
  const hands = Object.entries(seenHands).filter(([id]) => id !== me);
  const empty = mine.length + moved.length + hands.length + seenFaceDown.length === 0;

  return (
    <section className="know" aria-label="What you know">
      <h2>What you know</h2>
      {empty && (
        <p className="hint">
          Your face-down cards, hands you look at and cards you trade show up here.
        </p>
      )}
      {mine.length > 0 && (
        <div>
          <h3>Your face-down cards</h3>
          <ul>
            {mine.map((m) => (
              <li key={m.card}>
                <CardChip card={m.card} />{' '}
                {m.card.startsWith('knight#') || m.card.startsWith('k-knight#')
                  ? '(real)'
                  : '(bluff)'}{' '}
                in front of {who(m.at)}
              </li>
            ))}
          </ul>
        </div>
      )}
      {seenFaceDown.length > 0 && (
        <div>
          <h3>Face-down cards you looked at</h3>
          <ul>
            {seenFaceDown.map((f, i) => (
              <li key={i}>
                {n(f.of)}: <CardChip card={f.card} />
              </li>
            ))}
          </ul>
        </div>
      )}
      {hands.map(([id, cards]) => (
        <div key={id}>
          <h3>{n(id)}’s hand, when you looked</h3>
          <p className="know-cards">
            {cards.map((c) => (
              <CardChip key={c} card={c} thumb />
            ))}
          </p>
        </div>
      ))}
      {moved.length > 0 && (
        <div>
          <h3>Cards that changed hands</h3>
          <ul>
            {moved.map((m) => (
              <li key={m.key}>
                {m.text} <CardChip card={m.card} />
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
