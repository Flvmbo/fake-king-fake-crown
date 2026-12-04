import { describe, expect, it } from 'vitest';
import { getKing, getPlayer } from '../src';
import { checkKingChange } from '../src/flow';
import { gainFromBank } from '../src/gold';
import { ctxOf, newGame, ok, playFirst, playRound, playTurn } from './helpers';

describe('changing the King', () => {
  it('crowns a noble with more gold, swapping seats, roles and hands', () => {
    const ctx = ctxOf(newGame(5, 'k', 'p0'));
    const kingHand = [...getPlayer(ctx.state, 'p0').hand];
    const p3Hand = [...getPlayer(ctx.state, 'p3').hand];
    gainFromBank(ctx, 'p3', 500);
    checkKingChange(ctx);

    const p0 = getPlayer(ctx.state, 'p0');
    const p3 = getPlayer(ctx.state, 'p3');
    expect(p3).toMatchObject({ role: 'king', seat: 0, gold: 1100, hand: kingHand });
    expect(p0).toMatchObject({ role: 'noble', seat: 3, gold: 1000, hand: p3Hand });
    expect(ctx.state.players.map((p) => p.seat)).toEqual([0, 1, 2, 3, 4]);
    expect(ctx.events).toContainEqual({ type: 'kingChanged', newKing: 'p3', oldKing: 'p0' });
  });

  it('does not crown on a tie', () => {
    const ctx = ctxOf(newGame(5));
    gainFromBank(ctx, 'p2', 400);
    checkKingChange(ctx);
    expect(getKing(ctx.state).id).toBe('p0');
  });

  it('settles simultaneous challengers by dice, the loser paying 100', () => {
    for (let seed = 0; seed < 25; seed++) {
      const ctx = ctxOf(newGame(6, seed));
      gainFromBank(ctx, 'p1', 500);
      gainFromBank(ctx, 'p2', 500);
      checkKingChange(ctx);
      const king = getKing(ctx.state);
      expect(['p1', 'p2']).toContain(king.id);
      const loser = getPlayer(ctx.state, king.id === 'p1' ? 'p2' : 'p1');
      expect(loser.gold).toBe(1000);
      expect(king.gold).toBe(1100);
      expect(ctx.events.filter((e) => e.type === 'diceRolled').length).toBeGreaterThanOrEqual(2);
    }
  });

  it('crowns the richest of several challengers without rolling', () => {
    const ctx = ctxOf(newGame(6, 'multi'));
    gainFromBank(ctx, 'p1', 300);
    gainFromBank(ctx, 'p2', 500);
    gainFromBank(ctx, 'p3', 100);
    checkKingChange(ctx);
    expect(getKing(ctx.state).id).toBe('p2');
    expect(ctx.events.some((e) => e.type === 'diceRolled')).toBe(false);
    expect(getPlayer(ctx.state, 'p1').gold).toBe(900);
    expect(getPlayer(ctx.state, 'p3').gold).toBe(700);
  });

  it('rolls only among the nobles tied for the most', () => {
    const ctx = ctxOf(newGame(6, 'multi'));
    for (const id of ['p1', 'p2', 'p3']) gainFromBank(ctx, id, 1000);
    gainFromBank(ctx, 'p4', 200);
    checkKingChange(ctx);
    const rollers = new Set(
      ctx.events.flatMap((e) => (e.type === 'diceRolled' ? [e.playerId] : [])),
    );
    expect([...rollers].sort()).toEqual(['p1', 'p2', 'p3']);
    expect(['p1', 'p2', 'p3']).toContain(getKing(ctx.state).id);
    expect(getKing(ctx.state).gold).toBe(1600);
    expect(getPlayer(ctx.state, 'p4').gold).toBe(800);
  });

  it('ends the turn of a noble who becomes King mid-turn and continues with the next seat', () => {
    let s = ok(playRound(newGame(5, 'mid', 'p0')).state, { type: 'endNegotiation' });
    // Round 2 runs counter-clockwise: p0, p4, p3, ...
    s = playTurn(s);
    s = playFirst(s);
    expect(s.activePlayer).toBe('p4');
    const ctx = ctxOf(s);
    gainFromBank(ctx, 'p4', 600);
    checkKingChange(ctx);
    expect(getKing(ctx.state).id).toBe('p4');
    expect(getPlayer(ctx.state, 'p0').seat).toBe(4);
    expect(ctx.state.activePlayer).toBe('p3');
    expect(getPlayer(ctx.state, 'p4').hand).toHaveLength(8);
    expect(getPlayer(ctx.state, 'p0').hand).toHaveLength(8);
  });
});
