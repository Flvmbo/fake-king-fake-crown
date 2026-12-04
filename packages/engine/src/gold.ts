// Every gold change goes through here. These functions do NOT check for a change of King:
// callers run `checkKingChange` once the whole effect has resolved, so that an effect which
// lifts two nobles above the King at once is treated as simultaneous (see flow.ts).

import { GOLD_MAX, GOLD_MIN, GOLD_STEP } from './rules';
import { getPlayer } from './state';
import type { Ctx, PlayerId } from './types';

function assertStep(amount: number): void {
  if (!Number.isInteger(amount) || amount % GOLD_STEP !== 0) {
    throw new Error(`Gold amounts move in steps of ${GOLD_STEP}, got ${amount}`);
  }
}

function setGold(ctx: Ctx, playerId: PlayerId, value: number): number {
  const p = getPlayer(ctx.state, playerId);
  const from = p.gold;
  const to = Math.min(GOLD_MAX, Math.max(GOLD_MIN, value));
  if (to !== from) {
    p.gold = to;
    ctx.events.push({ type: 'goldChanged', playerId, from, to });
  }
  return to - from;
}

/** Gain from the bank. Returns the amount actually gained (capped at the 2000 maximum). */
export function gainFromBank(ctx: Ctx, playerId: PlayerId, amount: number): number {
  assertStep(amount);
  return setGold(ctx, playerId, getPlayer(ctx.state, playerId).gold + amount);
}

/** Lose to the bank. Returns the amount actually lost (a player can't drop below 0). */
export function loseToBank(ctx: Ctx, playerId: PlayerId, amount: number): number {
  assertStep(amount);
  return -setGold(ctx, playerId, getPlayer(ctx.state, playerId).gold - amount);
}

/**
 * Moves gold between players. The payer gives what they can afford (up to `amount`);
 * whatever would take the receiver past the maximum goes to the bank.
 * Returns the amount the payer actually lost.
 */
export function transfer(ctx: Ctx, from: PlayerId, to: PlayerId, amount: number): number {
  const paid = loseToBank(ctx, from, amount);
  if (paid > 0) gainFromBank(ctx, to, paid);
  return paid;
}

/**
 * A card makes `taker` take gold from `victim`. Unlike a plain transfer, this respects:
 * - Isolation (gold): nobody can take from the victim, except with Betrayal;
 * - Shifting Tides: its two nobles can only take from each other, except with Betrayal;
 * - King's Eye: a noble who takes from the protected player pays the bank 100.
 * Returns the amount taken (0 if blocked).
 */
export function take(
  ctx: Ctx,
  taker: PlayerId,
  victim: PlayerId,
  amount: number,
  opts: { betrayal?: boolean } = {},
): number {
  const effects = ctx.state.effects;
  if (!opts.betrayal) {
    if (effects.some((e) => e.kind === 'isolation' && e.mode === 'gold' && e.owner === victim)) {
      ctx.events.push({
        type: 'blocked',
        playerId: victim,
        reason: 'Isolation: gold cannot be taken',
      });
      return 0;
    }
    for (const e of effects) {
      if (e.kind !== 'shiftingTides') continue;
      const partner = taker === e.a ? e.b : taker === e.b ? e.a : null;
      if (partner !== null && partner !== victim) {
        ctx.events.push({
          type: 'blocked',
          playerId: taker,
          reason: 'Shifting Tides: can only take gold from their partner',
        });
        return 0;
      }
    }
  }
  const taken = transfer(ctx, victim, taker, amount);
  if (taken > 0) kingsEyePenalty(ctx, taker, victim);
  return taken;
}

/** King's Eye: a noble who looks at the protected player's cards or takes their gold pays 100. */
export function kingsEyePenalty(ctx: Ctx, noble: PlayerId, victim: PlayerId): void {
  if (getPlayer(ctx.state, noble).role !== 'noble') return;
  if (ctx.state.effects.some((e) => e.kind === 'kingsEye' && e.protected === victim)) {
    loseToBank(ctx, noble, GOLD_STEP);
  }
}

/** Two players swap gold totals (Betray the King, People's Champion). */
export function swapGold(ctx: Ctx, a: PlayerId, b: PlayerId): void {
  const ga = getPlayer(ctx.state, a).gold;
  const gb = getPlayer(ctx.state, b).gold;
  setGold(ctx, a, gb);
  setGold(ctx, b, ga);
}
