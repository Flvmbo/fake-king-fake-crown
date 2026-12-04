// A random bot: picks a random (likely legal) action, retrying until one is accepted.
// Used by the fuzz and redaction tests.

import { apply, getPlayer } from '../src';
import type { Action, ApplyResult, GameState } from '../src';
import { int } from '../src/rng';
import type { Rng } from '../src/rng';

export function pick<T>(rng: Rng, items: readonly T[]): T {
  return items[int(rng, 0, items.length - 1)] as T;
}

/** A random action that is likely (not certain) to be legal. */
function randomAction(s: GameState, rng: Rng): Action {
  const ids = s.players.map((p) => p.id);
  const pending = s.pending;
  if (pending) {
    if (int(rng, 1, 10) === 1) return { type: 'promptTimeout' };
    const waiting = Object.keys(pending.prompt.choices).filter(
      (id) => !(id in pending.prompt.answers),
    );
    const who = pick(rng, waiting);
    return {
      type: 'answerPrompt',
      playerId: who,
      answer: pick(rng, pending.prompt.choices[who] as string[]),
    };
  }
  if (s.effects.length > 0 && int(rng, 1, 15) === 1) {
    const e = pick(rng, s.effects);
    const type = e.kind === 'badBlood' ? 'settleBadBlood' : 'freeDebtor';
    return { type, playerId: pick(rng, ids), effectId: e.id };
  }
  if (s.phase === 'negotiation') return negotiationAction(s, rng);
  if (int(rng, 1, 40) === 1) return { type: 'turnTimeout' };
  const me = getPlayer(s, s.activePlayer as string);
  return {
    type: 'playCard',
    playerId: me.id,
    card: pick(rng, me.hand),
    faceDown: int(rng, 1, 8) === 1,
    option: pick(rng, [0, 1] as const),
    targets: [pick(rng, ids), pick(rng, ids)].slice(0, int(rng, 1, 2)),
    amount: 100 * int(rng, 1, 3),
    slot: int(rng, 0, 2),
  };
}

/** Random deals: offers, answers, withdrawals, the odd bomb discard, and an end. */
function negotiationAction(s: GameState, rng: Rng): Action {
  const ids = s.players.map((p) => p.id);
  const offers = s.negotiation?.offers ?? [];
  const roll = int(rng, 1, 10);
  if (roll === 1) return { type: 'endNegotiation' };
  if (roll <= 4 && offers.length > 0) {
    const o = pick(rng, offers);
    const hand = getPlayer(s, o.to).hand;
    return {
      type: 'answerTrade',
      playerId: o.to,
      offerId: o.id,
      accept: int(rng, 1, 4) > 1,
      card: pick(rng, hand),
      discard: pick(rng, hand),
    };
  }
  if (roll === 5 && offers.length > 0) {
    const o = pick(rng, offers);
    return { type: 'cancelTrade', playerId: o.from, offerId: o.id };
  }
  if (roll === 6) {
    const holder = s.players.find((p) => p.hand.some((c) => c.startsWith('royal-bomb#')));
    if (holder) {
      const bomb = holder.hand.find((c) => c.startsWith('royal-bomb#')) as string;
      return { type: 'discardBomb', playerId: holder.id, card: bomb };
    }
  }
  const from = getPlayer(s, pick(rng, ids));
  const swap = int(rng, 1, 3) === 1;
  return {
    type: 'offerTrade',
    playerId: from.id,
    to: pick(rng, ids),
    give: {
      gold: 100 * int(rng, 0, 4),
      card: swap ? pick(rng, from.hand) : null,
      discard: int(rng, 1, 5) === 1 ? pick(rng, from.hand) : null,
    },
    ask: { gold: 100 * int(rng, 0, 4), card: swap, discard: int(rng, 1, 5) === 1 },
  };
}

/** Always legal while it's someone's turn and nothing is pending. */
function faceDownPlay(s: GameState): Action {
  const me = getPlayer(s, s.activePlayer as string);
  const card = me.hand.find((c) => !c.startsWith('royal-bomb')) as string;
  const noble = s.players.find((p) => p.role === 'noble')?.id as string;
  return { type: 'playCard', playerId: me.id, card, faceDown: true, targets: [noble] };
}

export function stepWithEvents(s: GameState, rng: Rng): Extract<ApplyResult, { ok: true }> {
  for (let attempt = 0; attempt < 40; attempt++) {
    const r = apply(s, randomAction(s, rng));
    if (r.ok) return r;
  }
  const r = apply(s, s.phase === 'negotiation' ? { type: 'endNegotiation' } : faceDownPlay(s));
  if (!r.ok) throw new Error(`Bot stuck: ${r.error}`);
  return r;
}

export function step(s: GameState, rng: Rng): GameState {
  return stepWithEvents(s, rng).state;
}
