// Turn, round and phase transitions; dice; changing the King.

import { onCrown, onRoundEnd, onRoundStart, onTurnEnd, onTurnStart } from './effects';
import { loseToBank } from './gold';
import { startNegotiation } from './negotiation';
import { discard, drawCards, refillHand } from './piles';
import { rollD6 } from './rng';
import { GOLD_STEP, ROUNDS, directionOf, playsPerTurn } from './rules';
import { cardIdOf, getKing, getPlayer, nobles, playerAtSeat, withRng } from './state';
import type { Ctx, PlayerId, TimelinePoint } from './types';

export { discard, drawCards, refillHand } from './piles';

// ---------------------------------------------------------------------------------------
// Timeline

/** Notes everyone's gold and the King, for the recap. */
export function mark(ctx: Ctx, kind: TimelinePoint['kind'], playerId: PlayerId | null): void {
  const s = ctx.state;
  s.timeline.push({
    kind,
    round: s.round,
    playerId,
    king: getKing(s).id,
    gold: Object.fromEntries(s.players.map((p) => [p.id, p.gold])),
  });
}

// ---------------------------------------------------------------------------------------
// Dice

export function roll(ctx: Ctx, playerId: PlayerId, reason: string): number {
  ctx.beforeDice ??= { state: structuredClone(ctx.state), events: ctx.events.length };
  const forced = ctx.state.forcedDice?.shift();
  const value = forced ?? withRng(ctx, rollD6);
  ctx.events.push({ type: 'diceRolled', playerId, value, reason });
  return value;
}

/** Two players roll until they differ. Returns [a's roll, b's roll]. */
export function rollOff(ctx: Ctx, a: PlayerId, b: PlayerId, reason: string): [number, number] {
  for (;;) {
    const ra = roll(ctx, a, reason);
    const rb = roll(ctx, b, reason);
    if (ra !== rb) return [ra, rb];
  }
}

// ---------------------------------------------------------------------------------------
// Changing the King

/**
 * A noble with more gold than the King becomes King (ties don't count). Run this after
 * every effect that changes gold. If several nobles overtake the King at the same moment,
 * the richest of them is crowned. Only nobles tied for the most roll: the lowest roller
 * (re-rolling ties among the lowest) loses 100, and the check runs again.
 */
export function checkKingChange(ctx: Ctx): void {
  for (;;) {
    const kingGold = getKing(ctx.state).gold;
    const challengers = nobles(ctx.state).filter((p) => p.gold > kingGold);
    if (challengers.length === 0) return;
    const most = Math.max(...challengers.map((p) => p.gold));
    const richest = challengers.filter((p) => p.gold === most);
    const [only] = richest;
    if (richest.length === 1 && only) {
      // Crowning can pay out (Scout bets), so check again afterwards.
      crown(ctx, only.id);
      continue;
    }
    let rolling = richest.map((p) => p.id);
    while (rolling.length > 1) {
      const rolls = rolling.map((id) => ({ id, value: roll(ctx, id, 'simultaneous King') }));
      const low = Math.min(...rolls.map((r) => r.value));
      rolling = rolls.filter((r) => r.value === low).map((r) => r.id);
    }
    loseToBank(ctx, rolling[0] as PlayerId, GOLD_STEP);
  }
}

/**
 * Makes a noble the King: the new and old King swap seats, roles and hands (as they are).
 * A Royal Bomb the new King holds is discarded first. If either was taking their turn,
 * that turn ends and play continues with the next seat.
 */
