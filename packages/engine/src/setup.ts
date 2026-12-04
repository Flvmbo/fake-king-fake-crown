import { deckList } from './cards/catalogue';
import type { Deck } from './cards/catalogue';
import './cards';
import { drawCards, mark, startRound } from './flow';
import { int, seedState, shuffle } from './rng';
import type { Rng } from './rng';
import { HAND_SIZE, MAX_PLAYERS, MIN_PLAYERS, START_GOLD, directionOf } from './rules';
import type { CardUid, Ctx, GameEvent, GameState, PlayerId } from './types';

export interface SetupOptions {
  /** Players in seating order, clockwise. */
  players: { id: PlayerId; name: string }[];
  seed: string | number;
  /** Who is dealt the King character card. Random (seeded) if omitted. */
  kingId?: PlayerId;
}

/** Physical cards of one deck with unique uids: `actors#1`, `actors#2`, ... */
function buildDeck(deck: Deck): CardUid[] {
  const seen = new Map<string, number>();
  return deckList(deck).map((id) => {
    const n = (seen.get(id) ?? 0) + 1;
    seen.set(id, n);
    return `${id}#${n}`;
  });
}

/** Seats the players, deals character cards, gold and hands, and starts round 1. */
export function createGame(opts: SetupOptions): { state: GameState; events: GameEvent[] } {
  const { players } = opts;
  if (players.length < MIN_PLAYERS || players.length > MAX_PLAYERS) {
    throw new Error(`A game needs ${MIN_PLAYERS}–${MAX_PLAYERS} players`);
  }
  if (new Set(players.map((p) => p.id)).size !== players.length) {
    throw new Error('Player ids must be unique');
  }
  if (opts.kingId !== undefined && !players.some((p) => p.id === opts.kingId)) {
    throw new Error(`Unknown kingId ${opts.kingId}`);
  }

  const rng: Rng = { state: seedState(opts.seed) };
  const kingId = opts.kingId ?? (players[int(rng, 0, players.length - 1)]?.id as PlayerId);

  const state: GameState = {
    players: players.map((p, seat) => {
      const role = p.id === kingId ? 'king' : 'noble';
      return {
        id: p.id,
        name: p.name,
        seat,
        role,
        gold: START_GOLD[role],
        hand: [],
        faceDown: [],
        front: [],
      };
    }),
    decks: {
      noble: { draw: shuffle(rng, buildDeck('noble')), discard: [] },
      king: { draw: shuffle(rng, buildDeck('king')), discard: [] },
    },
    round: 1,
    direction: directionOf(1),
    phase: 'playing',
    turnIndex: 0,
    roundStartSeat: 0,
    activePlayer: null,
    playsRemaining: 0,
    drawsOwed: 0,
    helpingHandUsed: false,
    negotiation: null,
    timeline: [],
    pending: null,
    effects: [],
    nextId: 1,
    rng: rng.state,
    winner: null,
  };

  const ctx: Ctx = { state, events: [{ type: 'gameStarted', kingId }] };
  for (const p of state.players) drawCards(ctx, p.id, HAND_SIZE);
  mark(ctx, 'start', null);
  startRound(ctx, 1);
  return { state, events: ctx.events };
}
