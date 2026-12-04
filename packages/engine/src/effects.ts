// Lasting effects (Bad Blood, Indebted, Hindsight, Scout, Isolation, King's Eye,
// Shifting Tides) and the hooks that make them pay out or wear off.

import { gainFromBank, loseToBank, transfer } from './gold';
import { discard } from './piles';
import { getKing, getPlayer } from './state';
import type { Ctx, Effect, PlayerId } from './types';

type NewEffect = Effect extends infer E ? (E extends Effect ? Omit<E, 'id'> : never) : never;

export function addEffect(ctx: Ctx, effect: NewEffect): Effect {
  const e = { ...effect, id: ctx.state.nextId++ } as Effect;
  ctx.state.effects.push(e);
  ctx.events.push({ type: 'effectStarted', effect: e });
  return e;
}

/** Removes an effect; a card kept in front of a player for it goes to the discard pile. */
export function endEffect(ctx: Ctx, effect: Effect, reason: string): void {
  const s = ctx.state;
  s.effects = s.effects.filter((e) => e.id !== effect.id);
  if (effect.kind === 'hindsight' || effect.kind === 'scout') {
    const owner = getPlayer(s, effect.owner);
    owner.front = owner.front.filter((c) => c !== effect.card);
    discard(ctx, effect.card);
  }
  ctx.events.push({ type: 'effectEnded', effect, reason });
}

export function findEffect(ctx: Ctx, id: number): Effect | undefined {
  return ctx.state.effects.find((e) => e.id === id);
}

/** Start of each round: Bad Blood pays its owner, Indebted debtors pay their creditor. */
export function onRoundStart(ctx: Ctx): void {
  for (const e of [...ctx.state.effects]) {
    if (e.kind === 'badBlood') gainFromBank(ctx, e.owner, 200);
    if (e.kind === 'indebted') transfer(ctx, e.debtor, e.creditor, 100);
  }
}

/**
 * End of a round: Hindsight and Scout bets that are due and haven't paid out are lost.
 * At the end of the game every outstanding bet is settled, since there is no next round.
 */
export function onRoundEnd(ctx: Ctx, round: number, final: boolean): void {
  for (const e of [...ctx.state.effects]) {
    if (e.kind !== 'hindsight' && e.kind !== 'scout') continue;
    if (e.expiresRound > round && !final) continue;
    if (e.kind === 'scout' && getKing(ctx.state).id === e.target) {
      gainFromBank(ctx, e.owner, 300);
      endEffect(ctx, e, 'Scout: backed the King');
    } else {
      loseToBank(ctx, e.owner, 100);
      endEffect(ctx, e, `${e.kind === 'scout' ? 'Scout' : 'Hindsight'}: bet lost`);
    }
  }
}

/** King's Eye and Shifting Tides last until the turn of the player who played them. */
export function onTurnStart(ctx: Ctx, playerId: PlayerId): void {
  for (const e of [...ctx.state.effects]) {
    if ((e.kind === 'kingsEye' || e.kind === 'shiftingTides') && e.owner === playerId) {
      endEffect(ctx, e, 'expired');
    }
  }
}

/** Isolation lasts until the end of its owner's next turn. */
export function onTurnEnd(ctx: Ctx, playerId: PlayerId): void {
  for (const e of [...ctx.state.effects]) {
    if (e.kind !== 'isolation' || e.owner !== playerId) continue;
    if (e.turnEndsLeft > 0) e.turnEndsLeft--;
    else endEffect(ctx, e, 'expired');
  }
}

/** A noble just became King: their Indebted debts are gone; Scout bets on them pay out. */
export function onCrown(ctx: Ctx, newKing: PlayerId): void {
  for (const e of [...ctx.state.effects]) {
    if (e.kind === 'indebted' && e.creditor === newKing) endEffect(ctx, e, 'creditor became King');
    if (e.kind === 'scout' && e.target === newKing) {
      gainFromBank(ctx, e.owner, 300);
      endEffect(ctx, e, 'Scout: backed the King');
    }
  }
}

/** Hindsight bets on this noble playing Betrayal pay out. */
export function onBetrayalPlayed(ctx: Ctx, playerId: PlayerId): void {
  for (const e of [...ctx.state.effects]) {
    if (e.kind === 'hindsight' && e.target === playerId) {
      gainFromBank(ctx, e.owner, 300);
      endEffect(ctx, e, 'Hindsight: called it');
    }
  }
}

export function isIsolated(ctx: Ctx, playerId: PlayerId, mode: 'hand' | 'gold'): boolean {
  return ctx.state.effects.some(
    (e) => e.kind === 'isolation' && e.owner === playerId && e.mode === mode,
  );
}
