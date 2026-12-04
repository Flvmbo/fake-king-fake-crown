// Moving physical cards between decks, hands, discards and the table.

import { CARD_BY_ID } from './cards/catalogue';
import type { Deck } from './cards/catalogue';
import { shuffle } from './rng';
import { HAND_SIZE } from './rules';
import { cardIdOf, getPlayer, withRng } from './state';
import type { CardUid, Ctx, PlayerId } from './types';

export function deckOf(card: CardUid): Deck {
  const def = CARD_BY_ID.get(cardIdOf(card));
  if (!def) throw new Error(`Unknown card ${card}`);
  return def.deck;
}

/** Puts a card on its own deck's discard pile (King cards always go back to the King deck). */
export function discard(ctx: Ctx, card: CardUid): void {
  ctx.state.decks[deckOf(card)].discard.push(card);
}

/** Takes a specific card back off its discard pile (for cards that stay in front of a player). */
export function takeFromDiscard(ctx: Ctx, card: CardUid): void {
  const pile = ctx.state.decks[deckOf(card)].discard;
  const i = pile.lastIndexOf(card);
  if (i === -1) throw new Error(`${card} is not on the discard pile`);
  pile.splice(i, 1);
}

/** Removes a card from a player's hand. Returns false if they don't hold it. */
export function removeFromHand(ctx: Ctx, playerId: PlayerId, card: CardUid): boolean {
  const hand = getPlayer(ctx.state, playerId).hand;
  const i = hand.indexOf(card);
  if (i === -1) return false;
  hand.splice(i, 1);
  return true;
}

/**
 * Draws up to `count` cards for a player from the deck matching their role. When the draw
 * pile runs out, the discard pile is shuffled back in. Returns the number actually drawn,
 * which is lower only if both piles are empty.
 */
export function drawCards(ctx: Ctx, playerId: PlayerId, count: number): number {
  const p = getPlayer(ctx.state, playerId);
  const deck: Deck = p.role;
  const pile = ctx.state.decks[deck];
  let drawn = 0;
  for (let i = 0; i < count; i++) {
    if (pile.draw.length === 0) {
      if (pile.discard.length === 0) break;
      pile.draw = withRng(ctx, (rng) => shuffle(rng, pile.discard));
      pile.discard = [];
      ctx.events.push({ type: 'deckReshuffled', deck });
    }
    p.hand.push(pile.draw.pop() as CardUid);
    drawn++;
  }
  if (drawn > 0) ctx.events.push({ type: 'cardsDrawn', playerId, count: drawn });
  return drawn;
}

/** Hand floor: tops a player back up to 8 cards. Call after any loss or discard outside normal play. */
export function refillHand(ctx: Ctx, playerId: PlayerId): void {
  const missing = HAND_SIZE - getPlayer(ctx.state, playerId).hand.length;
  if (missing > 0) drawCards(ctx, playerId, missing);
}

export function isRealKnight(card: CardUid): boolean {
  const id = cardIdOf(card);
  return id === 'knight' || id === 'k-knight';
}
