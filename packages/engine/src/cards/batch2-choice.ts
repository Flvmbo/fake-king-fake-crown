// M2 batch 2: cards where another player chooses, or complies with a social demand.
// Social demands are confirmed in-app by the target ("comply" / "refuse"); the players
// themselves judge whether the line was actually said.

import { drawCards } from '../piles';
import { gainFromBank, loseToBank, take } from '../gold';
import { ask } from '../resolve';
import { getKing, getPlayer } from '../state';
import { registerCard } from './behaviour';
import {
  checkOption,
  checkTargets,
  firstError,
  nobleIds,
  playerIds,
  same,
  social,
  target,
} from './helpers';

registerCard('allies', {
  validate: (ctx, r) => checkTargets(ctx, r, ['otherNoble']),
  start(ctx, r) {
    const t = target(r);
    ask(ctx, r, 'chosen', {
      kind: 'choose',
      text: `Allies: does ${getPlayer(ctx.state, r.by).name} gain 100, or lose 200?`,
      choices: { [t]: ['gain', 'lose'] },
      defaults: { [t]: 'gain' },
    });
  },
  steps: {
    chosen(ctx, r, answers) {
      if (answers[target(r)] === 'lose') loseToBank(ctx, r.by, 200);
      else gainFromBank(ctx, r.by, 100);
    },
  },
});

registerCard('grudge', {
  // targets: [the player who must agree, the noble to take 200 from]
  validate: (ctx, r) => checkTargets(ctx, r, ['other', 'otherNoble'], { allowSame: true }),
  start(ctx, r) {
    const judge = target(r, 0);
    ask(ctx, r, 'judged', {
      kind: 'choose',
      text: `Grudge: let ${getPlayer(ctx.state, r.by).name} take 200 from ${getPlayer(ctx.state, target(r, 1)).name}?`,
      choices: { [judge]: ['agree', 'disagree'] },
      defaults: { [judge]: 'disagree' },
    });
  },
  steps: {
    judged(ctx, r, answers) {
      if (answers[target(r, 0)] === 'agree') take(ctx, r.by, target(r, 1), 200);
      else loseToBank(ctx, r.by, 100);
    },
  },
});

registerCard('tithe', {
  validate: (ctx, r) =>
    firstError(
      () => checkTargets(ctx, r, ['other']),
      () => (nobleIds(ctx, [r.by]).length > 0 ? null : 'No noble could pay'),
    ),
  start(ctx, r) {
    const t = target(r);
    const options = nobleIds(ctx, [r.by]);
    ask(ctx, r, 'picked', {
      kind: 'choose',
      text: `Tithe: pick a noble to give ${getPlayer(ctx.state, r.by).name} 100.`,
      choices: { [t]: options },
      defaults: { [t]: options.includes(t) ? t : (options[0] as string) },
    });
  },
  steps: {
    picked(ctx, r, answers) {
      take(ctx, r.by, answers[target(r)] as string, 100);
    },
  },
});

registerCard('loyalty', {
  validate: (ctx, r) =>
    firstError(
      () => checkOption(r),
      () => checkTargets(ctx, r, [r.option === 0 ? 'other' : 'otherNoble']),
    ),
  start(ctx, r) {
    const t = target(r);
    if (r.option === 1) {
      take(ctx, getKing(ctx.state).id, t, 100);
      social(ctx, 'Pledge your loyalty to the King.', [t]);
      return;
    }
    ask(ctx, r, 'chosen', {
      kind: 'choose',
      text: `Loyalty: pay ${getPlayer(ctx.state, r.by).name} 100 yourself, or make the King pay?`,
      choices: { [t]: ['pay', 'king'] },
      defaults: { [t]: 'pay' },
    });
  },
  steps: {
    chosen(ctx, r, answers) {
      const payer = answers[target(r)] === 'king' ? getKing(ctx.state).id : target(r);
      take(ctx, r.by, payer, 100);
    },
  },
});

registerCard('k-anchor', {
  // targets: [the player who chooses, the player who would lose 100 to the King instead]
  validate: (ctx, r) => checkTargets(ctx, r, ['other', 'other'], { allowSame: true }),
  start(ctx, r) {
    const t = target(r, 0);
    ask(ctx, r, 'chosen', {
      kind: 'choose',
      text: `Anchor: lose 200 to the bank, or let ${getPlayer(ctx.state, target(r, 1)).name} lose 100 to the King?`,
      choices: { [t]: ['lose200', 'give100'] },
      defaults: { [t]: 'lose200' },
    });
  },
  steps: {
    chosen(ctx, r, answers) {
      if (answers[target(r, 0)] === 'give100') take(ctx, r.by, target(r, 1), 100);
      else loseToBank(ctx, target(r, 0), 200);
    },
  },
});

