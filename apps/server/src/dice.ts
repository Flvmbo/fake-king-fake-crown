// Players throw their own dice. The engine rolls as it always has (the server's seeded RNG
// decides every number); the room then holds the result back. Everyone sees the game as it
// was just before the first roll, each roller flicks their die, and the number is shown as
// it lands. When the last die has landed, the rest of the action's update goes out.
//
// Dice come in waves: a wave is the longest run of dice with no player twice. A re-roll
// (a tie) needs the earlier dice to have landed first, so it only appears in a later wave,
// and nobody learns of a tie before the dice that caused it are seen.

import { TRAY_H, TRAY_W } from '@fkfc/engine';
import type { DiceView, Flick, GameEvent, GameState, PlayerId } from '@fkfc/engine';

export interface Die {
  id: number;
  playerId: PlayerId;
  reason: string;
  value: number;
  flick: Flick | null;
}

/** An action's update, held back while its dice are thrown. Saved with the room. */
export interface Rolling {
  /** The game just before the first roll: what everyone sees meanwhile. */
  mid: GameState;
  /** The action's events from the first roll on, sent once every die has landed. */
  late: GameEvent[];
  dice: Die[];
  /** Dice before this index can be thrown (the waves so far). */
  shown: number;
  /** When the current wave's unthrown dice are thrown for their players. */
  endsAt: number;
}

export function diceOf(events: GameEvent[], firstId: number): Die[] {
  const out: Die[] = [];
  for (const e of events) {
    if (e.type !== 'diceRolled') continue;
    out.push({
      id: firstId + out.length,
      playerId: e.playerId,
      reason: e.reason,
      value: e.value,
      flick: null,
    });
  }
  return out;
}

/** End (exclusive) of the wave starting at `from`. */
export function waveEnd(dice: Die[], from: number): number {
  const seen = new Set<PlayerId>();
  let i = from;
  while (i < dice.length && !seen.has(dice[i]!.playerId)) seen.add(dice[i++]!.playerId);
  return i;
}

export function view(r: Rolling): DiceView {
  return {
    dice: r.dice.slice(0, r.shown).map((d) => ({
      id: d.id,
      playerId: d.playerId,
      reason: d.reason,
      flick: d.flick,
      value: d.flick ? d.value : null,
    })),
    endsAt: r.endsAt,
  };
}

const MIN_SPEED = 250;
const MAX_SPEED = 1800;

/** A throw from a client, made sane: inside the tray, and neither a dribble nor a cannon. */
export function cleanFlick(f: unknown): Flick | null {
  if (typeof f !== 'object' || f === null) return null;
  const { x, y, vx, vy } = f as Record<string, unknown>;
  const nums = [x, y, vx, vy];
  if (!nums.every((n) => typeof n === 'number' && Number.isFinite(n))) return null;
  const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
  let [dx, dy] = [vx as number, vy as number];
  const speed = Math.hypot(dx, dy);
  if (speed < 1) [dx, dy] = [0, -MIN_SPEED];
  else if (speed < MIN_SPEED || speed > MAX_SPEED) {
    const k = clamp(speed, MIN_SPEED, MAX_SPEED) / speed;
    [dx, dy] = [dx * k, dy * k];
  }
  const r = 24; // half a die
  return {
    x: Math.round(clamp(x as number, r, TRAY_W - r)),
    y: Math.round(clamp(y as number, r, TRAY_H - r)),
    vx: Math.round(dx),
    vy: Math.round(dy),
  };
}

/** A throw for someone who didn't (a bot, or the timer): from the near edge, up and across. */
export function randomFlick(rand: () => number = Math.random): Flick {
  const angle = -Math.PI / 2 + (rand() - 0.5) * 1.4;
  const speed = 700 + rand() * 600;
  return {
    x: Math.round(TRAY_W * (0.3 + rand() * 0.4)),
    y: TRAY_H - 30,
    vx: Math.round(Math.cos(angle) * speed),
    vy: Math.round(Math.sin(angle) * speed),
  };
}
