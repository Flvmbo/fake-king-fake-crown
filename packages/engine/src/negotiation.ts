// The negotiation phase: offers of gold and cards between two players, the 400-gold cap on
// what each player can receive, deal-only discards, and getting rid of the Royal Bomb.

import { checkKingChange } from './flow';
import { transfer } from './gold';
import { discard, refillHand, removeFromHand } from './piles';
import { GOLD_STEP, NEGOTIATION_RECEIVE_CAP } from './rules';
import { cardIdOf, findPlayer, getPlayer } from './state';
import type { Action, CardUid, Ctx, GameState, Negotiation, TradeOffer } from './types';

type OfferAction = Extract<Action, { type: 'offerTrade' }>;
type AnswerAction = Extract<Action, { type: 'answerTrade' }>;

export function startNegotiation(s: GameState): void {
  s.negotiation = { received: {}, offers: [] };
}

function neg(s: GameState): Negotiation {
  if (!s.negotiation) throw new Error('Not in the negotiation phase');
  return s.negotiation;
}

/** Cards that may only be discarded late in the game, as their text says. */
export function discardRefusal(s: GameState, card: CardUid): string | null {
  const id = cardIdOf(card);
  if (id === 'divine-right' && s.round < 3) {
    return 'Divine Right can only be discarded in the last 2 rounds';
  }
  if (id === 'peoples-champion' && s.round < 4) {
    return 'People’s Champion can only be discarded in the last round';
  }
  return null;
}

function goldRefusal(amount: number): string | null {
  return Number.isInteger(amount) && amount >= 0 && amount % GOLD_STEP === 0
    ? null
    : `Gold is traded in steps of ${GOLD_STEP}`;
}

/** Gold a player can still receive through deals this phase. */
export function canReceive(s: GameState, playerId: string): number {
  return NEGOTIATION_RECEIVE_CAP - (neg(s).received[playerId] ?? 0);
}

/**
 * Why the offerer can't (or can no longer) make this offer, or null if it stands. Checked
 * when the offer is made, again when it is accepted, and after every change in the phase.
 */
export function offerRefusal(s: GameState, o: TradeOffer): string | null {
  const from = findPlayer(s, o.from);
  const to = findPlayer(s, o.to);
  if (!from || !to) return 'Unknown player';
  if (from === to) return 'Make your offer to another player';
  const { give, ask } = o;
  const bad = goldRefusal(give.gold) ?? goldRefusal(ask.gold);
  if (bad) return bad;

  const gives = give.gold > 0 || give.card !== null || give.discard !== null;
  const asks = ask.gold > 0 || ask.card || ask.discard;
  if (!gives && !asks) return 'The offer is empty';
  if (give.gold > from.gold) return `You only have ${from.gold} gold`;
  if (give.gold > canReceive(s, to.id)) {
    return `${to.name} can only receive ${canReceive(s, to.id)} more gold this phase`;
  }
  if (ask.gold > canReceive(s, from.id)) {
    return `You can only receive ${canReceive(s, from.id)} more gold this phase`;
  }

  if (give.card !== null || ask.card) {
    if (from.role !== 'noble' || to.role !== 'noble') {
      return 'Only nobles can exchange cards: the King holds a different deck';
    }
  }
  if (give.card !== null) {
    if (!from.hand.includes(give.card)) return 'That card is not in your hand';
    if (!ask.card && cardIdOf(give.card) !== 'royal-bomb') {
      return 'Cards are exchanged 1 for 1: ask for a card back';
    }
  } else if (ask.card) {
    return 'Cards are exchanged 1 for 1: offer one of yours';
  }
  if (give.discard !== null) {
    if (!from.hand.includes(give.discard)) return 'That card is not in your hand';
    if (give.discard === give.card) return 'You can’t give and discard the same card';
    const late = discardRefusal(s, give.discard);
    if (late) return late;
    if (!asks) return 'A discard has to be part of a deal: ask for something in return';
  }
  if (ask.discard && !gives) return 'Offer something in return for their discard';
  return null;
}

function normalise(a: OfferAction, id: number): TradeOffer {
  return {
    id,
    from: a.playerId,
    to: a.to,
    give: { gold: a.give.gold, card: a.give.card ?? null, discard: a.give.discard ?? null },
    ask: { gold: a.ask.gold, card: !!a.ask.card, discard: !!a.ask.discard },
  };
}

export function offerTrade(ctx: Ctx, a: OfferAction): string | null {
  const s = ctx.state;
  if (!s.negotiation) return 'Deals are made in the negotiation phase';
  if (!findPlayer(s, a.playerId)) return `Unknown player ${a.playerId}`;
  const offer = normalise(a, s.nextId);
  const refusal = offerRefusal(s, offer);
  if (refusal) return refusal;
  s.nextId++;
  const n = s.negotiation;
  const old = n.offers.find((o) => o.from === offer.from && o.to === offer.to);
  if (old) {
    n.offers = n.offers.filter((o) => o !== old);
    ctx.events.push({ type: 'tradeEnded', offer: old, reason: 'cancelled' });
  }
  n.offers.push(offer);
  ctx.events.push({ type: 'tradeOffered', offer });
  return null;
}

