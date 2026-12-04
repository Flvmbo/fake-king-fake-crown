// What a player has to choose when playing each card, for the client to ask for.
// The engine still validates every play itself; test/inputs.test.ts keeps the two in step.

import type { TargetKind } from './helpers';

export interface TargetInput {
  kind: TargetKind;
  /** The question to show, e.g. "Who do you betray?" */
  label: string;
}

export interface PlayInputs {
  /** Dotted-line card: the player picks option 0 or 1 first. */
  hasOptions: boolean;
  targets: TargetInput[];
  /** The same player may be picked for more than one target. */
  allowSameTarget?: boolean;
  amounts?: number[];
  /** Sub Rosa, option 1: pick one of the target's face-down cards. */
  slot?: boolean;
  /** Knights go face down; King Maker is only a reaction. Neither has a face-up play. */
  faceDownOnly?: boolean;
  /** The King's Knight is placed in front of a noble. */
  faceDownTarget?: boolean;
}

const t = (kind: TargetKind, label: string): TargetInput => ({ kind, label });
const none: PlayInputs = { hasOptions: false, targets: [] };

const INPUTS: Record<string, (option?: 0 | 1) => PlayInputs> = {
  actors: (o) => ({
    hasOptions: true,
    targets: o === 1 ? [t('player', 'Who does everyone laugh at?')] : [],
  }),
  allies: () => ({ hasOptions: false, targets: [t('otherNoble', 'Which noble decides?')] }),
  'bad-blood': () => ({
    hasOptions: false,
    targets: [t('otherNoble', 'First noble'), t('otherNoble', 'Second noble')],
  }),
  'beggars-blessing': () => none,
  betrayal: () => ({ hasOptions: false, targets: [t('otherNoble', 'Who do you betray?')] }),
  'betray-the-king': () => none,
  'council-meeting': () => ({ hasOptions: true, targets: [] }),
  'divine-right': () => none,
  grudge: () => ({
    hasOptions: false,
    targets: [t('other', 'Who has to agree?'), t('otherNoble', 'Which noble loses 200?')],
    allowSameTarget: true,
  }),
  'helping-hand': () => none,
  hindsight: () => ({ hasOptions: false, targets: [t('otherNoble', 'Who will play Betrayal?')] }),
  icarus: () => none,
  indebted: () => ({ hasOptions: false, targets: [t('otherNoble', 'Who will owe you?')] }),
  isolation: () => ({ hasOptions: true, targets: [] }),
  'king-maker': () => ({ ...none, faceDownOnly: true }),
  knight: () => ({ ...none, faceDownOnly: true }),
  loyalty: (o) => ({
    hasOptions: true,
    targets:
      o === 1
        ? [t('otherNoble', 'Who pays the King?')]
        : o === 0
          ? [t('other', 'Who chooses?')]
          : [],
  }),
  'meat-for-meat': () => ({
    hasOptions: false,
    targets: [t('otherNoble', 'Who do you roll against?')],
  }),
  'peoples-champion': () => ({ hasOptions: false, targets: [t('noble', 'Who do you nominate?')] }),
  'royal-bomb': () => none,
  scout: () => ({ hasOptions: false, targets: [t('noble', 'Who will be King?')] }),
  'shadow-deal': () => ({
    hasOptions: false,
    targets: [t('other', 'Who gets the gold?')],
    amounts: [100, 200],
  }),
  'sub-rosa': (o) => ({
    hasOptions: true,
    targets:
      o === 1 ? [t('other', 'Whose face-down card?')] : o === 0 ? [t('other', 'Whose hand?')] : [],
    slot: o === 1,
  }),
  subsidies: () => none,
  'suppress-rebellion': () => none,
  tithe: () => ({ hasOptions: false, targets: [t('other', 'Who picks the payer?')] }),
  unprotected: () => none,
  wrath: (o) => ({
    hasOptions: true,
    targets:
      o === 0 ? [t('otherNoble', 'Who loses 300?')] : o === 1 ? [t('other', 'Who loses 100?')] : [],
  }),

  'k-anchor': () => ({
    hasOptions: false,
    targets: [t('other', 'Who chooses?'), t('other', 'Who would lose 100 to you?')],
    allowSameTarget: true,
  }),
  'k-bend-the-knee': () => ({ hasOptions: false, targets: [t('other', 'Who must thank you?')] }),
  'k-black-plague': () => none,
  'k-debt-collector': () => ({ hasOptions: false, targets: [t('other', 'Who picks the loser?')] }),
  'k-eye-for-an-eye': () => ({ hasOptions: false, targets: [t('other', 'Who loses 300?')] }),
  'k-helping-hand': () => none,
  'k-kings-eye': () => ({ hasOptions: false, targets: [t('player', 'Who do you protect?')] }),
  'k-knight': () => ({ ...none, faceDownOnly: true, faceDownTarget: true }),
  'k-loyal-dog': () => ({
    hasOptions: false,
    targets: [t('other', 'Who gets the gold?')],
    amounts: [100, 200, 300],
  }),
  'k-mad-king': () => none,
  'k-royal-parrot': () => ({
    hasOptions: false,
    targets: [t('other', 'Who must repeat after you?')],
  }),
  'k-scapegoat': () => none,
  'k-shifting-tides': () => ({
    hasOptions: false,
    targets: [t('noble', 'First noble'), t('noble', 'Second noble')],
  }),
  'k-snakes': () => ({ hasOptions: false, targets: [t('other', 'Who is the target?')] }),
  'k-sub-rosa': () => ({ hasOptions: false, targets: [t('other', 'Whose hand?')] }),
  'k-we-ride-together': () => ({
    hasOptions: false,
    targets: [t('player', 'First rider'), t('player', 'Second rider')],
  }),
};

/** What to ask for when playing `cardId` (after the option is picked, for two-option cards). */
export function playInputs(cardId: string, option?: 0 | 1): PlayInputs {
  const f = INPUTS[cardId];
  if (!f) throw new Error(`No inputs defined for ${cardId}`);
  return f(option);
}

export type { TargetKind };
