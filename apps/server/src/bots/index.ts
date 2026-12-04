// Bots fill empty seats and stand in for players who left or dropped out. Easy bots make
// legal moves with a little sense; cunning ones think each move through (cunning.ts).

import type { Action, BotSkill, GameState, PlayerId } from '@fkfc/engine';
import { cunningMoves } from './cunning';
import type { CunningOptions } from './cunning';
import { botAction, botTurnCandidates } from './easy';

export type { CunningOptions } from './cunning';

/** The moves a bot would make now, best first, for the caller to try in order. */
export function botMoves(
  skill: BotSkill,
  s: GameState,
  me: PlayerId,
  opts: CunningOptions = {},
): Action[] {
  if (skill === 'cunning') return cunningMoves(s, me, opts);
  const rand = opts.rand ?? Math.random;
  const out: Action[] = [];
  const action = botAction(s, me, rand);
  if (action) out.push(action);
  if (s.phase === 'playing' && s.activePlayer === me && !s.pending)
    out.push(...botTurnCandidates(s, me, rand));
  return out;
}
