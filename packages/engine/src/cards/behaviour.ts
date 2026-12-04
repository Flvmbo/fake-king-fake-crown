// Card behaviour registry. Each card's behaviour lives in cards/batch*.ts and registers here.
// A card resolves in steps: `start` runs when it is played; it may `ask` players a question
// (see resolve.ts), which suspends the card until the answers are in, then runs the named step.

import type { Ctx, PlayerId, Resolution } from '../types';

export type Answers = Record<PlayerId, string>;

export interface CardBehaviour {
  /** Returns an error message if the card can't be played with these choices right now. */
  validate?(ctx: Ctx, r: Resolution): string | null;
  /** Applies the card. The card is already out of the hand and on the discard pile. */
  start(ctx: Ctx, r: Resolution): void;
  /** Continuations, run when a prompt opened with `ask(ctx, r, stepName, ...)` closes. */
  steps?: Record<string, (ctx: Ctx, r: Resolution, answers: Answers) => void>;
  /** Only playable as a reaction, never on your own turn (King Maker). */
  reactionOnly?: boolean;
}

export const noopCard: CardBehaviour = { start() {} };

const registry = new Map<string, CardBehaviour>();

export function registerCard(cardId: string, behaviour: CardBehaviour): void {
  registry.set(cardId, behaviour);
}

export function behaviourOf(cardId: string): CardBehaviour {
  return registry.get(cardId) ?? noopCard;
}
