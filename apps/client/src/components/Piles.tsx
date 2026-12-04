// The middle of the table: the King's deck, the discard pile and the Noble deck. Draws are
// shown as card backs flying from the right deck to whoever drew; a reshuffle sweeps the
// discard pile back into its deck.

import type { GameView } from '@fkfc/engine';
import { useEffect, useRef, useState } from 'react';
import { useNames } from '../lib/hooks';
import { cardImage, cardName } from '../lib/text';
import { useGame } from '../store';
import { CardChip } from './CardPeek';
import { Sheet } from './Sheet';

type DeckName = 'king' | 'noble';

const DECK_TITLE: Record<DeckName, string> = { king: 'King’s deck', noble: 'Noble deck' };
const FLIGHT_MS = 560;
const STAGGER_MS = 140;

const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export function Piles({ game }: { game: GameView }) {
  const [open, setOpen] = useState<DeckName | 'discard' | null>(null);
  const [shuffling, setShuffling] = useState<Record<DeckName, number>>({ king: 0, noble: 0 });
  const [said, setSaid] = useState('');
  const decks = useRef<Record<DeckName, HTMLButtonElement | null>>({ king: null, noble: null });
  const log = useGame((s) => s.log);
  const n = useNames();
  // Only events that arrive while the table is on screen move anything; history stays put.
  const seen = useRef<number | null>(null);

  useEffect(() => {
    const lastId = log.at(-1)?.id ?? -1;
    if (seen.current === null) {
      seen.current = lastId;
      return;
    }
    const fresh = log.filter((l) => l.id > (seen.current as number));
    seen.current = lastId;
    let delay = 0;
    for (const { event: e } of fresh) {
      if (e.type === 'cardsDrawn') {
        const role = game.players.find((p) => p.id === e.playerId)?.role ?? 'noble';
        const from = decks.current[role];
        const to = e.playerId === game.me ? document.getElementById('hand') : seatOf(e.playerId);
        if (from && to && !reducedMotion()) {
          for (let i = 0; i < Math.min(e.count, 4); i++)
            fly(from, to, role, delay + i * STAGGER_MS);
          delay += Math.min(e.count, 4) * STAGGER_MS;
        }
        setSaid(
          `${e.playerId === game.me ? 'You' : n(e.playerId)} drew ${e.count} ${e.count === 1 ? 'card' : 'cards'}.`,
        );
      } else if (e.type === 'deckReshuffled') {
        setShuffling((s) => ({ ...s, [e.deck]: s[e.deck] + 1 }));
      }
    }
  }, [log, game, n]);

  const last = [...log].reverse().find((l) => l.event.type === 'cardPlayed');
  const lastCard = last?.event.type === 'cardPlayed' ? last.event.card : null;

  return (
    <div className="piles">
      {(['king', 'noble'] as const).map((deck) => (
        <Deck
          key={deck}
          deck={deck}
          count={game.decks[deck].drawCount}
          shuffle={shuffling[deck]}
          ref={(el) => {
            decks.current[deck] = el;
          }}
          onOpen={() => setOpen(deck)}
        />
      ))}
      <button
        className="pile pile-discard"
        onClick={() => (lastCard ? setOpen('discard') : undefined)}
        aria-label={
          lastCard ? `Discard pile, ${cardName(lastCard)} on top. Show it` : 'Discard pile, empty'
        }
      >
        {lastCard ? (
          <img key={last?.id} className="pile-top" src={cardImage(lastCard)} alt="" />
        ) : (
          <span className="pile-empty" aria-hidden="true" />
        )}
      </button>
      <p className="sr-only" aria-live="polite">
        {said}
      </p>
      {open && open !== 'discard' && (
        <DeckSheet game={game} deck={open} onClose={() => setOpen(null)} />
      )}
      {open === 'discard' && <DiscardSheet game={game} onClose={() => setOpen(null)} />}
    </div>
  );
}

