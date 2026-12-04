import type { GameView } from '@fkfc/engine';
import { useState } from 'react';
import { useNames } from '../lib/hooks';
import { describe } from '../lib/text';
import { quip } from '../lib/voice';
import { actions, useGame } from '../store';
import { DiceTray } from '../components/DiceTray';
import { Know } from '../components/Know';
import { Sheet } from '../components/Sheet';
import { Chat } from '../components/Social';
import { GoldTrack } from '../components/GoldTrack';
import { Hand } from '../components/Hand';
import { GameOver, Reveals, Rolls } from '../components/Overlays';
import { PlaySheet } from '../components/PlaySheet';
import { PromptPanel } from '../components/PromptPanel';
import { Negotiation } from '../components/Deals';
import { Effects, EventLog } from '../components/SidePanel';
import { TableOval } from '../components/TableOval';
import { TopBar } from '../components/TopBar';

export function Table({ game }: { game: GameView }) {
  const [card, setCard] = useState<string | null>(null);
  const me = game.players.find((p) => p.id === game.me);
  const canPlay = game.phase === 'playing' && game.activePlayer === game.me && !game.pending;
  // A card that left your hand (played, taken) closes its sheet.
  const open = card && game.myHand.includes(card) ? card : null;
  const host = useGame((s) => s.room?.hostId === s.session?.playerId);
  const room = useGame((s) => s.room);
  const [seat, setSeat] = useState<string | null>(null);
  // The host can deal with a seat whose player dropped out.
  const awayIds = new Set(
    room?.seats.filter((s) => !s.connected && !s.bot && !s.open).map((s) => s.playerId),
  );
  const onSeat =
    host && awayIds.size > 0 ? (id: string) => awayIds.has(id) && setSeat(id) : undefined;

  return (
    <div className="game">
      <a className="skip-link" href="#hand">
        Skip to your hand
      </a>
      <TopBar game={game} />
      <Announcer game={game} />
      <main className="game-main">
        {!game.me && (
          <p className="watching" role="status">
            You’re watching. Hands and face-down cards stay hidden.
          </p>
        )}
        <TableOval game={game} {...(onSeat && { onSeat })} />
        <PromptPanel game={game} />
        <Negotiation game={game} />
        {me && (
          <section className="mine" id="hand" tabIndex={-1} aria-label="Your gold and hand">
            <GoldTrack gold={me.gold} king={me.role === 'king'} />
            <Hand cards={game.myHand} canPlay={canPlay} onPick={setCard} />
          </section>
        )}
      </main>
      <aside className="game-side">
        <Effects game={game} />
        <Know game={game} />
        <EventLog game={game} />
        <Chat />
      </aside>
      {seat && <SeatSheet id={seat} onClose={() => setSeat(null)} />}
      {open && <PlaySheet game={game} card={open} onClose={() => setCard(null)} />}
      <Reveals />
      <Rolls />
      <DiceTray />
      <GameOver game={game} />
    </div>
  );
}

const ANNOUNCE = new Set([
  'turnStarted',
  'cardPlayed',
  'kingChanged',
  'tradeOffered',
  'tradeCompleted',
  'phaseChanged',
  'gameEnded',
]);

/** Reads out the moments that matter to screen-reader users; the full log stays quiet. */
function Announcer({ game }: { game: GameView }) {
  const n = useNames();
  const last = useGame((s) => [...s.log].reverse().find((l) => ANNOUNCE.has(l.event.type)));
  const text = last
    ? [describe(last.event, n, game.me), quip(last.event, last.id)].filter(Boolean).join(' ')
    : '';
  return (
    <p className="sr-only" aria-live="polite">
      {text}
    </p>
  );
}

/** Host only: what to do about a player who dropped out. */
function SeatSheet({ id, onClose }: { id: string; onClose: () => void }) {
  const n = useNames();
  const [error, setError] = useState<string | null>(null);
  async function run(p: Promise<string | null>) {
    const err = await p;
    setError(err);
    if (!err) onClose();
  }
  return (
    <Sheet title={`${n(id)} dropped out`} onClose={onClose}>
      <div className="offer">
        <p>
          Keep the game moving while they’re away. If they come back on the same device, they take
          their seat back.
        </p>
        <button className="btn" onClick={() => run(actions.botSeat(id))}>
          Let a bot play for {n(id)}
        </button>
        <button className="btn-outline" onClick={() => run(actions.kick(id))}>
          Give the seat to someone new
        </button>
        <p className="hint">Someone new joins with the room code and takes over the seat.</p>
        {error && <p className="error">{error}</p>}
      </div>
    </Sheet>
  );
}
