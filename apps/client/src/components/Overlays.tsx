import type { GameView } from '@fkfc/engine';
import { useEffect, useState } from 'react';
import { useNames } from '../lib/hooks';
import { cardImage, cardName } from '../lib/text';
import { actions, useGame } from '../store';
import type { Roll } from '../store';
import { Recap } from './Recap';
import { Sheet } from './Sheet';

const PIPS: Record<number, [number, number][]> = {
  1: [[50, 50]],
  2: [
    [28, 28],
    [72, 72],
  ],
  3: [
    [28, 28],
    [50, 50],
    [72, 72],
  ],
  4: [
    [28, 28],
    [72, 28],
    [28, 72],
    [72, 72],
  ],
  5: [
    [28, 28],
    [72, 28],
    [50, 50],
    [28, 72],
    [72, 72],
  ],
  6: [
    [28, 26],
    [72, 26],
    [28, 50],
    [72, 50],
    [28, 74],
    [72, 74],
  ],
};

function Die({ value }: { value: number }) {
  return (
    <svg className="die" viewBox="0 0 100 100" aria-hidden="true">
      <rect x="4" y="4" width="92" height="92" rx="18" fill="#fff" stroke="#000" strokeWidth="8" />
      {PIPS[value]?.map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r="9" fill="#000" />
      ))}
    </svg>
  );
}

function RollToast({ roll }: { roll: Roll }) {
  const n = useNames();
  const me = useGame((s) => s.session?.playerId);
  useEffect(() => {
    const t = setTimeout(() => actions.dismissRoll(roll.id), 3500);
    return () => clearTimeout(t);
  }, [roll.id]);
  return (
    <li className="roll">
      <Die value={roll.value} />
      <span>
        <strong>{roll.playerId === me ? 'You' : n(roll.playerId)}</strong> rolled {roll.value}
      </span>
    </li>
  );
}

/** Dice rolls pop up briefly in the corner as they happen. */
export function Rolls() {
  const rolls = useGame((s) => s.rolls);
  return (
    <ul className="rolls" aria-live="polite">
      {rolls.map((r) => (
        <RollToast key={r.id} roll={r} />
      ))}
    </ul>
  );
}

/** What Sub Rosa showed you, privately. */
export function Reveals() {
  const n = useNames();
  const reveal = useGame((s) => s.reveals[0]);
  if (!reveal) return null;
  return (
    <Sheet
      title={reveal.faceDown ? `${n(reveal.of)}’s face-down card` : `${n(reveal.of)}’s hand`}
      onClose={() => actions.dismissReveal(reveal.id)}
    >
      <p className="hint">Only you can see this.</p>
      <ul className="reveal">
        {reveal.cards.map((c) => (
          <li key={c}>
            <img src={cardImage(c)} alt={cardName(c)} />
          </li>
        ))}
      </ul>
      <button className="btn" onClick={() => actions.dismissReveal(reveal.id)}>
        Done
      </button>
    </Sheet>
  );
}

export function GameOver({ game }: { game: GameView }) {
  const n = useNames();
  const host = useGame((s) => s.room?.hostId === s.session?.playerId);
  const watching = useGame((s) => s.watching !== null);
  const [error, setError] = useState<string | null>(null);
  if (game.phase !== 'ended') return null;
  const ranked = [...game.players].sort((a, b) => b.gold - a.gold);
  return (
    <Sheet title="The game is over">
      <div className="gameover">
        <p className="gameover-crown">
          {game.winner === game.me
            ? 'Long live you, Your Majesty.'
            : `Long live King ${n(game.winner)}.`}
        </p>
        <ol>
          {ranked.map((p) => (
            <li key={p.id} className={p.id === game.winner ? 'is-winner' : ''}>
              <span>{p.id === game.me ? 'You' : p.name}</span>
              <span>{p.gold}</span>
            </li>
          ))}
        </ol>
        <Recap game={game} />
        {host ? (
          <button className="btn" onClick={async () => setError(await actions.rematch())}>
            Play again with this table
          </button>
        ) : (
          !watching && <p className="hint">The host can start another game with this table.</p>
        )}
        {error && <p className="error">{error}</p>}
        <button className={host ? 'btn-outline' : 'btn'} onClick={() => actions.leave()}>
          {watching ? 'Stop watching' : 'Leave the room'}
        </button>
      </div>
    </Sheet>
  );
}

export function Notice() {
  const notice = useGame((s) => s.notice);
  const connection = useGame((s) => s.connection);
  const inRoom = useGame((s) => s.session !== null);
  return (
    <>
      {inRoom && connection === 'offline' && (
        <p className="banner" role="status">
          Connection lost. Reconnecting…
        </p>
      )}
      {notice && (
        <div className="notice" role="alert">
          <p>{notice}</p>
          <button className="btn-icon" onClick={actions.dismissNotice} aria-label="Dismiss">
            ×
          </button>
        </div>
      )}
    </>
  );
}
