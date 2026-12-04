import { describe, expect, it } from 'vitest';
import { createGame, getKing } from '../src';
import { allCards, names, newGame } from './helpers';

describe('createGame', () => {
  it('deals character cards, gold and hands', () => {
    const s = newGame(5);
    expect(s.players.map((p) => p.role)).toEqual(['king', 'noble', 'noble', 'noble', 'noble']);
    expect(s.players.map((p) => p.gold)).toEqual([1000, 600, 600, 600, 600]);
    for (const p of s.players) expect(p.hand).toHaveLength(8);
    expect(s.decks.noble.draw).toHaveLength(74 - 4 * 8);
    expect(s.decks.king.draw).toHaveLength(25 - 8);
  });

  it('deals King cards only to the King and Noble cards only to nobles', () => {
    const s = newGame(8);
    for (const p of s.players) {
      for (const c of p.hand) expect(c.startsWith('k-')).toBe(p.role === 'king');
    }
  });

  it('gives every physical card a unique uid', () => {
    const cards = allCards(newGame(6));
    expect(cards).toHaveLength(99);
    expect(new Set(cards).size).toBe(99);
  });

  it('starts round 1 clockwise with the King to play 3', () => {
    const s = newGame(5, 'x', 'p2');
    expect(s).toMatchObject({
      round: 1,
      direction: 'clockwise',
      phase: 'playing',
      activePlayer: 'p2',
      playsRemaining: 3,
    });
  });

  it('picks a seeded random King when none is given', () => {
    const a = createGame({ players: names(6), seed: 42 }).state;
    const b = createGame({ players: names(6), seed: 42 }).state;
    expect(getKing(a).id).toBe(getKing(b).id);
    expect(a).toEqual(b);
  });

  it('rejects bad player counts and duplicate ids', () => {
    expect(() => createGame({ players: names(3), seed: 1 })).toThrow();
    expect(() => createGame({ players: names(9), seed: 1 })).toThrow();
    const dup = [...names(3), { id: 'p0', name: 'again' }];
    expect(() => createGame({ players: dup, seed: 1 })).toThrow();
    expect(() => createGame({ players: names(4), seed: 1, kingId: 'nobody' })).toThrow();
  });
});
