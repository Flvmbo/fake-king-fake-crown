import { describe, expect, it } from 'vitest';
import { apply, getKing, getPlayer } from '../src';
import type { GameState } from '../src';
import { checkKingChange } from '../src/flow';
import { gainFromBank } from '../src/gold';
import {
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

function nextRound(s: GameState): GameState {
  let t = s;
  while (t.phase === 'playing') t = playTurn(t);
  return ok(t, { type: 'endNegotiation' });
}

describe('batch 5: lasting effects and bets', () => {
  describe('Bad Blood', () => {
    const start = () =>
      played(atNobleTurn({ hands: { p1: ['bad-blood'] } }), 'p1', 'bad-blood', {
        targets: ['p2', 'p3'],
      });

    it('pays its owner 200 at the start of every round until settled', () => {
      const s = nextRound(start());
      expect(gold(s).p1).toBe(800);
      expect(gold(nextRound(s)).p1).toBe(1000);
    });

    it('ends when one of the two pays the other 200, at any time', () => {
      const s = start();
      const id = s.effects[0]?.id as number;
      expect(apply(s, { type: 'settleBadBlood', playerId: 'p1', effectId: id }).ok).toBe(false);
      const settled = ok(s, { type: 'settleBadBlood', playerId: 'p3', effectId: id });
      expect(gold(settled)).toMatchObject({ p2: 800, p3: 400 });
      expect(settled.effects).toHaveLength(0);
      expect(gold(nextRound(settled)).p1).toBe(600);
    });
  });

  describe('Indebted', () => {
    const start = (roll: number) =>
      played(atNobleTurn({ hands: { p1: ['indebted'] }, dice: [roll] }), 'p1', 'indebted', {
        targets: ['p2'],
      });

    it('on 3–6 the debtor pays 100 at the start of every round', () => {
      expect(start(2).effects).toHaveLength(0);
      const s = nextRound(start(3));
      expect(gold(s)).toMatchObject({ p1: 700, p2: 500 });
    });

    it('another player can free the debtor by paying the creditor 200', () => {
      const s = start(6);
      const id = s.effects[0]?.id as number;
      expect(apply(s, { type: 'freeDebtor', playerId: 'p2', effectId: id }).ok).toBe(false);
      expect(apply(s, { type: 'freeDebtor', playerId: 'p1', effectId: id }).ok).toBe(false);
      const freed = ok(s, { type: 'freeDebtor', playerId: 'p4', effectId: id });
      expect(gold(freed)).toMatchObject({ p1: 800, p4: 400 });
      expect(freed.effects).toHaveLength(0);
    });

    it('debts are gone if the creditor becomes King', () => {
      const ctx = ctxOf(start(6));
      gainFromBank(ctx, 'p1', 600);
      checkKingChange(ctx);
      expect(getKing(ctx.state).id).toBe('p1');
      expect(ctx.state.effects).toHaveLength(0);
    });
  });

  describe('Hindsight', () => {
    const start = () =>
      played(atNobleTurn({ hands: { p1: ['hindsight'] } }), 'p1', 'hindsight', { targets: ['p3'] });

    it('stays in front of you; pays 300 when the noble plays Betrayal', () => {
      let s = start();
      expect(getPlayer(s, 'p1').front).toHaveLength(1);
      s = rig(turnOf(nextRound(s), 'p3'), { hands: { p3: ['betrayal'] }, gold: { p0: 2000 } });
      const after = played(s, 'p3', 'betrayal', { targets: ['p4'] });
      expect(gold(after).p1).toBe(900);
      expect(getPlayer(after, 'p1').front).toHaveLength(0);
    });

    it('loses 100 if it has not happened by the end of the next round', () => {
      const s = nextRound(start());
      expect(gold(s).p1).toBe(600);
      const lost = nextRound(s);
      expect(gold(lost).p1).toBe(500);
      expect(getPlayer(lost, 'p1').front).toHaveLength(0);
    });
  });

  describe('Scout', () => {
    const start = () =>
      played(atNobleTurn({ hands: { p1: ['scout'] } }), 'p1', 'scout', { targets: ['p3'] });

    it('pays 300 when the backed noble becomes King', () => {
      const ctx = ctxOf(start());
      gainFromBank(ctx, 'p3', 500);
      checkKingChange(ctx);
      expect(getKing(ctx.state).id).toBe('p3');
      expect(getPlayer(ctx.state, 'p1').gold).toBe(900);
    });

    it('loses 100 at the end of the next round otherwise', () => {
      expect(gold(nextRound(nextRound(start()))).p1).toBe(500);
    });
  });

  describe('Royal Bomb', () => {
    it('every noble, you included, loses 800; the King is spared', () => {
      const s = atNobleTurn({ hands: { p1: ['royal-bomb'] }, gold: { p2: 1000 } });
      expect(gold(played(s, 'p1', 'royal-bomb'))).toEqual({
        p0: 1000,
        p1: 0,
        p2: 200,
        p3: 0,
        p4: 0,
      });
    });

    it('is discarded if its holder becomes King', () => {
      const ctx = ctxOf(atNobleTurn({ hands: { p3: ['royal-bomb'] } }));
      gainFromBank(ctx, 'p3', 500);
      checkKingChange(ctx);
      expect(ctx.state.decks.noble.discard.some((c) => c.startsWith('royal-bomb#'))).toBe(true);
      expect(getPlayer(ctx.state, 'p0').hand).toHaveLength(8);
    });
  });

  describe('Helping Hand', () => {
    it('noble: draw 2, and as a first card gives 3 more plays', () => {
      const s = played(atNobleTurn({ hands: { p1: ['helping-hand'] } }), 'p1', 'helping-hand');
      expect(s.playsRemaining).toBe(3);
      expect(getPlayer(s, 'p1').hand).toHaveLength(9);
      const done = playTurn(s);
      expect(getPlayer(done, 'p1').hand).toHaveLength(8);
    });

    it('King: as a first card gives 4 more plays', () => {
      const s = played(atKingTurn({ hands: { p0: ['k-helping-hand'] } }), 'p0', 'k-helping-hand');
      expect(s.playsRemaining).toBe(4);
    });

    it('only one per turn', () => {
      const s = played(
        atNobleTurn({ hands: { p1: ['helping-hand', 'helping-hand'] } }),
        'p1',
        'helping-hand',
      );
      expect(play(s, 'p1', 'helping-hand').ok).toBe(false);
    });
  });
});
