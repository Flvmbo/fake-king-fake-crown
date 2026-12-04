import { describe, expect, it } from 'vitest';
import { apply, getPlayer, viewFor } from '../src';
import { newGame, ok, playRound, rig, turnOf } from './helpers';

describe('turn timeout', () => {
  it("places the active player's remaining plays face down and passes the turn", () => {
    const s = newGame(5, 'cards', 'p0');
    const king = getPlayer(s, 'p0');
    expect(s.activePlayer).toBe('p0');
    const r = apply(s, { type: 'turnTimeout' });
    if (!r.ok) throw new Error(r.error);
    expect(r.events[0]).toEqual({ type: 'turnTimedOut', playerId: 'p0' });
    expect(r.state.activePlayer).not.toBe('p0');
    // The King's 3 cards went face down in front of a noble; the hand was refilled.
    const placed = r.state.players.flatMap((p) => p.faceDown).filter((f) => f.placedBy === 'p0');
    expect(placed).toHaveLength(3);
    expect(getPlayer(r.state, 'p0').hand).toHaveLength(king.hand.length);
  });

  it('never places the Royal Bomb, and skips the turn if nothing else is left', () => {
    let s = turnOf(newGame(5, 'cards', 'p0'), 'p1');
    s = rig(s, { hands: { p1: ['royal-bomb'] } });
    const r = ok(s, { type: 'turnTimeout' });
    expect(getPlayer(r, 'p1').faceDown.some((f) => f.card.startsWith('royal-bomb'))).toBe(false);
    expect(getPlayer(r, 'p1').hand.some((c) => c.startsWith('royal-bomb'))).toBe(true);
    expect(r.activePlayer).not.toBe('p1');
  });

  it('only applies during a turn', () => {
    const s = playRound(newGame(5, 'cards', 'p0')).state;
    expect(apply(s, { type: 'turnTimeout' })).toMatchObject({ ok: false });
  });
});

describe('timeline', () => {
  it('notes the start, every turn, and new Kings, with everyone’s gold', () => {
    const s = newGame(4, 'cards', 'p0');
    expect(s.timeline.map((t) => t.kind)).toEqual(['start', 'turn']);
    expect(s.timeline[0]).toMatchObject({ king: 'p0', gold: { p0: 1000, p1: 600 } });
    const after = playRound(s).state;
    expect(after.timeline.filter((t) => t.kind === 'turn')).toHaveLength(4);
    expect(viewFor(after, 'p1').timeline).toEqual(after.timeline);
  });

  it('ends with the final standings', () => {
    let s = newGame(4, 'cards', 'p0');
    for (let round = 1; round <= 4; round++) {
      s = playRound(s).state;
      s = ok(s, { type: 'endNegotiation' });
    }
    expect(s.phase).toBe('ended');
    expect(s.timeline.at(-1)).toMatchObject({ kind: 'end', king: s.winner });
  });
});
