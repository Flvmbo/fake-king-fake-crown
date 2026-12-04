import type { GameView } from '@fkfc/engine';
import { clock, useNames, useSecondsLeft } from '../lib/hooks';
import { ROUND_WORDS } from '../lib/text';
import { actions, useGame } from '../store';
import { LeaveGame } from './Leave';

/** The round tracker: round word, its turning direction, and what's happening now. */
export function TopBar({ game }: { game: GameView }) {
  const n = useNames();
  const timers = useGame((s) => s.timers);
  const left = useSecondsLeft(game.phase === 'negotiation' ? timers.negotiationEndsAt : null);
  const turnLeft = useSecondsLeft(game.phase === 'playing' ? timers.turnEndsAt : null);
  const mine = game.activePlayer === game.me;
  const sound = useGame((s) => s.sound);

  let status: string;
  let detail: string | null = null;
  if (game.phase === 'ended') status = `${n(game.winner)} wears the crown`;
  else if (game.phase === 'negotiation') {
    status = 'Negotiation';
    detail = left !== null ? clock(left) : null;
  } else if (mine) {
    status =
      game.players.find((p) => p.id === game.me)?.role === 'king'
        ? 'Your move, Your Majesty'
        : 'Your turn';
    detail = turnLeft !== null ? clock(turnLeft) : `${game.playsRemaining} to play`;
  } else {
    status = `${n(game.activePlayer)}’s turn`;
    detail = turnLeft !== null ? clock(turnLeft) : null;
  }

  return (
    <header className="topbar">
      <div className="round" aria-label={`Round ${game.round} of 4, ${game.direction}`}>
        <span className="round-small">Round</span>
        <span className="round-word">{ROUND_WORDS[game.round]}</span>
      </div>
      <Direction clockwise={game.direction === 'clockwise'} />
      <p
        className={`topbar-status${mine && game.phase === 'playing' ? ' is-you' : ''}`}
        aria-live="polite"
      >
        {status}
        {detail && <span className="topbar-detail">{detail}</span>}
      </p>
      <div className="topbar-tools">
        <button
          className="topbar-tool"
          onClick={actions.toggleSound}
          aria-pressed={sound}
          aria-label="Sound"
          title={sound ? 'Sound on' : 'Sound off'}
        >
          <Speaker on={sound} />
        </button>
        <button
          className="topbar-tool"
          onClick={() => actions.showRules(true)}
          aria-label="How to play"
          title="How to play"
        >
          ?
        </button>
        {game.phase !== 'ended' && <LeaveGame />}
      </div>
    </header>
  );
}

function Direction({ clockwise }: { clockwise: boolean }) {
  return (
    <svg
      className="direction"
      viewBox="0 0 24 24"
      aria-hidden="true"
      style={clockwise ? undefined : { transform: 'scaleX(-1)' }}
    >
      {/* An open ring with a solid head, like the arrows on the printed round tracker. */}
      <path
        d="M17.7 16.8A7.5 7.5 0 1 1 18.1 7.7"
        fill="none"
        stroke="currentColor"
        strokeWidth="3"
      />
      <path
        d="M21.1 5.6L20.6 11.1L15.2 9.8Z"
        fill="currentColor"
        stroke="currentColor"
        strokeWidth="1"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function Speaker({ on }: { on: boolean }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" width="22" height="22">
      <path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor" />
      {on ? (
        <path
          d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
      ) : (
        <path
          d="M16 9l5 6M21 9l-5 6"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
      )}
    </svg>
  );
}
