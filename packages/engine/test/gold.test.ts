import { describe, expect, it } from 'vitest';
import { getPlayer } from '../src';
import { gainFromBank, loseToBank, transfer } from '../src/gold';
import { ctxOf, newGame } from './helpers';

describe('gold', () => {
  it('clamps at 0 and 2000', () => {
    const ctx = ctxOf(newGame(5));
    expect(loseToBank(ctx, 'p1', 800)).toBe(600);
    expect(getPlayer(ctx.state, 'p1').gold).toBe(0);
    expect(gainFromBank(ctx, 'p0', 1500)).toBe(1000);
    expect(getPlayer(ctx.state, 'p0').gold).toBe(2000);
  });

  it('only moves in steps of 100', () => {
    const ctx = ctxOf(newGame(5));
    expect(() => gainFromBank(ctx, 'p1', 50)).toThrow();
    expect(() => loseToBank(ctx, 'p1', 150)).toThrow();
  });

  it('transfers only what the payer has', () => {
    const ctx = ctxOf(newGame(5));
    getPlayer(ctx.state, 'p1').gold = 100;
    expect(transfer(ctx, 'p1', 'p2', 300)).toBe(100);
    expect(getPlayer(ctx.state, 'p1').gold).toBe(0);
    expect(getPlayer(ctx.state, 'p2').gold).toBe(700);
  });

  it('records gold changes as events', () => {
    const ctx = ctxOf(newGame(5));
    transfer(ctx, 'p1', 'p2', 200);
    expect(ctx.events).toEqual([
      { type: 'goldChanged', playerId: 'p1', from: 600, to: 400 },
      { type: 'goldChanged', playerId: 'p2', from: 600, to: 800 },
    ]);
  });
});