registerCard('k-debt-collector', {
  validate: (ctx, r) => checkTargets(ctx, r, ['other']),
  start(ctx, r) {
    const t = target(r);
    ask(ctx, r, 'picked', {
      kind: 'choose',
      text: 'Debt Collector: pick someone to lose 200 to the bank.',
      choices: { [t]: playerIds(ctx) },
      defaults: { [t]: t },
    });
  },
  steps: {
    picked(ctx, r, answers) {
      loseToBank(ctx, answers[target(r)] as string, 200);
    },
  },
});

registerCard('k-bend-the-knee', {
  validate: (ctx, r) => checkTargets(ctx, r, ['other']),
  start(ctx, r) {
    const t = target(r);
    const canRefuse = getPlayer(ctx.state, t).gold >= 300;
    social(ctx, 'Thank the King for everything they have done for you.', [t]);
    ask(ctx, r, 'answered', {
      kind: 'choose',
      text: 'Bend the Knee: thank the King, or refuse and pay the bank 300?',
      choices: { [t]: canRefuse ? ['comply', 'refuse'] : ['comply'] },
      defaults: { [t]: canRefuse ? 'refuse' : 'comply' },
    });
  },
  steps: {
    answered(ctx, r, answers) {
      if (answers[target(r)] === 'refuse') loseToBank(ctx, target(r), 300);
    },
  },
});

registerCard('k-royal-parrot', {
  validate: (ctx, r) => checkTargets(ctx, r, ['other']),
  start(ctx, r) {
    const t = target(r);
    social(ctx, 'Repeat the King’s sentence in a high-pitched voice.', [t]);
    ask(ctx, r, 'answered', {
      kind: 'choose',
      text: 'Royal Parrot: pay 100 and repeat the sentence, or refuse and pay 300?',
      choices: { [t]: ['comply', 'refuse'] },
      defaults: { [t]: 'refuse' },
    });
  },
  steps: {
    answered(ctx, r, answers) {
      loseToBank(ctx, target(r), answers[target(r)] === 'comply' ? 100 : 300);
    },
  },
});

registerCard('k-loyal-dog', {
  validate: (ctx, r) =>
    firstError(
      () => checkTargets(ctx, r, ['other']),
      () => ([100, 200, 300].includes(r.amount ?? 0) ? null : 'Give 100, 200 or 300'),
    ),
  start(ctx, r) {
    gainFromBank(ctx, target(r), r.amount as number);
    social(ctx, '“Thank you my king, I pledge my loyalty to you my king.”', [target(r)]);
  },
});

registerCard('actors', {
  validate: (ctx, r) =>
    firstError(
      () => checkOption(r),
      () => (r.option === 1 ? checkTargets(ctx, r, ['player']) : null),
    ),
  start(ctx, r) {
    if (r.option === 0) {
      social(ctx, 'Everyone thanks the King for their glorious rule.', playerIds(ctx));
    } else {
      social(ctx, `Everyone laughs at ${getPlayer(ctx.state, target(r)).name}.`, playerIds(ctx));
    }
  },
});

registerCard('council-meeting', {
  validate: (_ctx, r) => checkOption(r),
  start(ctx, r) {
    if (r.option === 1) {
      drawCards(ctx, r.by, 2);
      social(ctx, 'Praise the King.', [r.by]);
      return;
    }
    // Ruling: the other nobles vote (the King voting on their own loss would always say no).
    const voters = nobleIds(ctx, [r.by]);
    ask(ctx, r, 'voted', {
      kind: 'vote',
      text: `Council Meeting: should ${getPlayer(ctx.state, r.by).name} take 100 from the King?`,
      choices: same(voters, ['yes', 'no']),
      defaults: same(voters, 'no'),
    });
  },
  steps: {
    voted(ctx, r, answers) {
      if (Object.values(answers).every((a) => a === 'yes'))
        take(ctx, r.by, getKing(ctx.state).id, 100);
      else loseToBank(ctx, r.by, 100);
    },
  },
});
