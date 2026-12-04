// Seeded RNG (mulberry32). The state is a single uint32 kept in GameState, so every
// dice roll and shuffle is reproducible from the seed and survives serialization.

export interface Rng {
  /** Current uint32 state; store this back into the game state after use. */
  state: number;
}

/** Returns a float in [0, 1) and advances the RNG. */
export function next(rng: Rng): number {
  rng.state = (rng.state + 0x6d2b79f5) >>> 0;
  let t = rng.state;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** Integer in [min, max], inclusive. */
export function int(rng: Rng, min: number, max: number): number {
  return min + Math.floor(next(rng) * (max - min + 1));
}

export function rollD6(rng: Rng): number {
  return int(rng, 1, 6);
}

/** Fisher–Yates shuffle, in place. */
export function shuffle<T>(rng: Rng, items: T[]): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = int(rng, 0, i);
    [items[i], items[j]] = [items[j] as T, items[i] as T];
  }
  return items;
}

/** Turns any string or number seed into a uint32 RNG state. */
export function seedState(seed: string | number): number {
  const s = String(seed);
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
