// The client asks for exactly what playInputs describes, so every card's description must
// produce plays the engine accepts (rule restrictions like round limits aside).

import { describe, expect, it } from 'vitest';
import { CARDS, playInputs } from '../src';
import type { GameState, PlayParams, TargetKind } from '../src';
import { atKingTurn, atNobleTurn, play } from './helpers';

const RULE_LIMITS = /round|gold|afford|reaction|face down|Helping Hand/i;

function pickTargets(s: GameState, me: string, kinds: TargetKind[], allowSame: boolean): string[] {
  const used: string[] = [];
  for (const kind of kinds) {
    const ok = s.players.filter((p) => {
      if ((kind === 'other' || kind === 'otherNoble') && p.id === me) return false;
      if ((kind === 'noble' || kind === 'otherNoble') && p.role !== 'noble') return false;
      return allowSame || !used.includes(p.id);
    });
    used.push(ok[ok.length - 1]!.id);
  }
  return used;
}

describe('playInputs', () => {
  for (const card of CARDS) {
    it(`${card.id}: a play built from its inputs is accepted`, () => {
      const options = playInputs(card.id).hasOptions ? ([0, 1] as const) : [undefined];
      for (const option of options) {
        const inputs = playInputs(card.id, option);
        const king = card.deck === 'king';
        const me = king ? 'p0' : 'p1';
        const base = king
          ? atKingTurn({ hands: { p0: [card.id] } })
          : atNobleTurn({ hands: { p1: [card.id] } });
        const s = { ...base, round: 4 };
        // Something for Sub Rosa to look at.
        for (const p of s.players) p.faceDown.push({ card: p.hand.pop()!, placedBy: p.id });
        const params: PlayParams = {
          ...(option !== undefined && { option }),
          targets: pickTargets(
            s,
            me,
            inputs.targets.map((x) => x.kind),
            !!inputs.allowSameTarget,
          ),
          ...(inputs.amounts && { amount: inputs.amounts[0] }),
          ...(inputs.slot && { slot: 0 }),
        };
        if (inputs.faceDownOnly) {
          const target = inputs.faceDownTarget ? ['p1'] : [];
          expect(play(s, me, card.id, { faceDown: true, targets: target }).ok).toBe(true);
          continue;
        }
        const r = play(s, me, card.id, params);
        if (!r.ok) expect(r.error).toMatch(RULE_LIMITS);
      }
    });
  }
});
