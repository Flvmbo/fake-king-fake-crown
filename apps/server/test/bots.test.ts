// The cunning bot: it imagines only what it could know, and it beats the easy bot.

import { createGame } from '@fkfc/engine';
import type { BotSkill, GameState } from '@fkfc/engine';
import { describe, expect, it } from 'vitest';
import { banterFor } from '../src/bots/banter';
import { cunningMoves } from '../src/bots/cunning';
import { determinize } from '../src/bots/sandbox';
import { playGame } from './arena';

const players = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `P${i}` }));

function game(): GameState {
  const s = createGame({ players: players(5), seed: 'bots', kingId: 'p0' }).state;
  // Some face-down cards: one the bot (p1) placed, one someone else placed in front of it.
  const p1 = s.players[1]!;
  const p2 = s.players[2]!;
  p1.faceDown.push({ card: p1.hand.pop()!, placedBy: 'p1' });
  p1.faceDown.push({ card: p2.hand.pop()!, placedBy: 'p2' });
  s.forcedDice = [6, 6, 6];
  return s;
}

describe('the imagined game', () => {
  it('shuffles only what the bot cannot see, within each deck', () => {
    const s = game();
    let moved = 0;
    for (let k = 0; k < 20; k++) {
      let seed = k + 1;
      const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
      const c = determinize(s, 'p1', rand);
      // The bot's own hand and placements, gold, discards and kept cards are untouched.
      expect(c.players[1]!.hand).toEqual(s.players[1]!.hand);
      expect(c.players[1]!.faceDown[0]).toEqual(s.players[1]!.faceDown[0]);
      expect(c.players.map((p) => p.gold)).toEqual(s.players.map((p) => p.gold));
      expect(c.decks.noble.discard).toEqual(s.decks.noble.discard);
      expect(c.forcedDice).toBeUndefined();
      // Every other hand keeps its size, and no card is lost or made up.
      expect(c.players.map((p) => p.hand.length)).toEqual(s.players.map((p) => p.hand.length));
      const all = (x: GameState) =>
        [
          ...x.players.flatMap((p) => [...p.hand, ...p.faceDown.map((f) => f.card)]),
          ...x.decks.noble.draw,
          ...x.decks.king.draw,
        ].sort();
      expect(all(c)).toEqual(all(s));
      // The King's hand stays King's cards; nobles' hands stay noble cards.
      expect(c.players[0]!.hand.every((u) => u.startsWith('k-'))).toBe(true);
      expect(c.players.slice(1).every((p) => p.hand.every((u) => !u.startsWith('k-')))).toBe(true);
      if (c.players[2]!.hand.join() !== s.players[2]!.hand.join()) moved++;
    }
    expect(moved).toBeGreaterThan(15);
  });

  it('keeps cards the bot has been shown where they are', () => {
    const s = game();
    const shown = s.players[3]!.hand[0]!;
    for (let k = 0; k < 10; k++) {
      const c = determinize(s, 'p1', Math.random, new Set([shown]));
      expect(c.players[3]!.hand[0]).toBe(shown);
    }
  });
});

describe('cunning bots', () => {
  it('always have a move on their turn, and think quickly', () => {
    const s = game();
    const t0 = performance.now();
    const moves = cunningMoves(s, 'p0');
    expect(performance.now() - t0).toBeLessThan(500);
    expect(moves.length).toBeGreaterThan(1);
    expect(moves.at(-1)).toEqual({ type: 'turnTimeout' });
  });

  it('beat easy bots well beyond their fair share', () => {
    let wins = 0;
    const games = 40;
    for (let g = 0; g < games; g++) {
      const seat = g % 4;
      const skills = [0, 1, 2, 3].map((i): BotSkill => (i === seat ? 'cunning' : 'easy'));
      // A generous budget, so slow machines think the same moves (the results stay seeded).
      if (playGame(skills, 5000 + g, { budgetMs: 2000, samples: 6 }).winner === `p${seat}`) wins++;
    }
    // A fair share would be 10 of 40.
    expect(wins).toBeGreaterThanOrEqual(16);
  }, 60_000);
});

describe('banter', () => {
  it('has bots speak up when crowned, deposed or turned down', () => {
    const offer = {
      id: 1,
      from: 'b1',
      to: 'p1',
      give: { gold: 100, card: null, discard: null },
      ask: { gold: 0, card: true, discard: false },
    };
    const said = banterFor(
      [
        { type: 'kingChanged', newKing: 'b1', oldKing: 'b2' },
        { type: 'tradeEnded', offer, reason: 'declined' },
        { type: 'kingChanged', newKing: 'p1', oldKing: 'p2' },
      ],
      (id) => id.startsWith('b'),
    );
    // One line per bot, never for people.
    expect(said.map(([id]) => id)).toEqual(['b1', 'b2']);
    for (const [, line] of said) expect(line.length).toBeGreaterThan(3);
  });
});