export function crown(ctx: Ctx, newKingId: PlayerId): void {
  const s = ctx.state;
  const newKing = getPlayer(s, newKingId);
  const oldKing = getKing(s);
  if (newKing === oldKing) return;

  const bombs = newKing.hand.filter((c) => cardIdOf(c) === 'royal-bomb');
  newKing.hand = newKing.hand.filter((c) => cardIdOf(c) !== 'royal-bomb');
  for (const b of bombs) discard(ctx, b);

  [newKing.seat, oldKing.seat] = [oldKing.seat, newKing.seat];
  [newKing.role, oldKing.role] = [oldKing.role, newKing.role];
  [newKing.hand, oldKing.hand] = [oldKing.hand, newKing.hand];
  s.players.sort((a, b) => a.seat - b.seat);
  ctx.events.push({ type: 'kingChanged', newKing: newKing.id, oldKing: oldKing.id });
  onCrown(ctx, newKing.id);
  mark(ctx, 'king', newKing.id);
  if (bombs.length > 0) refillHand(ctx, oldKing.id);

  if (s.phase === 'playing' && (s.activePlayer === newKing.id || s.activePlayer === oldKing.id)) {
    // The interrupted turn's remaining plays and draws are dropped; both hands are
    // topped up to the floor instead.
    refillHand(ctx, newKing.id);
    refillHand(ctx, oldKing.id);
    advanceTurn(ctx);
  }
}

// ---------------------------------------------------------------------------------------
// Turns, rounds, phases

function startTurn(ctx: Ctx): void {
  const s = ctx.state;
  const step = s.direction === 'clockwise' ? 1 : -1;
  const p = playerAtSeat(s, s.roundStartSeat + step * s.turnIndex);
  const plays = playsPerTurn(p.role, nobles(s).length);
  s.activePlayer = p.id;
  s.playsRemaining = plays;
  s.drawsOwed = plays;
  s.helpingHandUsed = false;
  ctx.events.push({ type: 'turnStarted', playerId: p.id, plays });
  mark(ctx, 'turn', p.id);
  onTurnStart(ctx, p.id);
}

/** Ends the active player's turn and starts the next one, or the negotiation phase. */
export function advanceTurn(ctx: Ctx): void {
  const s = ctx.state;
  if (s.activePlayer) onTurnEnd(ctx, s.activePlayer);
  s.turnIndex++;
  s.playsRemaining = 0;
  s.drawsOwed = 0;
  if (s.turnIndex >= s.players.length) {
    s.activePlayer = null;
    s.phase = 'negotiation';
    startNegotiation(s);
    ctx.events.push({ type: 'phaseChanged', phase: 'negotiation', round: s.round });
    return;
  }
  startTurn(ctx);
}

/** Called after each play. When the active player is out of plays, they draw and the turn passes. */
export function afterPlay(ctx: Ctx, playerId: PlayerId): void {
  const s = ctx.state;
  // The play may have changed the King and already ended this turn.
  if (s.phase !== 'playing' || s.activePlayer !== playerId) return;
  if (s.playsRemaining > 0) return;
  drawCards(ctx, playerId, s.drawsOwed);
  advanceTurn(ctx);
}

/** Starts a round's playing phase, beginning with the King. */
export function startRound(ctx: Ctx, round: number): void {
  const s = ctx.state;
  s.round = round;
  s.direction = directionOf(round);
  s.phase = 'playing';
  s.activePlayer = null;
  s.turnIndex = 0;
  ctx.events.push({ type: 'roundStarted', round, direction: s.direction });
  ctx.events.push({ type: 'phaseChanged', phase: 'playing', round });
  onRoundStart(ctx);
  checkKingChange(ctx);
  s.roundStartSeat = getKing(s).seat;
  startTurn(ctx);
}

/** Ends the negotiation phase: on to the next round, or the end of the game after round 4. */
export function endNegotiation(ctx: Ctx): void {
  const s = ctx.state;
  const final = s.round >= ROUNDS;
  s.negotiation = null;
  onRoundEnd(ctx, s.round, final);
  checkKingChange(ctx);
  if (final) {
    s.phase = 'ended';
    s.winner = getKing(s).id;
    mark(ctx, 'end', null);
    ctx.events.push({ type: 'phaseChanged', phase: 'ended', round: s.round });
    ctx.events.push({ type: 'gameEnded', winner: s.winner });
    return;
  }
  startRound(ctx, s.round + 1);
}
