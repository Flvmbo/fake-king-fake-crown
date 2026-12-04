import { apply, createGame, getPlayer } from '../src';
import type { Ctx, GameState } from '../src';

export function names(n: number): { id: string; name: string }[] {
  return Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `Player ${i}` }));
}

export function newGame(n = 5, seed: string | number = 'test', kingId = 'p0'): GameState {
  return createGame({ players: names(n), seed, kingId }).state;
}

export function ctxOf(state: GameState): Ctx {
  return { state: structuredClone(state), events: [] };
}

export function ok(state: GameState, action: Parameters<typeof apply>[1]): GameState {
  const r = apply(state, action);
  if (!r.ok) throw new Error(r.error);
  return r.state;
}

/**
 * The active player places a card face down: always a legal play, whatever the card.
 * (The King places it in front of the first noble.)
 */
export function playFirst(state: GameState): GameState {
  const id = state.activePlayer;
  if (!id) throw new Error('No active player');
  const me = getPlayer(state, id);
  const card = me.hand.find((c) => !c.startsWith('royal-bomb'));
  if (!card) throw new Error('No playable card');
  const noble = state.players.find((p) => p.role === 'noble')?.id as string;
  return ok(state, { type: 'playCard', playerId: id, card, faceDown: true, targets: [noble] });
}

/** Plays out the active player's whole turn. */
export function playTurn(state: GameState): GameState {
  const id = state.activePlayer;
  let s = state;
  while (s.activePlayer === id && s.phase === 'playing') s = playFirst(s);
  return s;
}

/** Plays out the rest of the current round's playing phase, returning who played, in order. */
export function playRound(state: GameState): { state: GameState; order: string[] } {
  let s = state;
  const order: string[] = [];
  while (s.phase === 'playing') {
    order.push(s.activePlayer as string);
    s = playTurn(s);
  }
  return { state: s, order };
}

export function allCards(state: GameState): string[] {
  return [
    ...state.players.flatMap((p) => [...p.hand, ...p.front, ...p.faceDown.map((f) => f.card)]),
    ...Object.values(state.decks).flatMap((d) => [...d.draw, ...d.discard]),
  ];
}

/** Every place a card can be, as mutable arrays. */
function locations(s: GameState): string[][] {
  return [
    ...s.players.map((p) => p.hand),
    ...Object.values(s.decks).flatMap((d) => [d.draw, d.discard]),
  ];
}

export interface Rig {
  /** Card ids to put in a player's hand (swapped in for cards already there). */
  hands?: Record<string, string[]>;
  gold?: Record<string, number>;
  dice?: number[];
  round?: number;
}

/** Returns a copy of the state set up for a test, without breaking card conservation. */
export function rig(state: GameState, opts: Rig): GameState {
  const s = structuredClone(state);
  for (const [pid, ids] of Object.entries(opts.hands ?? {})) {
    const hand = getPlayer(s, pid).hand;
    ids.forEach((id, slot) => {
      if (hand[slot]?.startsWith(`${id}#`)) return;
      for (const loc of locations(s)) {
        const i = loc.findIndex(
          (c, j) => c.startsWith(`${id}#`) && !(loc === hand && j < ids.length),
        );
        if (i === -1) continue;
        [loc[i], hand[slot]] = [hand[slot] as string, loc[i] as string];
        return;
      }
      throw new Error(`No spare ${id} to rig`);
    });
  }
  for (const [pid, g] of Object.entries(opts.gold ?? {})) getPlayer(s, pid).gold = g;
  if (opts.dice) s.forcedDice = [...opts.dice];
  if (opts.round) s.round = opts.round;
  return s;
}

/** Plays out turns until it is `playerId`'s turn. */
export function turnOf(state: GameState, playerId: string): GameState {
  let s = state;
  for (let i = 0; s.activePlayer !== playerId; i++) {
    if (i > 20) throw new Error(`Never reached ${playerId}'s turn`);
    s = playTurn(s);
  }
  return s;
}

/** `playerId` plays their copy of `cardId` with the given choices. */
export function play(
  state: GameState,
  playerId: string,
  cardId: string,
  params: Omit<
    Extract<Parameters<typeof apply>[1], { type: 'playCard' }>,
    'type' | 'playerId' | 'card'
  > = {},
) {
  const card = getPlayer(state, playerId).hand.find((c) => c.startsWith(`${cardId}#`));
  if (!card) throw new Error(`${playerId} does not hold ${cardId}`);
  return apply(state, { type: 'playCard', playerId, card, ...params });
}

export function played(...args: Parameters<typeof play>): GameState {
  const r = play(...args);
  if (!r.ok) throw new Error(r.error);
  return r.state;
}

export function answer(state: GameState, playerId: string, value: string): GameState {
  return ok(state, { type: 'answerPrompt', playerId, answer: value });
}

export function gold(state: GameState): Record<string, number> {
  return Object.fromEntries(state.players.map((p) => [p.id, p.gold]));
}

/** A 5-player game (King p0, 1000 gold; nobles p1–p4, 600 each), at p1's turn in round 1. */
export function atNobleTurn(opts: Rig = {}, n = 5): GameState {
  return rig(turnOf(newGame(n, 'cards', 'p0'), 'p1'), opts);
}

/** Same game, at the King's turn. */
export function atKingTurn(opts: Rig = {}, n = 5): GameState {
  return rig(newGame(n, 'cards', 'p0'), opts);
}
