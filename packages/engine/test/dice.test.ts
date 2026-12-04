import { describe, expect, it } from 'vitest';
import { cardIdOf, getPlayer } from '../src';
import { atNobleTurn, gold, play } from './helpers';

describe('the game as it was before the first roll', () => {
  it('is returned with the events that came before the dice', () => {
    const s = atNobleTurn({ hands: { p1: ['icarus'] } });
    const r = play({ ...s, forcedDice: [4] }, 'p1', 'icarus');
    if (!r.ok) throw new Error(r.error);
    const before = r.beforeDice;
    expect(before).toBeDefined();
    // The card has been played, but nobody has paid yet.
    expect(gold(before!.state)).toEqual(gold(s));
    expect(getPlayer(before!.state, 'p1').hand.some((c) => cardIdOf(c) === 'icarus')).toBe(false);
    const early = r.events.slice(0, before!.events);
    expect(early.some((e) => e.type === 'diceRolled' || e.type === 'goldChanged')).toBe(false);
    expect(r.events[before!.events]?.type).toBe('diceRolled');
  });

  it('is absent when nothing was rolled', () => {
    const s = atNobleTurn({ hands: { p1: ['beggars-blessing'] } });
    const r = play(s, 'p1', 'beggars-blessing');
    expect(r.ok && r.beforeDice).toBeFalsy();
  });
});
