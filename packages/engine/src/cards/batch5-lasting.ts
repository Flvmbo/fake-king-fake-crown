// M2 batch 5: lasting effects and bets, Royal Bomb, Helping Hand.
// Payouts and expiry are handled by the hooks in effects.ts.

import { addEffect } from '../effects';
import { roll } from '../flow';
import { loseToBank } from '../gold';
import { drawCards, takeFromDiscard } from '../piles';
import { getPlayer } from '../state';
import type { Ctx, Resolution } from '../types';
import { registerCard } from './behaviour';
import { checkTargets, nobleIds, target } from './helpers';

/** Hindsight and Scout stay face up in front of their player until the bet resolves. */
function keepInFront(ctx: Ctx, r: Resolution): void {
  takeFromDiscard(ctx, r.card);
  getPlayer(ctx.state, r.by).front.push(r.card);
}

registerCard('bad-blood', {
  validate: (ctx, r) => checkTargets(ctx, r, ['otherNoble', 'otherNoble']),
  start(ctx, r) {
    addEffect(ctx, { kind: 'badBlood', owner: r.by, a: target(r, 0), b: target(r, 1) });
  },
});

registerCard('indebted', {
  validate: (ctx, r) => checkTargets(ctx, r, ['otherNoble']),
  start(ctx, r) {
    if (roll(ctx, r.by, 'Indebted') >= 3) {
      addEffect(ctx, { kind: 'indebted', creditor: r.by, debtor: target(r) });
    }
  },
});

registerCard('hindsight', {
  validate: (ctx, r) => checkTargets(ctx, r, ['otherNoble']),
  start(ctx, r) {
    keepInFront(ctx, r);
    addEffect(ctx, {
      kind: 'hindsight',
      owner: r.by,
      target: target(r),
      card: r.card,
      expiresRound: ctx.state.round + 1,
    });
  },
});

registerCard('scout', {
  validate: (ctx, r) => checkTargets(ctx, r, ['noble']),
  start(ctx, r) {
    keepInFront(ctx, r);
    addEffect(ctx, {
      kind: 'scout',
      owner: r.by,
      target: target(r),
      card: r.card,
      expiresRound: ctx.state.round + 1,
    });
  },
});

registerCard('royal-bomb', {
  start(ctx) {
    for (const id of nobleIds(ctx)) loseToBank(ctx, id, 800);
  },
});

// Open question 1: the card's example implies two extra plays, not one.
// Ruling: one Helping Hand per turn, so a near-empty deck can't feed them back forever.
const helpingHand = {
  validate: (ctx: Ctx) =>
    ctx.state.helpingHandUsed ? 'Only one Helping Hand can be played per turn' : null,
  start(ctx: Ctx, r: Resolution): void {
    ctx.state.helpingHandUsed = true;
    drawCards(ctx, r.by, 2);
    ctx.state.playsRemaining += 2;
  },
};

registerCard('helping-hand', helpingHand);
registerCard('k-helping-hand', helpingHand);
