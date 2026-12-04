import { describe, expect, it } from 'vitest';
import { getKing, getPlayer } from '../src';
import type { GameState } from '../src';
import { answer, atKingTurn, atNobleTurn, gold, play, played } from './helpers';

function answers(s: GameState, votes: Record<string, string>): GameState {
  return Object.entries(votes).reduce((acc, [id, v]) => answer(acc, id, v), s);
}

describe('batch 3: votes and support', () => {
  it('Snakes: one raised hand among the nobles costs the target 300, votes are secret', () => {
    const s = played(atKingTurn({ hands: { p0: ['k-snakes'] } }), 'p0', 'k-snakes', {
      targets: ['p2'],
    });
    expect(s.pending?.prompt).toMatchObject({ kind: 'vote', secret: true });
    expect(
      gold(answers(s, { p1: 'keep down', p2: 'keep down', p3: 'raise', p4: 'keep down' })).p2,
    ).toBe(300);
    expect(
      gold(answers(s, { p1: 'keep down', p2: 'keep down', p3: 'keep down', p4: 'keep down' })).p2,
    ).toBe(600);
  });

  it('Scapegoat: the most-voted noble loses 300, ties settled by the lowest roll', () => {
    const s = played(
      atKingTurn({ hands: { p0: ['k-scapegoat'] }, dice: [5, 2] }),
      'p0',
      'k-scapegoat',
    );
    expect(s.pending?.prompt.choices.p1).toEqual(['p2', 'p3', 'p4']);
    const clear = answers(s, { p1: 'p3', p2: 'p3', p3: 'p1', p4: 'p3' });
    expect(gold(clear).p3).toBe(300);
    const tied = answers(s, { p1: 'p3', p2: 'p3', p3: 'p1', p4: 'p1' });
    expect(gold(tied)).toMatchObject({ p1: 300, p3: 600 });
  });

  describe('Betrayal', () => {
    const base = () => atNobleTurn({ hands: { p1: ['betrayal'] }, gold: { p0: 2000 }, round: 2 });

    it('is not playable in round 1', () => {
      expect(play({ ...base(), round: 1 }, 'p1', 'betrayal', { targets: ['p3'] }).ok).toBe(false);
    });

    it('takes all gold once another noble supports it', () => {
      const s = played(base(), 'p1', 'betrayal', { targets: ['p3'] });
      expect(Object.keys(s.pending?.prompt.choices ?? {})).toEqual(['p2', 'p4']);
      expect(gold(answer(s, 'p4', 'support'))).toMatchObject({ p1: 1200, p3: 0 });
    });

    it('fails without support', () => {
      const s = played(base(), 'p1', 'betrayal', { targets: ['p3'] });
      expect(gold(answers(s, { p2: 'pass', p4: 'pass' }))).toMatchObject({ p1: 600, p3: 600 });
    });

    it('is blocked by a real Knight, which is used up; a bluff does not block', () => {
      const knighted = base();
      getPlayer(knighted, 'p3').faceDown.push({ card: 'knight#1', placedBy: 'p3' });
      const discarded = knighted.decks.noble.draw.indexOf('knight#1');
      if (discarded !== -1) knighted.decks.noble.draw.splice(discarded, 1);
      else for (const p of knighted.players) p.hand = p.hand.filter((c) => c !== 'knight#1');
      const blocked = answer(
        played(knighted, 'p1', 'betrayal', { targets: ['p3'] }),
        'p2',
        'support',
      );
      expect(gold(blocked)).toMatchObject({ p1: 600, p3: 600 });
      expect(getPlayer(blocked, 'p3').faceDown).toHaveLength(0);

      const bluffed = base();
      const bluff = getPlayer(bluffed, 'p3').hand.shift() as string;
      getPlayer(bluffed, 'p3').faceDown.push({ card: bluff, placedBy: 'p3' });
      const robbed = answer(
        played(bluffed, 'p1', 'betrayal', { targets: ['p3'] }),
        'p2',
        'support',
      );
      expect(gold(robbed).p3).toBe(0);
    });
  });

  describe('Betray the King and King Maker', () => {
    const base = (dice: number[], kingMaker = false) =>
      atNobleTurn({
        hands: { p1: ['betray-the-king'], ...(kingMaker && { p3: ['king-maker'] }) },
        round: 2,
        dice,
      });
    const supported = (s: GameState) =>
      answers(played(s, 'p1', 'betray-the-king'), { p2: 'support', p3: 'support' });

    it('needs two supporters', () => {
      const s = played(base([1]), 'p1', 'betray-the-king');
      expect(Object.keys(s.pending?.prompt.choices ?? {})).toEqual(['p2', 'p3', 'p4']);
      const failed = answers(s, { p2: 'support', p3: 'pass', p4: 'pass' });
      expect(getKing(failed).id).toBe('p0');
      expect(failed.pending).toBeNull();
    });

    it('on a King roll of 1–3, swaps places, hands and gold', () => {
      const s = supported(base([2]));
      expect(s.pending?.prompt.kind).toBe('react');
      const done = answers(s, { p1: 'pass', p2: 'pass', p3: 'pass', p4: 'pass' });
      expect(getKing(done).id).toBe('p1');
      expect(gold(done)).toMatchObject({ p0: 600, p1: 1000 });
      expect(getPlayer(done, 'p0').seat).toBe(1);
      expect(done.activePlayer).toBe('p2');
    });

    it('on 4–6, the King stays and gains 200', () => {
      const done = answers(supported(base([4])), {
        p1: 'pass',
        p2: 'pass',
        p3: 'pass',
        p4: 'pass',
      });
      expect(getKing(done).id).toBe('p0');
      expect(gold(done).p0).toBe(1200);
    });

    it('only King Maker holders can pick a side; the losing side pays 300', () => {
      const s = supported(base([3], true));
      expect(s.pending?.prompt.choices.p3).toEqual(['pass', 'support', 'oppose']);
      for (const id of ['p1', 'p2', 'p4']) {
        const holds = getPlayer(s, id).hand.some((c) => c.startsWith('king-maker#'));
        expect(s.pending?.prompt.choices[id]).toEqual(
          holds ? ['pass', 'support', 'oppose'] : ['pass'],
        );
      }
      // 3 + 1 = 4: the King holds, and the supporter was right.
      const held = answers(s, { p1: 'pass', p2: 'pass', p3: 'support', p4: 'pass' });
      expect(getKing(held).id).toBe('p0');
      expect(gold(held).p3).toBe(600);
      expect(getPlayer(held, 'p3').hand).toHaveLength(8);
    });

    it('an opposer on the losing side pays 300', () => {
      const s = supported(base([5], true));
      const held = answers(s, { p1: 'pass', p2: 'pass', p3: 'oppose', p4: 'pass' });
      expect(getKing(held).id).toBe('p0');
      expect(gold(held).p3).toBe(300);
    });

    it('King Maker cannot be played on your own turn', () => {
      const s = atNobleTurn({ hands: { p1: ['king-maker'] } });
      expect(play(s, 'p1', 'king-maker').ok).toBe(false);
    });
  });

  it("People's Champion: last round only; if the other nobles agree, the nominee rolls for the throne", () => {
    const s = atNobleTurn({ hands: { p1: ['peoples-champion'] }, dice: [5, 2] });
    expect(play(s, 'p1', 'peoples-champion', { targets: ['p2'] }).ok).toBe(false);
    const asked = played({ ...s, round: 4 }, 'p1', 'peoples-champion', { targets: ['p2'] });
    expect(Object.keys(asked.pending?.prompt.choices ?? {})).toEqual(['p3', 'p4']);
    const won = answers(asked, { p3: 'agree', p4: 'agree' });
    expect(getKing(won).id).toBe('p2');
    expect(gold(won)).toMatchObject({ p0: 600, p2: 1000 });
    const vetoed = answers(asked, { p3: 'agree', p4: 'disagree' });
    expect(getKing(vetoed).id).toBe('p0');
  });

  it('Suppress Rebellion: on a King roll of 1–3, you gain 200 and the other nobles 100', () => {
    const s = atNobleTurn({ hands: { p1: ['suppress-rebellion'] } });
    expect(gold(played({ ...s, forcedDice: [3] }, 'p1', 'suppress-rebellion'))).toEqual({
      p0: 1000,
      p1: 800,
      p2: 700,
      p3: 700,
      p4: 700,
    });
    expect(gold(played({ ...s, forcedDice: [4] }, 'p1', 'suppress-rebellion'))).toEqual(gold(s));
  });
});
