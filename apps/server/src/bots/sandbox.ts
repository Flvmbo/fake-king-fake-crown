// The cunning bot's sandbox: a copy of the game as the bot could imagine it, a way to play a
// move out on that copy, and a score for where it leaves the bot.
//
// The server knows everything (every hand, every face-down card, the dice seed). A bot that
// simply tried moves on the real game would be cheating, so each trial runs on a copy where
// everything the bot can't see is shuffled and the dice are reseeded.

import { apply, cardIdOf, getKing, getPlayer } from '@fkfc/engine';
import type { Action, GameState, PlayerId } from '@fkfc/engine';
import { botAction } from './easy';

export type Rand = () => number;

const shuffleInPlace = <T>(items: T[], rand: Rand): T[] => {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [items[i], items[j]] = [items[j] as T, items[i] as T];
  }
  return items;
};

const isKingCard = (uid: string) => uid.startsWith('k-');

/**
 * A copy of the game as `me` might imagine it. Everything `me` can't see is shuffled within
 * its own deck: other players' hands (each keeps its size), face-down cards someone else
 * placed (each slot stays where it is), and both draw piles. Public things (gold, discards,
 * cards kept face up, effects) and the bot's own hand and placements are untouched. The dice
 * are reseeded, and the timeline (only used for the recap) is cut short to keep copies cheap.
 * `pinned` cards are ones the bot has been shown, e.g. a card offered to it in a deal.
 */
export function determinize(
  s: GameState,
  me: PlayerId,
  rand: Rand,
  pinned: ReadonlySet<string> = new Set(),
): GameState {
  const c = structuredClone(s);
  c.rng = Math.floor(rand() * 2 ** 32) >>> 0;
  delete c.forcedDice;
  c.timeline = c.timeline.slice(-1);

  // Hidden slots, grouped by deck (the back of a card shows which deck it is from).
  type Slot = { get: () => string; set: (v: string) => void };
  const slots: Record<'king' | 'noble', Slot[]> = { king: [], noble: [] };
  const add = (uid: string, slot: Slot) => {
    // Cards the bot has been shown (named in a deal it can see) stay where they are.
    if (!pinned.has(uid)) slots[isKingCard(uid) ? 'king' : 'noble'].push(slot);
  };

  for (const p of c.players) {
    if (p.id !== me) {
      p.hand.forEach((uid, i) => add(uid, { get: () => p.hand[i]!, set: (v) => (p.hand[i] = v) }));
    }
    for (const fd of p.faceDown) {
      if (fd.placedBy === me) continue;
      add(fd.card, { get: () => fd.card, set: (v) => (fd.card = v) });
    }
  }
  for (const deck of ['king', 'noble'] as const) {
    const draw = c.decks[deck].draw;
    draw.forEach((uid, i) => add(uid, { get: () => draw[i]!, set: (v) => (draw[i] = v) }));
  }
  for (const group of Object.values(slots)) {
    const cards = shuffleInPlace(
      group.map((x) => x.get()),
      rand,
    );
    group.forEach((slot, i) => slot.set(cards[i]!));
  }
  return c;
}

/**
 * Applies `action`, then lets the table answer any question it raises (with the easy bot's
 * answers) until nothing is pending. Returns null if the action isn't legal.
 */
export function playOut(s: GameState, action: Action, rand: Rand, maxSteps = 24): GameState | null {
  const r = apply(s, action);
  if (!r.ok) return null;
  let state = r.state;
  for (let step = 0; step < maxSteps && state.pending && state.phase !== 'ended'; step++) {
    const p = state.pending!.prompt;
    const waiting = Object.keys(p.choices).filter((id) => !(id in p.answers));
    const who = waiting[0];
    const next: Action | null = who ? botAction(state, who, rand) : null;
    const res = apply(state, next ?? { type: 'promptTimeout' });
    if (!res.ok) {
      const timeout = apply(state, { type: 'promptTimeout' });
      if (!timeout.ok) break;
      state = timeout.state;
    } else state = res.state;
  }
  return state;
}

/** What a card in hand is worth keeping, in gold, roughly. Most cards are about even. */
const HOLD_VALUE: Record<string, number> = {
  knight: 140,
  'k-knight': 90,
  'divine-right': 160,
  'peoples-champion': 160,
  'betray-the-king': 130,
  'king-maker': 70,
  'helping-hand': 90,
  'k-helping-hand': 90,
  'royal-bomb': 0,
};
export const holdValue = (uid: string) => HOLD_VALUE[cardIdOf(uid)] ?? 50;
const KNIGHTS = new Set(['knight', 'k-knight']);

/** How much each round's crown counts, against plain gold. Round 4's King wins. */
const CROWN_WEIGHT = [0, 0.6, 0.9, 1.3, 2.2];

/**
 * Gold each player can expect from lasting effects in the rounds still to come: Bad Blood
 * pays its owner 200 a round, Indebted makes the debtor pay the creditor 100 a round.
 */
function projectedGold(s: GameState): Map<PlayerId, number> {
  const gold = new Map(s.players.map((p) => [p.id, p.gold]));
  const roundsLeft = Math.max(0, 4 - s.round);
  const k = 0.8 * roundsLeft;
  for (const e of s.effects) {
    if (e.kind === 'badBlood') gold.set(e.owner, (gold.get(e.owner) ?? 0) + 200 * k);
    if (e.kind === 'indebted') {
      gold.set(e.creditor, (gold.get(e.creditor) ?? 0) + 100 * k);
      gold.set(e.debtor, (gold.get(e.debtor) ?? 0) - 100 * k);
    }
  }
  return gold;
}

/**
 * How good this position is for `me`, in rough gold. Whoever is King at the end of round 4
 * wins, so the score is mostly about the crown: a King wants a wide lead over the richest
 * noble; a noble wants to close the gap to the King and to be the richest noble when it
 * closes. The crown counts for more as the game goes on. Cards in hand add a little.
 */
export function score(s: GameState, me: PlayerId): number {
  if (s.phase === 'ended') return s.winner === me ? 100_000 : -100_000;
  const gold = projectedGold(s);
  const g = (id: PlayerId) => gold.get(id) ?? 0;
  const king = getKing(s);
  const self = getPlayer(s, me);
  const nobles = s.players.filter((p) => p.role === 'noble');
  const w = CROWN_WEIGHT[s.round] ?? 1;

  let lead: number;
  if (self.role === 'king') {
    const richest = Math.max(...nobles.map((p) => g(p.id)));
    lead = 300 + Math.min(900, g(me) - richest);
  } else {
    const rival = Math.max(0, ...nobles.filter((p) => p.id !== me).map((p) => g(p.id)));
    lead = Math.max(-900, g(me) - g(king.id)) - 0.5 * Math.max(0, rival - g(me));
  }
  const hand = self.hand.reduce((sum, uid) => sum + holdValue(uid), 0);
  // A real Knight face down in front of you guards against a Betrayal.
  const guards = self.faceDown.filter((f) => KNIGHTS.has(cardIdOf(f.card))).length;
  return w * lead + 0.3 * g(me) + 0.4 * hand + 60 * Math.min(2, guards);
}
