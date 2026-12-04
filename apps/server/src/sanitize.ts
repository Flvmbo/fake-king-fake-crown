// Client payloads are untrusted. Rebuild each action from known fields with the right types,
// attaching the sender's own player id; the engine then checks whether the move is legal.

import type { Action, PlayerId } from '@fkfc/engine';
import { RoomError } from './rooms';

const isStr = (v: unknown): v is string => typeof v === 'string' && v.length <= 64;
const isInt = (v: unknown): v is number => Number.isInteger(v);
const obj = (v: unknown): Record<string, unknown> =>
  typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : {};
const gold = (v: unknown): number => {
  if (v === undefined) return 0;
  if (!isInt(v)) throw new RoomError('Invalid gold amount');
  return v;
};
const cardOrNull = (v: unknown): string | null => {
  if (v === undefined || v === null) return null;
  if (!isStr(v)) throw new RoomError('Invalid card');
  return v;
};

export function toAction(raw: unknown, playerId: PlayerId): Action {
  if (typeof raw !== 'object' || raw === null) throw new RoomError('Invalid action');
  const a = raw as Record<string, unknown>;
  switch (a.type) {
    case 'playCard': {
      if (!isStr(a.card)) throw new RoomError('Choose a card');
      const action: Extract<Action, { type: 'playCard' }> = {
        type: 'playCard',
        playerId,
        card: a.card,
      };
      if (a.faceDown === true) action.faceDown = true;
      if (a.option === 0 || a.option === 1) action.option = a.option;
      if (Array.isArray(a.targets)) {
        if (a.targets.length > 2 || !a.targets.every(isStr)) throw new RoomError('Invalid targets');
        action.targets = [...a.targets];
      }
      if (isInt(a.amount)) action.amount = a.amount;
      if (isInt(a.slot)) action.slot = a.slot;
      return action;
    }
    case 'answerPrompt':
      if (!isStr(a.answer)) throw new RoomError('Invalid answer');
      return { type: 'answerPrompt', playerId, answer: a.answer };
    case 'settleBadBlood':
    case 'freeDebtor':
      if (!isInt(a.effectId)) throw new RoomError('Invalid effect');
      return { type: a.type, playerId, effectId: a.effectId };
    case 'offerTrade': {
      if (!isStr(a.to)) throw new RoomError('Choose who the offer is for');
      const give = obj(a.give);
      const ask = obj(a.ask);
      return {
        type: 'offerTrade',
        playerId,
        to: a.to,
        give: {
          gold: gold(give.gold),
          card: cardOrNull(give.card),
          discard: cardOrNull(give.discard),
        },
        ask: { gold: gold(ask.gold), card: ask.card === true, discard: ask.discard === true },
      };
    }
    case 'answerTrade':
      if (!isInt(a.offerId)) throw new RoomError('Invalid offer');
      return {
        type: 'answerTrade',
        playerId,
        offerId: a.offerId,
        accept: a.accept === true,
        card: cardOrNull(a.card),
        discard: cardOrNull(a.discard),
      };
    case 'cancelTrade':
      if (!isInt(a.offerId)) throw new RoomError('Invalid offer');
      return { type: 'cancelTrade', playerId, offerId: a.offerId };
    case 'discardBomb':
      if (!isStr(a.card)) throw new RoomError('Choose a card');
      return { type: 'discardBomb', playerId, card: a.card };
    default:
      throw new RoomError('Unknown action');
  }
}
