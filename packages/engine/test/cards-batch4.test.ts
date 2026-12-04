import { describe, expect, it } from 'vitest';
import { getPlayer } from '../src';
import { take } from '../src/gold';
import {
  answer,
  atKingTurn,
  atNobleTurn,
  ctxOf,
  gold,
  ok,
  play,
  played,
  playTurn,
  rig,
  turnOf,
} from './helpers';

function revealed(r: ReturnType<typeof play>) {
  return r.ok ? r.events.filter((e) => e.type === 'cardsRevealed') : [];
}

describe('batch 4: hidden information and protection', () => {
  describe('Knights and bluffs', () => {
    it('a noble Knight goes face down in front of its player and counts as a play', () => {
      const s = atNobleTurn({ hands: { p1: ['knight'] } });
      const after = played(s, 'p1', 'knight');
      expect(getPlayer(after, 'p1').faceDown.map((f) => f.card.split('#')[0])).toContain('knight');
      expect(after.playsRemaining).toBe(1);
    });

    it("the King's Knight goes in front of a noble", () => {
      const s = atKingTurn({ hands: { p0: ['k-knight'] } });
      expect(play(s, 'p0', 'k-knight').ok).toBe(false);
      const after = played(s, 'p0', 'k-knight', { targets: ['p2'] });
      expect(getPlayer(after, 'p2').faceDown).toEqual([
        { card: expect.stringMatching(/^k-knight#/), placedBy: 'p0' },
      ]);
    });

    it('any card can be a face-down bluff, except the Royal Bomb', () => {
      const s = atNobleTurn({ hands: { p1: ['wrath', 'royal-bomb'] } });
      const r = play(s, 'p1', 'wrath', { faceDown: true });
      expect(r.ok && r.events).toContainEqual({
        type: 'cardPlacedFaceDown',
        playerId: 'p1',
        inFrontOf: 'p1',
      });
      expect(r.ok && gold(r.state)).toEqual(gold(s));
      expect(play(s, 'p1', 'royal-bomb', { faceDown: true }).ok).toBe(false);
    });
  });

  describe('Sub Rosa', () => {
    it('reveals a hand privately; on 4+ you may take a card, and they refill', () => {
      const s = atNobleTurn({ hands: { p1: ['sub-rosa'], p2: ['wrath'] }, dice: [4] });
      const r = play(s, 'p1', 'sub-rosa', { option: 0, targets: ['p2'] });
      expect(revealed(r)).toEqual([
        { type: 'cardsRevealed', to: 'p1', of: 'p2', what: 'hand', cards: getPlayer(s, 'p2').hand },
      ]);
      const asked = r.ok ? r.state : s;
      expect(asked.pending?.prompt.choices.p1).toContain('none');
      const took = answer(asked, 'p1', '0');
      expect(getPlayer(took, 'p1').hand.some((c) => c.startsWith('wrath#'))).toBe(true);
      expect(getPlayer(took, 'p2').hand).toHaveLength(8);
    });

    it('takes nothing on a roll under 4, and cannot take a Royal Bomb', () => {
      const s = atNobleTurn({ hands: { p1: ['sub-rosa'], p2: ['royal-bomb'] } });
      expect(
        played({ ...s, forcedDice: [3] }, 'p1', 'sub-rosa', { option: 0, targets: ['p2'] }).pending,
      ).toBeNull();
      const asked = played({ ...s, forcedDice: [6] }, 'p1', 'sub-rosa', {
        option: 0,
        targets: ['p2'],
      });
      expect(asked.pending?.prompt.choices.p1).not.toContain('0');
    });

    it('can look at one face-down card instead', () => {
      const s = atNobleTurn({ hands: { p1: ['sub-rosa'] }, dice: [1] });
      const fd = getPlayer(s, 'p1').faceDown[0]?.card as string; // placed by the King's turn
      const p2 = getPlayer(s, 'p2');
      p2.faceDown.push(getPlayer(s, 'p1').faceDown.shift() as { card: string; placedBy: string });
      const r = play(s, 'p1', 'sub-rosa', { option: 1, targets: ['p2'], slot: 0 });
      expect(revealed(r)).toEqual([
        { type: 'cardsRevealed', to: 'p1', of: 'p2', what: 'faceDown', cards: [fd] },
      ]);
      expect(play(s, 'p1', 'sub-rosa', { option: 1, targets: ['p2'], slot: 3 }).ok).toBe(false);
    });

    it("a card taken from the King's hand is discarded", () => {
      const s = atNobleTurn({ hands: { p1: ['sub-rosa'] }, dice: [5] });
      const took = answer(played(s, 'p1', 'sub-rosa', { option: 0, targets: ['p0'] }), 'p1', '0');
      expect(getPlayer(took, 'p1').hand.every((c) => !c.startsWith('k-'))).toBe(true);
      expect(took.decks.king.discard).toHaveLength(1);
    });

    it("the King's Sub Rosa discards a card on 4+", () => {
      const s = atKingTurn({ hands: { p0: ['k-sub-rosa'] }, dice: [4] });
      const asked = played(s, 'p0', 'k-sub-rosa', { targets: ['p2'] });
      const victimCard = getPlayer(asked, 'p2').hand[2] as string;
      const done = answer(asked, 'p0', '2');
      expect(done.decks.noble.discard).toContain(victimCard);
      expect(getPlayer(done, 'p2').hand).toHaveLength(8);
    });
  });

  it('Unprotected: on 5–6, every face-down card except yours is removed', () => {
    const s = atNobleTurn({ hands: { p1: ['unprotected', 'knight'] } });
    const mine = played(s, 'p1', 'knight');
    getPlayer(mine, 'p2').faceDown.push({
      card: getPlayer(mine, 'p2').hand.pop() as string,
      placedBy: 'p2',
    });
    const kept = getPlayer(mine, 'p1').faceDown.length;
    const hit = played({ ...mine, forcedDice: [5] }, 'p1', 'unprotected');
    expect(getPlayer(hit, 'p1').faceDown).toHaveLength(kept);
    expect(getPlayer(hit, 'p2').faceDown).toHaveLength(0);
    const miss = played({ ...mine, forcedDice: [4] }, 'p1', 'unprotected');
    expect(getPlayer(miss, 'p2').faceDown).toHaveLength(1);
  });

  describe('Isolation', () => {
    it('hand: nobody can look at your cards', () => {
      let s = played(atNobleTurn({ hands: { p1: ['isolation'] } }), 'p1', 'isolation', {
        option: 0,
      });
      s = rig(turnOf(s, 'p2'), { hands: { p2: ['sub-rosa'] } });
      expect(play(s, 'p2', 'sub-rosa', { option: 0, targets: ['p1'] }).ok).toBe(false);
      expect(play(s, 'p2', 'sub-rosa', { option: 0, targets: ['p3'] }).ok).toBe(true);
    });

    it('lasts until the end of its owner’s next turn', () => {
      let s = played(atNobleTurn({ hands: { p1: ['isolation'] } }), 'p1', 'isolation', {
        option: 1,
      });
      s = playTurn(s);
      expect(s.effects).toHaveLength(1);
      while (s.phase === 'playing') s = playTurn(s);
      s = turnOf(ok(s, { type: 'endNegotiation' }), 'p1');
      expect(s.effects).toHaveLength(1);
      s = playTurn(s);
      expect(s.effects).toHaveLength(0);
    });

    it('gold: nobody can take your gold, except with Betrayal', () => {
      const s = played(atNobleTurn({ hands: { p1: ['isolation'] } }), 'p1', 'isolation', {
        option: 1,
      });
      const ctx = ctxOf(s);
      expect(take(ctx, 'p2', 'p1', 200)).toBe(0);
      expect(ctx.events).toContainEqual(
        expect.objectContaining({ type: 'blocked', playerId: 'p1' }),
      );
      expect(take(ctx, 'p2', 'p1', 200, { betrayal: true })).toBe(200);
      expect(take(ctx, 'p1', 'p3', 100)).toBe(100);
    });
  });

  it('Shifting Tides: the two nobles can only take gold from each other until the King’s next turn', () => {
    let s = played(atKingTurn({ hands: { p0: ['k-shifting-tides'] } }), 'p0', 'k-shifting-tides', {
      targets: ['p1', 'p2'],
    });
    const ctx = ctxOf(s);
    expect(take(ctx, 'p1', 'p3', 100)).toBe(0);
    expect(take(ctx, 'p1', 'p2', 100)).toBe(100);
    expect(take(ctx, 'p3', 'p1', 100)).toBe(100);
    expect(take(ctx, 'p2', 'p4', 100, { betrayal: true })).toBe(100);
    while (s.phase === 'playing') s = playTurn(s);
    expect(s.effects).toHaveLength(1);
    s = ok(s, { type: 'endNegotiation' });
    expect(s.effects).toHaveLength(0);
  });

  it("King's Eye: a noble who looks at or takes from the protected player pays 100; ends at the King's next turn", () => {
    let s = played(atKingTurn({ hands: { p0: ['k-kings-eye'] } }), 'p0', 'k-kings-eye', {
      targets: ['p2'],
    });
    s = rig(turnOf(s, 'p1'), { hands: { p1: ['sub-rosa', 'meat-for-meat'] } });
    const looked = played({ ...s, forcedDice: [1] }, 'p1', 'sub-rosa', {
      option: 0,
      targets: ['p2'],
    });
    expect(gold(looked).p1).toBe(500);
    const took = played({ ...looked, forcedDice: [6, 1] }, 'p1', 'meat-for-meat', {
      targets: ['p2'],
    });
    expect(gold(took)).toMatchObject({ p1: 600, p2: 400 });
    let later = took;
    while (later.phase === 'playing') later = playTurn(later);
    expect(later.effects).toHaveLength(1);
    later = ok(later, { type: 'endNegotiation' });
    expect(later.effects).toHaveLength(0);
  });
});
