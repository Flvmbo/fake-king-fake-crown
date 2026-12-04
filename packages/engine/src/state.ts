import type { Rng } from './rng';
import type { Ctx, GameState, Player, PlayerId } from './types';

export function findPlayer(state: GameState, id: PlayerId): Player | undefined {
  return state.players.find((p) => p.id === id);
}

export function getPlayer(state: GameState, id: PlayerId): Player {
  const p = findPlayer(state, id);
  if (!p) throw new Error(`Unknown player ${id}`);
  return p;
}

export function getKing(state: GameState): Player {
  const k = state.players.find((p) => p.role === 'king');
  if (!k) throw new Error('No King in game state');
  return k;
}

export function nobles(state: GameState): Player[] {
  return state.players.filter((p) => p.role === 'noble');
}

export function playerAtSeat(state: GameState, seat: number): Player {
  const n = state.players.length;
  const p = state.players[((seat % n) + n) % n];
  if (!p) throw new Error(`No player at seat ${seat}`);
  return p;
}

/** Runs `fn` with an RNG backed by the game state, writing the advanced RNG state back. */
export function withRng<T>(ctx: Ctx, fn: (rng: Rng) => T): T {
  const rng: Rng = { state: ctx.state.rng };
  try {
    return fn(rng);
  } finally {
    ctx.state.rng = rng.state;
  }
}

/** The card id part of a card uid: `actors#2` -> `actors`. */
export function cardIdOf(uid: string): string {
  const i = uid.lastIndexOf('#');
  return i === -1 ? uid : uid.slice(0, i);
}
