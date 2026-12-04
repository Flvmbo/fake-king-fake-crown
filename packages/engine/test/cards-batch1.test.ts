import { describe, expect, it } from 'vitest';
import { getKing } from '../src';
import { answer, atKingTurn, atNobleTurn, gold, play, played } from './helpers';

describe('batch 1: gold cards', () => {
  it("Beggar's Blessing: nobles with 300 or less gain 200", () => {
    const s = atNobleTurn({
      hands: { p1: ['beggars-blessing'] },
      gold: { p2: 300, p3: 0, p4: 400 },
    });
    expect(gold(played(s, 'p1', 'beggars-blessing'))).toEqual({
      p0: 1000,
      p1: 600,
      p2: 500,
      p3: 200,
      p4: 400,
    });
  });

  it('Subsidies: 0 → +300, 100–300 → +200, 400–500 → +100', () => {
    const s = atNobleTurn({ hands: { p1: ['subsidies'] }, gold: { p2: 0, p3: 300, p4: 500 } });
    expect(gold(played(s, 'p1', 'subsidies'))).toEqual({
      p0: 1000,
      p1: 600,
      p2: 300,
      p3: 500,
      p4: 600,
    });
  });

  it('Shadow Deal: give another player 100 or 200 from the bank, even the King', () => {
    const s = atNobleTurn({ hands: { p1: ['shadow-deal'] } });
    expect(gold(played(s, 'p1', 'shadow-deal', { targets: ['p0'], amount: 200 })).p0).toBe(1200);
    expect(play(s, 'p1', 'shadow-deal', { targets: ['p0'], amount: 300 }).ok).toBe(false);
    expect(play(s, 'p1', 'shadow-deal', { targets: ['p1'], amount: 100 }).ok).toBe(false);
  });

  it('Wrath: lose 100 and a noble loses 300, or a player loses 100', () => {
    const s = atNobleTurn({ hands: { p1: ['wrath'] } });
    expect(gold(played(s, 'p1', 'wrath', { option: 0, targets: ['p2'] }))).toMatchObject({
      p1: 500,
      p2: 300,
    });
    expect(play(s, 'p1', 'wrath', { option: 0, targets: ['p0'] }).ok).toBe(false);
    expect(gold(played(s, 'p1', 'wrath', { option: 1, targets: ['p0'] })).p0).toBe(900);
    expect(play(s, 'p1', 'wrath', { targets: ['p2'] }).ok).toBe(false);
  });

  it('Eye for an Eye: the King loses 100, a player loses 300', () => {
    const s = atKingTurn({ hands: { p0: ['k-eye-for-an-eye'] } });
    expect(gold(played(s, 'p0', 'k-eye-for-an-eye', { targets: ['p3'] }))).toMatchObject({
      p0: 900,
      p3: 300,
    });
  });

  it('Mad King: a 1 costs 300, or 500 for the King', () => {
    const s = atKingTurn({
      hands: { p0: ['k-mad-king'] },
      gold: { p0: 1400 },
      dice: [1, 2, 1, 3, 4],
    });
    expect(gold(played(s, 'p0', 'k-mad-king'))).toEqual({
      p0: 900,
      p1: 600,
      p2: 300,
      p3: 600,
      p4: 600,
    });
  });

  it('Black Plague: a 1 in a pair costs both 200', () => {
    const s = atKingTurn({ hands: { p0: ['k-black-plague'] }, dice: [1, 5, 3, 4] });
    expect(gold(played(s, 'p0', 'k-black-plague'))).toEqual({
      p0: 1000,
      p1: 400,
      p2: 400,
      p3: 600,
      p4: 600,
    });
  });

  it('Black Plague: the King rolls with a lone noble, and only the noble can lose', () => {
    // p1 and p2 pair up; p3 rolls 2 and the King rolls 1.
    const s = atKingTurn({ hands: { p0: ['k-black-plague'] }, dice: [2, 3, 2, 1] }, 4);
    const r = play(s, 'p0', 'k-black-plague');
    if (!r.ok) throw new Error(r.error);
    expect(gold(r.state)).toEqual({ p0: 1000, p1: 600, p2: 600, p3: 400 });
    const rollers = r.events.flatMap((e) => (e.type === 'diceRolled' ? [e.playerId] : []));
    expect(rollers).toEqual(['p1', 'p2', 'p3', 'p0']);
  });

  it('Meat for Meat: roll higher and take 200', () => {
    const s = atNobleTurn({ hands: { p1: ['meat-for-meat'] } });
    const win = { ...s, forcedDice: [5, 2] };
    expect(gold(played(win, 'p1', 'meat-for-meat', { targets: ['p2'] }))).toMatchObject({
      p1: 800,
      p2: 400,
    });
    const tie = { ...s, forcedDice: [3, 3] };
    expect(gold(played(tie, 'p1', 'meat-for-meat', { targets: ['p2'] }))).toMatchObject({
      p1: 600,
      p2: 600,
    });
    expect(play(s, 'p1', 'meat-for-meat', { targets: ['p0'] }).ok).toBe(false);
  });

  it('We Ride Together: the lower roll loses 200, or both agree to lose 100', () => {
    const s = atKingTurn({ hands: { p0: ['k-we-ride-together'] }, dice: [3, 3, 2, 5] });
    const asked = played(s, 'p0', 'k-we-ride-together', { targets: ['p1', 'p2'] });
    expect(asked.pending?.prompt.choices).toEqual({
      p1: ['agree', 'refuse'],
      p2: ['agree', 'refuse'],
    });
    const refused = answer(answer(asked, 'p1', 'agree'), 'p2', 'refuse');
    expect(gold(refused)).toMatchObject({ p1: 400, p2: 600 });
    const agreed = answer(answer(asked, 'p1', 'agree'), 'p2', 'agree');
    expect(gold(agreed)).toMatchObject({ p1: 500, p2: 500 });
  });

  it('Icarus: 4–6 every noble pays you 100, otherwise you pay each of them', () => {
    const s = atNobleTurn({ hands: { p1: ['icarus'] } });
    expect(gold(played({ ...s, forcedDice: [4] }, 'p1', 'icarus'))).toEqual({
      p0: 1000,
      p1: 900,
      p2: 500,
      p3: 500,
      p4: 500,
    });
    expect(gold(played({ ...s, forcedDice: [3] }, 'p1', 'icarus'))).toEqual({
      p0: 1000,
      p1: 300,
      p2: 700,
      p3: 700,
      p4: 700,
    });
    expect(
      play(atNobleTurn({ hands: { p1: ['icarus'] }, gold: { p1: 200 } }), 'p1', 'icarus').ok,
    ).toBe(false);
  });

  it('Divine Right: last 2 rounds, 300 gold or less, 5+ gains 1200', () => {
    const s = atNobleTurn({ hands: { p1: ['divine-right'] }, gold: { p1: 300 } });
    expect(play(s, 'p1', 'divine-right').ok).toBe(false);
    const r3 = { ...s, round: 3, forcedDice: [5] };
    const after = played(r3, 'p1', 'divine-right');
    expect(gold(after).p1).toBe(1500);
    expect(getKing(after).id).toBe('p1');
    expect(
      play(
        {
          ...r3,
          players: atNobleTurn({ hands: { p1: ['divine-right'] }, gold: { p1: 400 } }).players,
        },
        'p1',
        'divine-right',
      ).ok,
    ).toBe(false);
  });
});
