// M2 batch 1: cards that only move gold (plus dice).

import { roll, rollOff } from '../flow';
import { gainFromBank, loseToBank, take, transfer } from '../gold';
import { ask } from '../resolve';
import { getPlayer, nobles } from '../state';
import { registerCard } from './behaviour';
import { checkOption, checkTargets, firstError, nobleIds, same, target } from './helpers';

registerCard('beggars-blessing', {
  start(ctx) {
    for (const p of nobles(ctx.state)) if (p.gold <= 300) gainFromBank(ctx, p.id, 200);
  },
});

registerCard('subsidies', {
  start(ctx) {
    for (const p of nobles(ctx.state)) {
      const bonus = p.gold === 0 ? 300 : p.gold <= 300 ? 200 : p.gold <= 500 ? 100 : 0;
      if (bonus) gainFromBank(ctx, p.id, bonus);
    }
  },
});

registerCard('shadow-deal', {
  validate: (ctx, r) =>
    firstError(
      () => checkTargets(ctx, r, ['other']),
      () => (r.amount === 100 || r.amount === 200 ? null : 'Give 100 or 200'),
    ),
  start(ctx, r) {
    gainFromBank(ctx, target(r), r.amount as number);
  },
});

registerCard('wrath', {
  validate: (ctx, r) =>
    firstError(
      () => checkOption(r),
      () => checkTargets(ctx, r, [r.option === 0 ? 'otherNoble' : 'other']),
    ),
  start(ctx, r) {
    if (r.option === 0) {
      loseToBank(ctx, r.by, 100);
      loseToBank(ctx, target(r), 300);
    } else {
      loseToBank(ctx, target(r), 100);
    }
  },
});

registerCard('k-eye-for-an-eye', {
  validate: (ctx, r) => checkTargets(ctx, r, ['other']),
  start(ctx, r) {
    loseToBank(ctx, r.by, 100);
    loseToBank(ctx, target(r), 300);
  },
});

registerCard('k-mad-king', {
  start(ctx, r) {
    for (const p of ctx.state.players) {
      if (roll(ctx, p.id, 'Mad King') === 1) loseToBank(ctx, p.id, p.id === r.by ? 500 : 300);
    }
  },
});

registerCard('k-black-plague', {
  // Nobles pair up in seat order. With an odd count, the King rolls with the last noble;
  // a 1 on either die costs only the noble.
  start(ctx, r) {
    const ids = nobleIds(ctx);
    for (let i = 0; i < ids.length; i += 2) {
      const a = ids[i] as string;
      const b = ids[i + 1];
      if (b === undefined) {
        const ra = roll(ctx, a, 'Black Plague (with the King)');
        const rk = roll(ctx, r.by, 'Black Plague (with the King)');
        if (ra === 1 || rk === 1) loseToBank(ctx, a, 200);
        continue;
      }
      const ra = roll(ctx, a, 'Black Plague');
      const rb = roll(ctx, b, 'Black Plague');
      if (ra === 1 || rb === 1) {
        loseToBank(ctx, a, 200);
        loseToBank(ctx, b, 200);
      }
    }
  },
});

registerCard('meat-for-meat', {
  validate: (ctx, r) => checkTargets(ctx, r, ['otherNoble']),
  start(ctx, r) {
    const mine = roll(ctx, r.by, 'Meat for Meat');
    const theirs = roll(ctx, target(r), 'Meat for Meat');
    if (mine > theirs) take(ctx, r.by, target(r), 200);
  },
});

registerCard('k-we-ride-together', {
  validate: (ctx, r) => checkTargets(ctx, r, ['player', 'player']),
  start(ctx, r) {
    const [a, b] = [target(r, 0), target(r, 1)];
    const [ra, rb] = rollOff(ctx, a, b, 'We Ride Together');
    r.data.loser = ra < rb ? a : b;
    ask(ctx, r, 'settle', {
      kind: 'choose',
      text: `${getPlayer(ctx.state, r.data.loser as string).name} rolled lower and loses 200. Both lose 100 instead?`,
      choices: same([a, b], ['agree', 'refuse']),
      defaults: same([a, b], 'refuse'),
    });
  },
  steps: {
    settle(ctx, r, answers) {
      const [a, b] = [target(r, 0), target(r, 1)];
      if (answers[a] === 'agree' && answers[b] === 'agree') {
        loseToBank(ctx, a, 100);
        loseToBank(ctx, b, 100);
      } else {
        loseToBank(ctx, r.data.loser as string, 200);
      }
    },
  },
});

registerCard('icarus', {
  validate(ctx, r) {
    const others = nobleIds(ctx, [r.by]).length;
    return getPlayer(ctx.state, r.by).gold >= others * 100
      ? null
      : `You need ${others * 100} gold to afford Icarus`;
  },
  start(ctx, r) {
    const won = roll(ctx, r.by, 'Icarus') >= 4;
    for (const id of nobleIds(ctx, [r.by])) {
      if (won) take(ctx, r.by, id, 100);
      else transfer(ctx, r.by, id, 100);
    }
  },
});

registerCard('divine-right', {
  validate(ctx, r) {
    if (ctx.state.round < 3) return 'Divine Right can only be played in the last 2 rounds';
    if (getPlayer(ctx.state, r.by).gold > 300) return 'Divine Right needs 300 gold or less';
    return null;
  },
  start(ctx, r) {
    if (roll(ctx, r.by, 'Divine Right') >= 5) gainFromBank(ctx, r.by, 1200);
  },
});
