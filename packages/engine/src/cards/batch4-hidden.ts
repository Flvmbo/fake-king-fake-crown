// M2 batch 4: hidden information and protection.
// Knights (and bluffs) are placed by the reducer's face-down play; see reducer.ts.

import { addEffect, isIsolated } from '../effects';
import { roll } from '../flow';
import { kingsEyePenalty } from '../gold';
import { discard, refillHand } from '../piles';
import { ask } from '../resolve';
import { cardIdOf, getPlayer } from '../state';
import type { Ctx, PlayerId, Resolution } from '../types';
import { registerCard } from './behaviour';
import { checkOption, checkTargets, firstError, target } from './helpers';

function lookAtHand(ctx: Ctx, by: PlayerId, of: PlayerId): void {
  ctx.events.push({
    type: 'cardsRevealed',
    to: by,
    of,
    what: 'hand',
    cards: [...getPlayer(ctx.state, of).hand],
  });
  kingsEyePenalty(ctx, by, of);
}

function checkCanLook(ctx: Ctx, r: Resolution): string | null {
  return isIsolated(ctx, target(r), 'hand') ? 'Isolation: nobody can look at that hand' : null;
}

/** Hand positions the card's player may pick from: anything but a Royal Bomb, which can't be stolen. */
function pickable(ctx: Ctx, of: PlayerId): string[] {
  return getPlayer(ctx.state, of)
    .hand.map((c, i) => ({ c, i }))
    .filter(({ c }) => cardIdOf(c) !== 'royal-bomb')
    .map(({ i }) => String(i));
}

function removeAt(ctx: Ctx, of: PlayerId, index: string): string | null {
  const hand = getPlayer(ctx.state, of).hand;
  const i = Number(index);
  const card = hand[i];
  if (card === undefined) return null;
  hand.splice(i, 1);
  return card;
}

registerCard('sub-rosa', {
  // option 0: look at the target's hand; option 1: look at their face-down card at `slot`.
  validate: (ctx, r) =>
    firstError(
      () => checkOption(r),
      () => checkTargets(ctx, r, ['other']),
      () =>
        r.option === 0
          ? checkCanLook(ctx, r)
          : getPlayer(ctx.state, target(r)).faceDown[r.slot ?? -1]
            ? null
            : 'Choose one of their face-down cards',
    ),
  start(ctx, r) {
    const t = target(r);
    if (r.option === 0) {
      lookAtHand(ctx, r.by, t);
    } else {
      const fd = getPlayer(ctx.state, t).faceDown[r.slot as number];
      if (fd)
        ctx.events.push({
          type: 'cardsRevealed',
          to: r.by,
          of: t,
          what: 'faceDown',
          cards: [fd.card],
        });
      kingsEyePenalty(ctx, r.by, t);
    }
    const options = pickable(ctx, t);
    if (roll(ctx, r.by, 'Sub Rosa') < 4 || options.length === 0) return;
    ask(ctx, r, 'took', {
      kind: 'choose',
      text: 'Sub Rosa: take a card from their hand?',
      choices: { [r.by]: [...options, 'none'] },
      defaults: { [r.by]: 'none' },
    });
  },
  steps: {
    took(ctx, r, answers) {
      const t = target(r);
      const card = answers[r.by] === 'none' ? null : removeAt(ctx, t, answers[r.by] as string);
      if (!card) return;
      // Ruling: nobles can't hold King cards, so a card taken from the King is discarded.
      if (getPlayer(ctx.state, t).role === 'king') {
        discard(ctx, card);
        ctx.events.push({ type: 'cardTaken', from: t, to: null, card });
      } else {
        getPlayer(ctx.state, r.by).hand.push(card);
        ctx.events.push({ type: 'cardTaken', from: t, to: r.by, card });
      }
      refillHand(ctx, t);
    },
  },
});

registerCard('k-sub-rosa', {
  validate: (ctx, r) =>
    firstError(
      () => checkTargets(ctx, r, ['other']),
      () => checkCanLook(ctx, r),
    ),
  start(ctx, r) {
    const t = target(r);
    lookAtHand(ctx, r.by, t);
    const options = pickable(ctx, t);
    if (roll(ctx, r.by, 'Sub Rosa') < 4 || options.length === 0) return;
    ask(ctx, r, 'discarded', {
      kind: 'choose',
      text: 'Sub Rosa: discard a card from their hand?',
      choices: { [r.by]: [...options, 'none'] },
      defaults: { [r.by]: 'none' },
    });
  },
  steps: {
    discarded(ctx, r, answers) {
      const t = target(r);
      const card = answers[r.by] === 'none' ? null : removeAt(ctx, t, answers[r.by] as string);
      if (!card) return;
      discard(ctx, card);
      ctx.events.push({ type: 'cardTaken', from: t, to: null, card });
      refillHand(ctx, t);
    },
  },
});

registerCard('unprotected', {
  start(ctx, r) {
    if (roll(ctx, r.by, 'Unprotected') < 5) return;
    for (const p of ctx.state.players) {
      if (p.id === r.by) continue;
      for (const fd of p.faceDown) {
        discard(ctx, fd.card);
        ctx.events.push({
          type: 'faceDownRemoved',
          owner: p.id,
          card: fd.card,
          reason: 'Unprotected',
        });
      }
      p.faceDown = [];
    }
  },
});

registerCard('isolation', {
  validate: (_ctx, r) => checkOption(r),
  start(ctx, r) {
    addEffect(ctx, {
      kind: 'isolation',
      owner: r.by,
      mode: r.option === 0 ? 'hand' : 'gold',
      turnEndsLeft: 1,
    });
  },
});

registerCard('k-kings-eye', {
  validate: (ctx, r) => checkTargets(ctx, r, ['player']),
  start(ctx, r) {
    addEffect(ctx, { kind: 'kingsEye', owner: r.by, protected: target(r) });
  },
});

registerCard('k-shifting-tides', {
  validate: (ctx, r) => checkTargets(ctx, r, ['noble', 'noble']),
  start(ctx, r) {
    addEffect(ctx, { kind: 'shiftingTides', owner: r.by, a: target(r, 0), b: target(r, 1) });
  },
});