export function cancelTrade(ctx: Ctx, playerId: string, offerId: number): string | null {
  const s = ctx.state;
  if (!s.negotiation) return 'Deals are made in the negotiation phase';
  const offer = s.negotiation.offers.find((o) => o.id === offerId);
  if (!offer) return 'That offer is no longer open';
  if (offer.from !== playerId) return 'Only the player who made an offer can withdraw it';
  s.negotiation.offers = s.negotiation.offers.filter((o) => o !== offer);
  ctx.events.push({ type: 'tradeEnded', offer, reason: 'cancelled' });
  return null;
}

export function answerTrade(ctx: Ctx, a: AnswerAction): string | null {
  const s = ctx.state;
  if (!s.negotiation) return 'Deals are made in the negotiation phase';
  const n = s.negotiation;
  const offer = n.offers.find((o) => o.id === a.offerId);
  if (!offer) return 'That offer is no longer open';
  if (offer.to !== a.playerId) return 'This offer is not for you';

  if (!a.accept) {
    n.offers = n.offers.filter((o) => o !== offer);
    ctx.events.push({ type: 'tradeEnded', offer, reason: 'declined' });
    return null;
  }

  const stale = offerRefusal(s, offer);
  if (stale) return `This offer no longer works: ${stale}`;
  const me = getPlayer(s, offer.to);
  const card = offer.ask.card ? (a.card ?? null) : null;
  const dropped = offer.ask.discard ? (a.discard ?? null) : null;
  if (offer.ask.gold > me.gold) return `You only have ${me.gold} gold`;
  if (offer.ask.card) {
    if (card === null) return 'Choose the card to give';
    if (!me.hand.includes(card)) return 'That card is not in your hand';
  }
  if (offer.ask.discard) {
    if (dropped === null) return 'Choose the card to discard';
    if (!me.hand.includes(dropped)) return 'That card is not in your hand';
    if (dropped === card) return 'You can’t give and discard the same card';
    const late = discardRefusal(s, dropped);
    if (late) return late;
  }

  // Everything checks out: carry the deal out.
  n.offers = n.offers.filter((o) => o !== offer);
  const { from, to, give, ask } = offer;
  if (give.gold > 0) {
    transfer(ctx, from, to, give.gold);
    n.received[to] = (n.received[to] ?? 0) + give.gold;
  }
  if (ask.gold > 0) {
    transfer(ctx, to, from, ask.gold);
    n.received[from] = (n.received[from] ?? 0) + ask.gold;
  }
  if (give.card !== null) {
    removeFromHand(ctx, from, give.card);
    getPlayer(s, to).hand.push(give.card);
  }
  if (card !== null) {
    removeFromHand(ctx, to, card);
    getPlayer(s, from).hand.push(card);
  }
  for (const [who, c] of [
    [from, give.discard],
    [to, dropped],
  ] as const) {
    if (c === null) continue;
    removeFromHand(ctx, who, c);
    discard(ctx, c);
  }
  ctx.events.push({ type: 'tradeCompleted', offer, card, discard: dropped });
  refillHand(ctx, from);
  refillHand(ctx, to);
  checkKingChange(ctx);
  return null;
}

/** The Royal Bomb "can only be discarded or given away by you during the Negotiation Phase". */
export function discardBomb(ctx: Ctx, playerId: string, card: CardUid): string | null {
  const s = ctx.state;
  if (!s.negotiation) return 'The Royal Bomb can only be discarded in the negotiation phase';
  const p = findPlayer(s, playerId);
  if (!p) return `Unknown player ${playerId}`;
  if (cardIdOf(card) !== 'royal-bomb') return 'Only the Royal Bomb can be discarded without a deal';
  if (!removeFromHand(ctx, playerId, card)) return 'That card is not in your hand';
  discard(ctx, card);
  ctx.events.push({ type: 'cardDiscarded', playerId, card });
  refillHand(ctx, playerId);
  return null;
}

/** Withdraws every offer that no longer holds (cards moved on, gold spent, a new King). */
export function pruneOffers(ctx: Ctx): void {
  const n = ctx.state.negotiation;
  if (!n) return;
  for (const offer of [...n.offers]) {
    if (offerRefusal(ctx.state, offer) === null) continue;
    n.offers = n.offers.filter((o) => o !== offer);
    ctx.events.push({ type: 'tradeEnded', offer, reason: 'void' });
  }
}
