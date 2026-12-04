import './cards';
import { behaviourOf } from './cards/behaviour';
import { endEffect, findEffect } from './effects';
import { advanceTurn, checkKingChange, endNegotiation } from './flow';
import { transfer } from './gold';
import { answerTrade, cancelTrade, discardBomb, offerTrade, pruneOffers } from './negotiation';
import { discard, drawCards, isRealKnight } from './piles';
import { finishPlay, isComplete, resume } from './resolve';
import { cardIdOf, findPlayer, getPlayer } from './state';
import type { Action, ApplyResult, Ctx, PlayParams, Resolution } from './types';

/**
 * Applies one action. Pure from the outside: the input state is never modified; on success
 * a new state is returned with the events that happened, on failure an error message.
 */
export function apply(state: GameState, action: Action): ApplyResult {
  const ctx: Ctx = { state: structuredClone(state), events: [] };
  const error = run(ctx, action);
  // Any change (a deal, a payment, a new King) may leave other offers impossible.
  if (error === null) pruneOffers(ctx);
  if (error !== null) return { ok: false, error };
  const { state: next, events, beforeDice } = ctx;
  return { ok: true, state: next, events, ...(beforeDice && { beforeDice }) };
}

type GameState = Ctx['state'];
type PlayAction = Extract<Action, { type: 'playCard' }>;

function run(ctx: Ctx, action: Action): string | null {
  const s = ctx.state;
  if (s.phase === 'ended') return 'The game is over';

  switch (action.type) {
    case 'playCard':
      return playCard(ctx, action);

    case 'answerPrompt': {
      const p = s.pending?.prompt;
      if (!p) return 'Nothing to answer';
      const allowed = p.choices[action.playerId];
      if (!allowed) return 'This question is not for you';
      if (action.playerId in p.answers) return 'You have already answered';
      if (!allowed.includes(action.answer)) return `Answer one of: ${allowed.join(', ')}`;
      p.answers[action.playerId] = action.answer;
      ctx.events.push({ type: 'promptAnswered', promptId: p.id, playerId: action.playerId });
      if (isComplete(p)) resume(ctx);
      return null;
    }

    case 'promptTimeout': {
      const p = s.pending?.prompt;
      if (!p) return 'Nothing to time out';
      for (const id of Object.keys(p.choices)) {
        if (!(id in p.answers)) p.answers[id] = p.defaults[id] as string;
      }
      resume(ctx);
      return null;
    }

    case 'settleBadBlood': {
      if (s.pending) return 'Wait for the current card to resolve';
      const e = findEffect(ctx, action.effectId);
      if (e?.kind !== 'badBlood') return 'No such Bad Blood';
      const other = action.playerId === e.a ? e.b : action.playerId === e.b ? e.a : null;
      if (!other) return 'Only the two nobles in the Bad Blood can settle it';
      if (getPlayer(s, action.playerId).gold < 200) return 'You need 200 gold to settle';
      transfer(ctx, action.playerId, other, 200);
      endEffect(ctx, e, 'settled');
      checkKingChange(ctx);
      return null;
    }

    case 'freeDebtor': {
      if (s.pending) return 'Wait for the current card to resolve';
      const e = findEffect(ctx, action.effectId);
      if (e?.kind !== 'indebted') return 'No such debt';
      if (!findPlayer(s, action.playerId)) return `Unknown player ${action.playerId}`;
      if (action.playerId === e.debtor || action.playerId === e.creditor) {
        return 'Another player has to pay to free the debtor';
      }
      if (getPlayer(s, action.playerId).gold < 200) return 'You need 200 gold to free them';
      transfer(ctx, action.playerId, e.creditor, 200);
      endEffect(ctx, e, 'freed');
      checkKingChange(ctx);
      return null;
    }

    case 'endNegotiation': {
      if (s.phase !== 'negotiation') return 'Not in the negotiation phase';
      endNegotiation(ctx);
      return null;
    }

    case 'turnTimeout':
      return turnTimeout(ctx);

    case 'offerTrade':
      return offerTrade(ctx, action);
    case 'answerTrade':
      return answerTrade(ctx, action);
    case 'cancelTrade':
      return cancelTrade(ctx, action.playerId, action.offerId);
    case 'discardBomb':
      return discardBomb(ctx, action.playerId, action.card);
  }
}

