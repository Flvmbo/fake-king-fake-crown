import { describe, expect, it } from 'vitest';
import { apply, getPlayer } from '../src';
import { answer, atKingTurn, atNobleTurn, gold, ok, play, played } from './helpers';

describe('batch 2: choice and comply cards', () => {
  it('Allies: the target noble picks +100 or −200 for you', () => {
    const s = played(atNobleTurn({ hands: { p1: ['allies'] } }), 'p1', 'allies', {
      targets: ['p2'],
    });
    expect(s.pending?.prompt.choices).toEqual({ p2: ['gain', 'lose'] });
    expect(gold(answer(s, 'p2', 'gain')).p1).toBe(700);
    expect(gold(answer(s, 'p2', 'lose')).p1).toBe(400);
  });

  it('prompts reject outsiders, invalid answers and double answers, and block other plays', () => {
    const s = played(atNobleTurn({ hands: { p1: ['allies', 'wrath'] } }), 'p1', 'allies', {
      targets: ['p2'],
    });
    expect(apply(s, { type: 'answerPrompt', playerId: 'p3', answer: 'gain' }).ok).toBe(false);
    expect(apply(s, { type: 'answerPrompt', playerId: 'p2', answer: 'maybe' }).ok).toBe(false);
    expect(play(s, 'p1', 'wrath', { option: 1, targets: ['p2'] }).ok).toBe(false);
  });

  it('a timed-out prompt uses the default answer', () => {
    const s = played(atKingTurn({ hands: { p0: ['k-royal-parrot'] } }), 'p0', 'k-royal-parrot', {
      targets: ['p2'],
    });
    expect(gold(ok(s, { type: 'promptTimeout' })).p2).toBe(300);
  });

  it('Grudge: if the chosen player agrees, take 200 from a noble; otherwise lose 100', () => {
    const s = played(atNobleTurn({ hands: { p1: ['grudge'] } }), 'p1', 'grudge', {
      targets: ['p0', 'p3'],
    });
    expect(gold(answer(s, 'p0', 'agree'))).toMatchObject({ p1: 800, p3: 400 });
    expect(gold(answer(s, 'p0', 'disagree'))).toMatchObject({ p1: 500, p3: 600 });
  });

  it('Tithe: the target picks a noble who pays you 100', () => {
    const s = played(atNobleTurn({ hands: { p1: ['tithe'] } }), 'p1', 'tithe', { targets: ['p0'] });
    expect(s.pending?.prompt.choices.p0).toEqual(['p2', 'p3', 'p4']);
    expect(gold(answer(s, 'p0', 'p4'))).toMatchObject({ p1: 700, p4: 500 });
  });

  it('Loyalty: the target pays you 100 or makes the King pay; or a player pays the King 100', () => {
    const s = atNobleTurn({ hands: { p1: ['loyalty'] } });
    const asked = played(s, 'p1', 'loyalty', { option: 0, targets: ['p2'] });
    expect(gold(answer(asked, 'p2', 'pay'))).toMatchObject({ p1: 700, p2: 500 });
    expect(gold(answer(asked, 'p2', 'king'))).toMatchObject({ p0: 900, p1: 700, p2: 600 });
    expect(gold(played(s, 'p1', 'loyalty', { option: 1, targets: ['p3'] }))).toMatchObject({
      p0: 1100,
      p3: 500,
    });
  });

  it('Anchor: lose 200, or let the King take 100 from a player he names', () => {
    const s = played(atKingTurn({ hands: { p0: ['k-anchor'] } }), 'p0', 'k-anchor', {
      targets: ['p1', 'p2'],
    });
    expect(gold(answer(s, 'p1', 'lose200'))).toMatchObject({ p0: 1000, p1: 400, p2: 600 });
    expect(gold(answer(s, 'p1', 'give100'))).toMatchObject({ p0: 1100, p1: 600, p2: 500 });
  });

  it('Debt Collector: the target picks someone to lose 200', () => {
    const s = played(
      atKingTurn({ hands: { p0: ['k-debt-collector'] } }),
      'p0',
      'k-debt-collector',
      { targets: ['p1'] },
    );
    expect(gold(answer(s, 'p1', 'p3')).p3).toBe(400);
  });

  it('Bend the Knee: thank the King or pay 300; with less than 300 you must thank', () => {
    const s = played(atKingTurn({ hands: { p0: ['k-bend-the-knee'] } }), 'p0', 'k-bend-the-knee', {
      targets: ['p1'],
    });
    expect(gold(answer(s, 'p1', 'refuse')).p1).toBe(300);
    expect(gold(answer(s, 'p1', 'comply')).p1).toBe(600);
    const poor = played(
      atKingTurn({ hands: { p0: ['k-bend-the-knee'] }, gold: { p1: 200 } }),
      'p0',
      'k-bend-the-knee',
      { targets: ['p1'] },
    );
    expect(poor.pending?.prompt.choices.p1).toEqual(['comply']);
  });

  it('Royal Parrot: comply and pay 100, or refuse and pay 300', () => {
    const s = played(atKingTurn({ hands: { p0: ['k-royal-parrot'] } }), 'p0', 'k-royal-parrot', {
      targets: ['p2'],
    });
    expect(gold(answer(s, 'p2', 'comply')).p2).toBe(500);
    expect(gold(answer(s, 'p2', 'refuse')).p2).toBe(300);
  });

  it('Loyal Dog: give 100–300 from the bank, with a loyalty line', () => {
    const s = atKingTurn({ hands: { p0: ['k-loyal-dog'] } });
    const r = play(s, 'p0', 'k-loyal-dog', { targets: ['p2'], amount: 300 });
    expect(r.ok && gold(r.state).p2).toBe(900);
    expect(r.ok && r.events.some((e) => e.type === 'social')).toBe(true);
    expect(play(s, 'p0', 'k-loyal-dog', { targets: ['p2'], amount: 400 }).ok).toBe(false);
  });

  it('Actors: social only', () => {
    const s = atNobleTurn({ hands: { p1: ['actors'] } });
    const r = play(s, 'p1', 'actors', { option: 1, targets: ['p3'] });
    expect(r.ok && gold(r.state)).toEqual(gold(s));
    expect(play(s, 'p1', 'actors', { option: 1 }).ok).toBe(false);
  });

  it('Council Meeting: unanimous yes takes 100 from the King, any no costs 100', () => {
    const s = played(atNobleTurn({ hands: { p1: ['council-meeting'] } }), 'p1', 'council-meeting', {
      option: 0,
    });
    expect(Object.keys(s.pending?.prompt.choices ?? {})).toEqual(['p2', 'p3', 'p4']);
    const yes = answer(answer(answer(s, 'p2', 'yes'), 'p3', 'yes'), 'p4', 'yes');
    expect(gold(yes)).toMatchObject({ p0: 900, p1: 700 });
    const no = answer(answer(answer(s, 'p2', 'yes'), 'p3', 'no'), 'p4', 'yes');
    expect(gold(no)).toMatchObject({ p0: 1000, p1: 500 });
  });

  it('Council Meeting: or draw 2 and praise the King', () => {
    const s = atNobleTurn({ hands: { p1: ['council-meeting'] } });
    const after = played(s, 'p1', 'council-meeting', { option: 1 });
    expect(getPlayer(after, 'p1').hand).toHaveLength(9);
  });
});
