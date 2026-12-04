// Numeric rules from the game guide, in one place.

/**
 * Bump whenever the shape of GameState changes in a way an older saved game can't be read
 * as. The server drops saved rooms from another version instead of loading them.
 */
export const STATE_VERSION = 3;

export const MIN_PLAYERS = 4;
export const MAX_PLAYERS = 8;
export const ROUNDS = 4;

export const GOLD_MIN = 0;
export const GOLD_MAX = 2000;
export const GOLD_STEP = 100;
export const START_GOLD = { king: 1000, noble: 600 } as const;

/** Most gold one player can receive through deals in a single negotiation phase. */
export const NEGOTIATION_RECEIVE_CAP = 400;

/** Cards dealt at setup, and the hand floor a player is refilled to after losing cards. */
export const HAND_SIZE = 8;

/** Plays (and draws) per turn. The King plays 2 instead of 3 when there are only 3 nobles. */
export function playsPerTurn(role: 'king' | 'noble', nobleCount: number): number {
  if (role === 'noble') return 2;
  return nobleCount <= 3 ? 2 : 3;
}

/** Rounds 1 and 3 go clockwise, rounds 2 and 4 counter-clockwise. */
export function directionOf(round: number): 'clockwise' | 'counterclockwise' {
  return round % 2 === 1 ? 'clockwise' : 'counterclockwise';
}
