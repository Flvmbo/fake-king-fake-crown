// M2 batch 3: votes and support windows.

import { onBetrayalPlayed } from '../effects';
import { crown, roll, rollOff } from '../flow';
import { gainFromBank, loseToBank, swapGold, take } from '../gold';
import { discard, isRealKnight, refillHand } from '../piles';
import { ask } from '../resolve';
import { cardIdOf, getKing, getPlayer } from '../state';
import type { Ctx, PlayerId } from '../types';
import { registerCard } from './behaviour';
import type { Answers } from './behaviour';
import { checkTargets, firstError, nobleIds, playerIds, same, target } from './helpers';

const SUPPORT = ['support', 'pass'];

function notFirstRound(ctx: Ctx): string | null {
  return ctx.state.round >= 2 ? null : 'Not playable in the first round';
}

function supporters(answers: Answers): PlayerId[] {
  return Object.keys(answers).filter((id) => answers[id] === 'support');
}

/** The challenger takes the throne: seats, hands and gold are swapped with the King. */
function seizeThrone(ctx: Ctx, challenger: PlayerId): void {
  const oldKing = getKing(ctx.state).id;
  crown(ctx, challenger);
  swapGold(ctx, challenger, oldKing);
}

registerCard('k-snakes', {
  validate: (ctx, r) => checkTargets(ctx, r, ['other']),
  start(ctx, r) {
    const voters = nobleIds(ctx);
    ask(ctx, r, 'voted', {
      kind: 'vote',
      text: `Snakes: raise your hand and ${getPlayer(ctx.state, target(r)).name} loses 300.`,
      choices: same(voters, ['raise', 'keep down']),
      defaults: same(voters, 'keep down'),
      secret: true,
    });
  },
  steps: {
    voted(ctx, r, answers) {
      if (Object.values(answers).includes('raise')) loseToBank(ctx, target(r), 300);
    },
  },
});

registerCard('k-scapegoat', {
  start(ctx, r) {
    const voters = nobleIds(ctx);
    const choices = Object.fromEntries(voters.map((v) => [v, voters.filter((o) => o !== v)]));
    ask(ctx, r, 'voted', {
      kind: 'vote',
      text: 'Scapegoat: vote for a noble to lose 300.',
      choices,
      defaults: Object.fromEntries(voters.map((v) => [v, choices[v]?.[0] as string])),
    });
  },
  steps: {
    voted(ctx, _r, answers) {
      const tally = new Map<PlayerId, number>();
      for (const v of Object.values(answers)) tally.set(v, (tally.get(v) ?? 0) + 1);
      const top = Math.max(...tally.values());
      let tied = [...tally.keys()].filter((id) => tally.get(id) === top);
      while (tied.length > 1) {
        const rolls = tied.map((id) => ({ id, value: roll(ctx, id, 'Scapegoat tie') }));
        const low = Math.min(...rolls.map((x) => x.value));
        tied = rolls.filter((x) => x.value === low).map((x) => x.id);
      }
      loseToBank(ctx, tied[0] as PlayerId, 300);
    },
  },
});

registerCard('betrayal', {
  validate: (ctx, r) =>
    firstError(
      () => notFirstRound(ctx),
      () => checkTargets(ctx, r, ['otherNoble']),
    ),
  start(ctx, r) {
    onBetrayalPlayed(ctx, r.by);
    const voters = nobleIds(ctx, [r.by, target(r)]);
    ask(ctx, r, 'supported', {
      kind: 'support',
      text: `${getPlayer(ctx.state, r.by).name} betrays ${getPlayer(ctx.state, target(r)).name}. Support them?`,
      choices: same(voters, SUPPORT),
      defaults: same(voters, 'pass'),
      needed: 1,
    });
  },
  steps: {
    supported(ctx, r, answers) {
      if (supporters(answers).length < 1) {
        ctx.events.push({
          type: 'blocked',
          playerId: r.by,
          reason: 'Betrayal: nobody supported it',
        });
        return;
      }
      const victim = getPlayer(ctx.state, target(r));
      const k = victim.faceDown.findIndex((f) => isRealKnight(f.card));
      const knight = victim.faceDown[k];
      if (knight) {
        victim.faceDown.splice(k, 1);
        discard(ctx, knight.card);
        ctx.events.push({
          type: 'faceDownRemoved',
          owner: victim.id,
          card: knight.card,
          reason: 'Knight blocked a Betrayal',
        });
        ctx.events.push({
          type: 'blocked',
          playerId: r.by,
          reason: 'Betrayal: blocked by a Knight',
        });
        return;
      }
      take(ctx, r.by, victim.id, victim.gold, { betrayal: true });
    },
  },
});

