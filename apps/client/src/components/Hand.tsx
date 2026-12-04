import { CARD_BY_ID, cardIdOf } from '@fkfc/engine';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { cardImage, cardName } from '../lib/text';

export function cardAlt(uid: string): string {
  const def = CARD_BY_ID.get(cardIdOf(uid));
  return def ? `${def.name}: ${def.text.join(' Or: ')}` : 'Card';
}

/** Width of an element, kept up to date. */
function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(e!.contentRect.width));
    ro.observe(el);
    setWidth(el.getBoundingClientRect().width);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

/**
 * Your hand: one overlapping row that always fits the screen, however many cards you hold.
 * Tap a card to lift it and read it; tap it again (or "Play") to open it. Arrow keys move
 * along the row.
 */
export function Hand({
  cards,
  onPick,
  canPlay,
}: {
  cards: string[];
  onPick: (uid: string) => void;
  canPlay: boolean;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [lifted, setLifted] = useState<string | null>(null);
  const buttons = useRef(new Map<string, HTMLButtonElement>());
  const current = lifted && cards.includes(lifted) ? lifted : null;

  // A card that leaves the hand drops its lift; a tap outside the hand puts it down.
  useEffect(() => {
    if (!current) return;
    const down = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setLifted(null);
    };
    window.addEventListener('pointerdown', down);
    return () => window.removeEventListener('pointerdown', down);
  }, [current, ref]);

  if (cards.length === 0) return <p className="hand-empty">No cards in hand.</p>;

  // Card width scales with the screen; the step between cards shrinks to fit them all.
  const cardW = Math.max(74, Math.min(124, width * 0.25));
  const n = cards.length;
  const step = n > 1 ? Math.min(cardW + 8, (width - cardW) / (n - 1)) : 0;
  const rowW = cardW + step * (n - 1);
  const offset = Math.max(0, (width - rowW) / 2);

  function key(e: KeyboardEvent, i: number) {
    const next = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : null;
    if (next === null) return;
    e.preventDefault();
    const uid = cards[(next + n) % n]!;
    setLifted(uid);
    buttons.current.get(uid)?.focus();
  }

  return (
    <div className={`hand${canPlay ? ' can-play' : ''}`} ref={ref}>
      <ul className="hand-row" aria-label="Your hand" style={{ height: cardW * (1027 / 729) + 8 }}>
        {cards.map((uid, i) => {
          const up = uid === current;
          return (
            <li
              key={uid}
              className={up ? 'is-lifted' : undefined}
              style={{
                left: offset + i * step,
                width: cardW,
                zIndex: up ? 50 : i,
                // Edge cards grow inwards, so a lifted card never leaves the screen.
                transformOrigin: i === 0 ? '0% 100%' : i === n - 1 ? '100% 100%' : '50% 100%',
              }}
            >
              <button
                ref={(el) => {
                  if (el) buttons.current.set(uid, el);
                  else buttons.current.delete(uid);
                }}
                className="hand-card"
                aria-label={cardAlt(uid)}
                aria-pressed={up}
                tabIndex={up || (!current && i === 0) ? 0 : -1}
                // Keyboard focus lifts; a tap's own focus must not, or the tap would open it.
                onFocus={(e) => {
                  if (e.currentTarget.matches(':focus-visible')) setLifted(uid);
                }}
                onClick={() => (up ? onPick(uid) : setLifted(uid))}
                onKeyDown={(e) => key(e, i)}
              >
                <img src={cardImage(uid)} alt="" draggable={false} />
              </button>
            </li>
          );
        })}
      </ul>
      <div className="hand-bar" aria-live="polite">
        {current ? (
          <>
            <span className="hand-bar-name">{cardName(current)}</span>
            <button className="btn hand-bar-go" onClick={() => onPick(current)}>
              {canPlay ? 'Play…' : 'Look closer'}
            </button>
          </>
        ) : (
          <span className="hint">
            {canPlay ? 'Your turn: tap a card to pick it.' : `${n} cards. Tap one to read it.`}
          </span>
        )}
      </div>
    </div>
  );
}
