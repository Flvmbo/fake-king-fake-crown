// Random bots play full games with every real card: random choices, random answers,
// random timeouts and any-time actions. The engine's invariants are checked after every step.

import { describe, expect, it } from 'vitest';
import { GOLD_MAX, getKing } from '../src';
import type { GameState } from '../src';
import { seedState } from '../src/rng';
import type { Rng } from '../src/rng';
import { stepWithEvents } from './bot';
import { allCards, newGame } from './helpers';

function checkInvariants(s: GameState, kingSeat: number, totalCards: number): void {
  const cards = allCards(s);
  expect(cards).toHaveLength(totalCards);
  expect(new Set(cards).size).toBe(totalCards);
  expect(s.players.map((p) => p.seat)).toEqual(s.players.map((_, i) => i));
  expect(s.players.filter((p) => p.role === 'king')).toHaveLength(1);
  const king = getKing(s);
  expect(king.seat).toBe(kingSeat);
  for (const p of s.players) {
    expect(p.gold).toBeGreaterThanOrEqual(0);
    expect(p.gold).toBeLessThanOrEqual(GOLD_MAX);
    expect(p.gold % 100).toBe(0);
    // Mid-card, gold may have moved before the King check at the end of the card.
    if (p.role === 'noble' && !s.pending) expect(p.gold).toBeLessThanOrEqual(king.gold);
    for (const c of p.hand) expect(c.startsWith('k-')).toBe(p.role === 'king');
    if (s.negotiation) expect(s.negotiation.received[p.id] ?? 0).toBeLessThanOrEqual(400);
  }
  expect(s.negotiation !== null).toBe(s.phase === 'negotiation');
}

describe('random games with every card', () => {
  it('keep every invariant and always finish', () => {
    const seen = new Set<string>();
    let totalTrades = 0;
    for (let n = 4; n <= 8; n++) {
      for (let seed = 0; seed < 30; seed++) {
        const rng: Rng = { state: seedState(`${n}/${seed}`) };
        let s = newGame(n, `${n}-${seed}`, `p${seed % n}`);
        const kingSeat = getKing(s).seat;
        const total = allCards(s).length;
        let steps = 0;
        let trades = 0;
        while (s.phase !== 'ended') {
          expect(++steps).toBeLessThan(3000);
          const before = s;
          const r = stepWithEvents(s, rng);
          s = r.state;
          // Deals and bomb discards top hands back up (as far as the deck allows).
          for (const e of r.events) {
            if (e.type !== 'tradeCompleted' && e.type !== 'cardDiscarded') continue;
            const ids = e.type === 'cardDiscarded' ? [e.playerId] : [e.offer.from, e.offer.to];
            if (e.type === 'tradeCompleted') trades++;
            for (const id of ids) {
              const was = before.players.find((p) => p.id === id)?.hand.length ?? 0;
              const p = s.players.find((x) => x.id === id);
              const now = p?.hand.length ?? 0;
              const pile = p ? s.decks[p.role] : null;
              const dry = !pile || pile.draw.length + pile.discard.length === 0;
              if (!dry && !r.events.some((x) => x.type === 'kingChanged')) {
                expect(now).toBeGreaterThanOrEqual(Math.min(8, was));
              }
            }
          }
          if (before.decks.noble.discard.length < s.decks.noble.discard.length) {
            const top = s.decks.noble.discard.at(-1) as string;
            seen.add(top.split('#')[0] as string);
          }
          checkInvariants(s, kingSeat, total);
        }
        expect(s.winner).toBe(getKing(s).id);
        expect(s.round).toBe(4);
        totalTrades += trades;
      }
    }
    // The bots should have got most noble cards to resolve at some point.
    expect(seen.size).toBeGreaterThan(20);
    // And to make plenty of deals.
    expect(totalTrades).toBeGreaterThan(100);
    // Hundreds of whole games: a few seconds here, longer on a shared CI runner.
  }, 60_000);
});
