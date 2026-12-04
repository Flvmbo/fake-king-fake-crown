import { describe, expect, it } from 'vitest';
import { apply, getPlayer } from '../src';
import { discard, drawCards, refillHand } from '../src/flow';
import { ctxOf, newGame, ok, playFirst, playRound, playTurn } from './helpers';

describe('turn order', () => {
  it('starts with the King and alternates direction each round', () => {
    let s = newGame(5, 't', 'p2');
    const orders: string[][] = [];
    for (let r = 1; r <= 4; r++) {
      const res = playRound(s);
      orders.push(res.order);
      s = res.state;
      expect(s.phase).toBe('negotiation');
      if (r < 4) s = ok(s, { type: 'endNegotiation' });
    }
    expect(orders).toEqual([
      ['p2', 'p3', 'p4', 'p0', 'p1'],
      ['p2', 'p1', 'p0', 'p4', 'p3'],
      ['p2', 'p3', 'p4', 'p0', 'p1'],
      ['p2', 'p1', 'p0', 'p4', 'p3'],
    ]);
  });

  it('gives the King 3 plays and nobles 2', () => {
    let s = newGame(5);
    expect(s.playsRemaining).toBe(3);
    s = playTurn(s);
    expect(s.activePlayer).toBe('p1');
    expect(s.playsRemaining).toBe(2);
  });

  it('gives the King only 2 plays with 3 nobles', () => {
    expect(newGame(4).playsRemaining).toBe(2);
  });

  it('draws back up after the plays, ending the turn', () => {
    let s = newGame(5);
    s = playFirst(s);
    expect(getPlayer(s, 'p0').hand).toHaveLength(7);
    expect(s.activePlayer).toBe('p0');
    s = playFirst(s);
    s = playFirst(s);
    expect(getPlayer(s, 'p0').hand).toHaveLength(8);
    expect(s.activePlayer).toBe('p1');
    expect(getPlayer(s, 'p1').faceDown).toHaveLength(3);
  });
});

describe('phases and game end', () => {
  it('ends after the 4th negotiation phase with the King as winner', () => {
    let s = newGame(4, 'end', 'p1');
    for (let r = 1; r <= 4; r++) s = ok(playRound(s).state, { type: 'endNegotiation' });
    expect(s.phase).toBe('ended');
    expect(s.winner).toBe('p1');
    expect(apply(s, { type: 'endNegotiation' })).toEqual({ ok: false, error: 'The game is over' });
  });

  it('rejects invalid actions without changing state', () => {
    const s = newGame(5);
    const card = getPlayer(s, 'p1').hand[0] as string;
    const kingCard = getPlayer(s, 'p0').hand[0] as string;
    expect(apply(s, { type: 'playCard', playerId: 'p1', card }).ok).toBe(false);
    expect(apply(s, { type: 'playCard', playerId: 'p0', card }).ok).toBe(false);
    expect(apply(s, { type: 'playCard', playerId: 'zz', card: kingCard }).ok).toBe(false);
    expect(apply(s, { type: 'endNegotiation' }).ok).toBe(false);
    const neg = playRound(s).state;
    const anyCard = getPlayer(neg, 'p0').hand[0] as string;
    expect(apply(neg, { type: 'playCard', playerId: 'p0', card: anyCard }).ok).toBe(false);
  });

  it('never mutates the input state', () => {
    const s = newGame(5);
    const before = structuredClone(s);
    playFirst(s);
    expect(s).toEqual(before);
  });
});

describe('drawing and the hand floor', () => {
  it('reshuffles the discard pile when the draw pile is empty', () => {
    const ctx = ctxOf(newGame(5));
    const pile = ctx.state.decks.noble;
    pile.discard.push(...pile.draw.splice(0));
    const p1 = getPlayer(ctx.state, 'p1');
    expect(drawCards(ctx, 'p1', 3)).toBe(3);
    expect(p1.hand).toHaveLength(11);
    expect(ctx.events).toContainEqual({ type: 'deckReshuffled', deck: 'noble' });
    expect(pile.draw.length + pile.discard.length).toBe(74 - 4 * 8 - 3);
  });

  it('draws what it can when both piles are empty', () => {
    const ctx = ctxOf(newGame(5));
    ctx.state.decks.king.draw = ['k-anchor#1'];
    expect(drawCards(ctx, 'p0', 3)).toBe(1);
  });

  it('refills a hand to 8 after cards are lost', () => {
    const ctx = ctxOf(newGame(5));
    const p2 = getPlayer(ctx.state, 'p2');
    for (const c of p2.hand.splice(0, 3)) discard(ctx, c);
    refillHand(ctx, 'p2');
    expect(p2.hand).toHaveLength(8);
    refillHand(ctx, 'p2');
    expect(p2.hand).toHaveLength(8);
  });
});
