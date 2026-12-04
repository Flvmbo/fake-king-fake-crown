import type { GameView, PlayerView } from '@fkfc/engine';
import { useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { cardImage, cardName } from '../lib/text';
import { actions, useGame } from '../store';
import { Eye } from './GoldTrack';

/**
 * Seats around an oval in turn order, the King's seat at the top. The King's seat never
 * moves (a new King takes it over), so the layout stays put for the whole game.
 */
export function TableOval({ game, onSeat }: { game: GameView; onSeat?: (id: string) => void }) {
  const room = useGame((s) => s.room);
  const floats = useGame((s) => s.floats);
  const n = game.players.length;
  const kingSeat = game.players.find((p) => p.role === 'king')?.seat ?? 0;
  const away = new Set(room?.seats.filter((s) => !s.connected && !s.bot).map((s) => s.playerId));
  const bots = new Set(room?.seats.filter((s) => s.bot).map((s) => s.playerId));

  return (
    <div className="table" role="list" aria-label="Players around the table">
      <div className="table-felt" aria-hidden="true" />
      <LastPlayed />
      {game.players.map((p) => {
        const angle = (-90 + ((p.seat - kingSeat + n) % n) * (360 / n)) * (Math.PI / 180);
        // Radii come from CSS (--rx, --ry) so narrow screens can pull seats inward.
        const style = {
          left: `calc(50% + var(--rx) * ${Math.cos(angle).toFixed(4)})`,
          top: `calc(50% + var(--ry) * ${Math.sin(angle).toFixed(4)})`,
        };
        return (
          <Seat
            key={p.id}
            player={p}
            game={game}
            away={away.has(p.id)}
            bot={bots.has(p.id)}
            style={style}
            reactions={floats
              .filter((f) => f.from === p.id)
              .map((f) => ({ id: f.id, r: f.reaction! }))}
            {...(onSeat && { onClick: () => onSeat(p.id) })}
          />
        );
      })}
    </div>
  );
}

function badges(game: GameView, id: string): string[] {
  const out: string[] = [];
  for (const e of game.effects) {
    if (e.kind === 'isolation' && e.owner === id)
      out.push(e.mode === 'hand' ? 'Hand hidden' : 'Gold safe');
    if (e.kind === 'kingsEye' && e.protected === id) out.push('Watched over');
    if (e.kind === 'shiftingTides' && (e.a === id || e.b === id)) out.push('Tides');
    if (e.kind === 'indebted' && e.debtor === id) out.push('In debt');
  }
  return out;
}

/** A number that counts to its new value instead of jumping (unless motion is reduced). */
function useTween(value: number, ms = 600): number {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    const start = from.current;
    if (start === value || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      from.current = value;
      setShown(value);
      return;
    }
    const t0 = performance.now();
    let raf = 0;
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / ms);
      const v = Math.round((start + (value - start) * (1 - (1 - k) ** 3)) / 10) * 10;
      setShown(k === 1 ? value : v);
      from.current = k === 1 ? value : v;
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, ms]);
  return shown;
}

/** The last card played face up, in the middle of the table. */
function LastPlayed() {
  const last = useGame((s) => [...s.log].reverse().find((l) => l.event.type === 'cardPlayed'));
  if (!last || last.event.type !== 'cardPlayed') return null;
  const card = last.event.card;
  return (
    <button
      key={last.id}
      className="table-last"
      onClick={() => actions.peek(card)}
      aria-label={`Last card played: ${cardName(card)}. Show it`}
    >
      <img src={cardImage(card)} alt="" />
    </button>
  );
}

function Seat(props: {
  player: PlayerView;
  game: GameView;
  away: boolean;
  bot: boolean;
  style: CSSProperties;
  reactions: { id: number; r: string }[];
  onClick?: () => void;
}) {
  const { player: p, game, away, bot, style, reactions, onClick } = props;
  const gold = useTween(p.gold);
  const [flash, setFlash] = useState<'up' | 'down' | null>(null);
  const prev = useRef(p.gold);
  useEffect(() => {
    if (p.gold === prev.current) return;
    setFlash(p.gold > prev.current ? 'up' : 'down');
    prev.current = p.gold;
    const t = setTimeout(() => setFlash(null), 900);
    return () => clearTimeout(t);
  }, [p.gold]);
  const active = game.activePlayer === p.id && game.phase === 'playing';
  const you = game.me === p.id;
  const cls = [
    'seat',
    p.role === 'king' && 'is-king',
    active && 'is-active',
    you && 'is-you',
    away && 'is-away',
    flash && `gold-${flash}`,
  ]
    .filter(Boolean)
    .join(' ');
  const label = `${p.name}${you ? ' (you)' : ''}, ${p.role === 'king' ? 'the King' : 'noble'}, ${p.gold} gold, ${p.handCount} cards${p.faceDown.length ? `, ${p.faceDown.length} face down` : ''}${active ? ', taking their turn' : ''}${away ? ', disconnected' : ''}${bot ? ', played by a bot' : ''}`;

  return (
    <div className="seat-wrap" style={style} role="listitem">
      <button className={cls} onClick={onClick} aria-label={label} disabled={!onClick}>
        {p.role === 'king' && <Crown />}
        {active && (
          <span className="seat-eyes" aria-hidden="true">
            <Eye />
            <Eye />
          </span>
        )}
        <span className="seat-name">
          {you ? 'You' : p.name}
          {bot && <small className="seat-bot"> bot</small>}
        </span>
        <span className="seat-gold">{gold}</span>
        <span className="seat-meta">
          <span className="seat-hand" title={`${p.handCount} cards in hand`}>
            {p.handCount}
          </span>
          {/* Up to three face-down cards are drawn; more become a count. */}
          {p.faceDown.slice(0, p.faceDown.length > 3 ? 1 : 3).map((f, i) => (
            <span
              key={i}
              className={`seat-facedown${f.card ? ' known' : ''}`}
              title={f.card ? `Your ${cardName(f.card)}, face down` : 'Face-down card'}
            />
          ))}
          {p.faceDown.length > 3 && (
            <span className="seat-facedown-count">×{p.faceDown.length}</span>
          )}
        </span>
        {(p.front.length > 0 || badges(game, p.id).length > 0) && (
          <span className="seat-badges">
            {p.front.map((c) => (
              <span key={c} className="badge">
                {cardName(c)}
              </span>
            ))}
            {badges(game, p.id).map((b) => (
              <span key={b} className="badge">
                {b}
              </span>
            ))}
          </span>
        )}
      </button>
      {reactions.map((x) => (
        <span key={x.id} className="seat-reaction" aria-hidden="true">
          {x.r}
        </span>
      ))}
    </div>
  );
}

/** The crown from the King card back. */
function Crown() {
  return (
    <svg className="crown" viewBox="0 0 40 22" aria-hidden="true">
      <path d="M2 21 L5 2 L11 13 L15 1 L20 13 L25 1 L29 13 L35 2 L38 21 Z" fill="currentColor" />
    </svg>
  );
}
