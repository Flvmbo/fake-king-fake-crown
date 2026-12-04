// Suspending a card on a question to the players, and resuming it once the answers are in.

import { behaviourOf } from './cards/behaviour';
import type { Answers } from './cards/behaviour';
import { afterPlay, checkKingChange } from './flow';
import type { Ctx, PlayerId, Prompt, PromptKind, Resolution } from './types';

export interface AskSpec {
  kind: PromptKind;
  text: string;
  choices: Record<PlayerId, string[]>;
  defaults: Record<PlayerId, string>;
  needed?: number;
  secret?: boolean;
}

/**
 * Opens a prompt and suspends the card; `step` runs when it closes. If nobody is eligible to
 * answer, `step` runs straight away with no answers. Callers should return right after.
 */
export function ask(ctx: Ctx, r: Resolution, step: string, spec: AskSpec): void {
  if (Object.keys(spec.choices).length === 0) {
    runStep(ctx, r, step, {});
    return;
  }
  const prompt: Prompt = { id: ctx.state.nextId++, answers: {}, ...spec };
  ctx.state.pending = { ...r, step, prompt };
  ctx.events.push({ type: 'promptOpened', prompt });
}

function runStep(ctx: Ctx, r: Resolution, step: string, answers: Answers): void {
  const fn = behaviourOf(r.cardId).steps?.[step];
  if (!fn) throw new Error(`Card ${r.cardId} has no step ${step}`);
  fn(ctx, r, answers);
}

export function isComplete(p: Prompt): boolean {
  const addressed = Object.keys(p.choices);
  const answered = addressed.filter((id) => id in p.answers);
  if (p.kind === 'support' && p.needed !== undefined) {
    const supports = answered.filter((id) => p.answers[id] === 'support').length;
    if (supports >= p.needed) return true;
  }
  return answered.length === addressed.length;
}

/** Closes the pending prompt and runs the card's next step. */
export function resume(ctx: Ctx): void {
  const pending = ctx.state.pending;
  if (!pending) return;
  const { step, prompt, ...r } = pending;
  ctx.state.pending = null;
  ctx.events.push({ type: 'promptClosed', prompt });
  runStep(ctx, r, step, prompt.answers);
  if (!ctx.state.pending) finishPlay(ctx, r);
}

/** A card is fully resolved: check for a new King, then move the turn on if it's used up. */
export function finishPlay(ctx: Ctx, r: Resolution): void {
  checkKingChange(ctx);
  afterPlay(ctx, r.by);
}