registerCard('betray-the-king', {
  validate: (ctx) => notFirstRound(ctx),
  start(ctx, r) {
    const king = getKing(ctx.state).id;
    const voters = playerIds(ctx, [r.by, king]);
    ask(ctx, r, 'supported', {
      kind: 'support',
      text: `${getPlayer(ctx.state, r.by).name} betrays the King. Support them?`,
      choices: same(voters, SUPPORT),
      defaults: same(voters, 'pass'),
      needed: 2,
    });
  },
  steps: {
    supported(ctx, r, answers) {
      if (supporters(answers).length < 2) {
        ctx.events.push({
          type: 'blocked',
          playerId: r.by,
          reason: 'Betray the King: not enough support',
        });
        return;
      }
      // King Maker window. Everyone is asked so that the question itself gives nothing away;
      // only holders get the support/oppose choices.
      const nobles = nobleIds(ctx);
      const choices = Object.fromEntries(
        nobles.map((id) => {
          const holds = getPlayer(ctx.state, id).hand.some((c) => cardIdOf(c) === 'king-maker');
          return [id, holds ? ['pass', 'support', 'oppose'] : ['pass']];
        }),
      );
      ask(ctx, r, 'reacted', {
        kind: 'react',
        text: 'King Maker: support the King (+1 to their roll) or oppose (−1)?',
        choices,
        defaults: same(nobles, 'pass'),
        secret: true,
      });
    },
    reacted(ctx, r, answers) {
      const sides: Record<PlayerId, 'support' | 'oppose'> = {};
      for (const [id, a] of Object.entries(answers)) {
        if (a !== 'support' && a !== 'oppose') continue;
        const p = getPlayer(ctx.state, id);
        const card = p.hand.find((c) => cardIdOf(c) === 'king-maker');
        if (!card) continue;
        p.hand = p.hand.filter((c) => c !== card);
        discard(ctx, card);
        ctx.events.push({ type: 'cardPlayed', playerId: id, card, params: {} });
        refillHand(ctx, id);
        sides[id] = a;
      }
      const king = getKing(ctx.state).id;
      const mod = Object.values(sides).reduce((m, s) => m + (s === 'support' ? 1 : -1), 0);
      const kingHolds = roll(ctx, king, 'Betray the King') + mod >= 4;
      for (const [id, side] of Object.entries(sides)) {
        if ((side === 'support') !== kingHolds) loseToBank(ctx, id, 300);
      }
      if (kingHolds) gainFromBank(ctx, king, 200);
      else seizeThrone(ctx, r.by);
    },
  },
});

registerCard('king-maker', {
  reactionOnly: true,
  start() {},
});

registerCard('peoples-champion', {
  validate: (ctx, r) =>
    firstError(
      () =>
        ctx.state.round === 4 ? null : "People's Champion can only be played in the last round",
      () => checkTargets(ctx, r, ['noble']),
    ),
  start(ctx, r) {
    const voters = nobleIds(ctx, [r.by, target(r)]);
    ask(ctx, r, 'voted', {
      kind: 'vote',
      text: `People's Champion: should ${getPlayer(ctx.state, target(r)).name} challenge the King?`,
      choices: same(voters, ['agree', 'disagree']),
      defaults: same(voters, 'disagree'),
    });
  },
  steps: {
    voted(ctx, r, answers) {
      if (!Object.values(answers).every((a) => a === 'agree')) return;
      const champion = target(r);
      const [mine, kings] = rollOff(ctx, champion, getKing(ctx.state).id, "People's Champion");
      // Ruling: gold is swapped too, or the richer old King would take the crown straight back.
      if (mine > kings) seizeThrone(ctx, champion);
    },
  },
});

registerCard('suppress-rebellion', {
  start(ctx, r) {
    if (roll(ctx, getKing(ctx.state).id, 'Suppress Rebellion') > 3) return;
    gainFromBank(ctx, r.by, 200);
    for (const id of nobleIds(ctx, [r.by])) gainFromBank(ctx, id, 100);
  },
});