function Deck({
  deck,
  count,
  shuffle,
  ref,
  onOpen,
}: {
  deck: DeckName;
  count: number;
  shuffle: number;
  ref: (el: HTMLButtonElement | null) => void;
  onOpen: () => void;
}) {
  // A thinner stack as the deck runs down.
  const layers = count === 0 ? 0 : count > 12 ? 3 : count > 4 ? 2 : 1;
  return (
    <button
      ref={ref}
      // A new key restarts the shuffle animation on every reshuffle.
      key={shuffle}
      className={`pile pile-${deck}${shuffle ? ' is-shuffled' : ''}`}
      onClick={onOpen}
      aria-label={`${DECK_TITLE[deck]}, ${count} ${count === 1 ? 'card' : 'cards'} left`}
    >
      {layers === 0 && <span className="pile-empty" aria-hidden="true" />}
      {Array.from({ length: layers }, (_, i) => (
        <img
          key={i}
          className="pile-back"
          src={`/cards/back-${deck}.svg`}
          alt=""
          style={{ transform: `translate(${(layers - 1 - i) * -2}px, ${(layers - 1 - i) * -2}px)` }}
        />
      ))}
      <span className="pile-count" aria-hidden="true">
        {count}
      </span>
    </button>
  );
}

function DeckSheet({
  game,
  deck,
  onClose,
}: {
  game: GameView;
  deck: DeckName;
  onClose: () => void;
}) {
  const { drawCount, discard } = game.decks[deck];
  return (
    <Sheet title={DECK_TITLE[deck]} onClose={onClose}>
      <div className="pile-sheet">
        <p>
          {drawCount} {drawCount === 1 ? 'card' : 'cards'} left to draw. {discard.length} in its
          discard pile.
        </p>
        <p className="hint">
          {deck === 'king'
            ? 'Only the King draws from this deck.'
            : 'Every noble draws from this deck.'}{' '}
          When it runs out, its discard pile is shuffled back in.
        </p>
        <DiscardList cards={discard} />
      </div>
    </Sheet>
  );
}

function DiscardSheet({ game, onClose }: { game: GameView; onClose: () => void }) {
  const all = [...game.decks.noble.discard, ...game.decks.king.discard];
  return (
    <Sheet title="Discard pile" onClose={onClose}>
      <div className="pile-sheet">
        <p>
          {all.length} {all.length === 1 ? 'card' : 'cards'} played or thrown away since the last
          shuffle. Tap one to read it.
        </p>
        <h3>Noble cards</h3>
        <DiscardList cards={game.decks.noble.discard} />
        <h3>King’s cards</h3>
        <DiscardList cards={game.decks.king.discard} />
      </div>
    </Sheet>
  );
}

function DiscardList({ cards }: { cards: string[] }) {
  if (cards.length === 0) return <p className="hint">Nothing yet.</p>;
  return (
    <ul className="pile-list">
      {/* Most recent first. */}
      {[...cards].reverse().map((c) => (
        <li key={c}>
          <CardChip card={c} />
        </li>
      ))}
    </ul>
  );
}

function seatOf(playerId: string): HTMLElement | null {
  return document.querySelector(`[data-seat="${CSS.escape(playerId)}"]`);
}

/** One card back from a deck to a seat (or your hand), drawn over everything. */
function fly(from: HTMLElement, to: HTMLElement, deck: DeckName, delay: number): void {
  const a = from.getBoundingClientRect();
  const b = to.getBoundingClientRect();
  const card = document.createElement('img');
  card.src = `/cards/back-${deck}.svg`;
  card.alt = '';
  card.className = 'pile-flight';
  card.style.width = `${a.width}px`;
  card.style.left = `${a.left}px`;
  card.style.top = `${a.top}px`;
  document.body.appendChild(card);
  const dx = b.left + b.width / 2 - (a.left + a.width / 2);
  const dy = b.top + Math.min(b.height, 120) / 2 - (a.top + a.height / 2);
  const anim = card.animate(
    [
      { transform: 'translate(0, 0) rotate(0deg) scale(1)', opacity: 1 },
      {
        transform: `translate(${dx * 0.5}px, ${dy * 0.5 - 30}px) rotate(${dx > 0 ? 12 : -12}deg) scale(0.9)`,
        opacity: 1,
        offset: 0.5,
      },
      { transform: `translate(${dx}px, ${dy}px) rotate(0deg) scale(0.55)`, opacity: 0 },
    ],
    { duration: FLIGHT_MS, delay, easing: 'cubic-bezier(0.3, 0.7, 0.4, 1)', fill: 'backwards' },
  );
  anim.onfinish = anim.oncancel = () => card.remove();
}