/** The player ran out of time: their remaining plays go face down, then the turn passes. */
function turnTimeout(ctx: Ctx): string | null {
  const s = ctx.state;
  const id = s.activePlayer;
  if (s.phase !== 'playing' || s.pending || !id) return 'No turn to time out';
  ctx.events.push({ type: 'turnTimedOut', playerId: id });
  while (s.phase === 'playing' && s.activePlayer === id && !s.pending) {
    const me = getPlayer(s, id);
    const card = me.hand.find((c) => cardIdOf(c) !== 'royal-bomb');
    const noble = s.players.find((p) => p.role === 'noble')?.id;
    const error =
      card && s.playsRemaining > 0
        ? playCard(ctx, {
            type: 'playCard',
            playerId: id,
            card,
            faceDown: true,
            ...(me.role === 'king' && noble && { targets: [noble] }),
          })
        : 'nothing to place';
    if (error) {
      // Only the Royal Bomb left (or nothing): skip the rest of the turn.
      drawCards(ctx, id, s.drawsOwed);
      advanceTurn(ctx);
    }
  }
  return null;
}

function playCard(ctx: Ctx, action: PlayAction): string | null {
  const s = ctx.state;
  if (s.phase !== 'playing') return 'Cards can only be played in the playing phase';
  if (s.pending) return 'Wait for the current card to resolve';
  const player = findPlayer(s, action.playerId);
  if (!player) return `Unknown player ${action.playerId}`;
  if (s.activePlayer !== player.id) return "It is not this player's turn";
  if (s.playsRemaining <= 0) return 'No plays remaining this turn';
  const idx = player.hand.indexOf(action.card);
  if (idx === -1) return 'That card is not in your hand';
  const cardId = cardIdOf(action.card);

  // Face down: a real Knight, or any other card as a bluff. Either way it counts as a play.
  if (action.faceDown || isRealKnight(action.card)) {
    if (cardId === 'royal-bomb') return 'The Royal Bomb cannot be placed face down';
    let inFrontOf = player.id;
    if (player.role === 'king') {
      const t = findPlayer(s, action.targets?.[0] ?? '');
      if (t?.role !== 'noble') return 'The King places a face-down card in front of a noble';
      inFrontOf = t.id;
    }
    player.hand.splice(idx, 1);
    getPlayer(s, inFrontOf).faceDown.push({ card: action.card, placedBy: player.id });
    s.playsRemaining--;
    ctx.events.push({ type: 'cardPlacedFaceDown', playerId: player.id, inFrontOf });
    finishPlay(ctx, { by: player.id, card: action.card, cardId, data: {} });
    return null;
  }

  const behaviour = behaviourOf(cardId);
  if (behaviour.reactionOnly) return 'This card can only be played in reaction';
  const r: Resolution = {
    by: player.id,
    card: action.card,
    cardId,
    data: {},
    ...(action.option !== undefined && { option: action.option }),
    ...(action.targets !== undefined && { targets: action.targets }),
    ...(action.amount !== undefined && { amount: action.amount }),
    ...(action.slot !== undefined && { slot: action.slot }),
  };
  const refusal = behaviour.validate?.(ctx, r) ?? null;
  if (refusal) return refusal;

  player.hand.splice(idx, 1);
  discard(ctx, action.card);
  s.playsRemaining--;
  const params: PlayParams = {};
  if (r.option !== undefined) params.option = r.option;
  if (r.targets !== undefined) params.targets = r.targets;
  if (r.amount !== undefined) params.amount = r.amount;
  if (r.slot !== undefined) params.slot = r.slot;
  ctx.events.push({ type: 'cardPlayed', playerId: player.id, card: action.card, params });
  behaviour.start(ctx, r);
  if (!s.pending) finishPlay(ctx, r);
  return null;
}
