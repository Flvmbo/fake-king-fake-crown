// Plays whole games between bots, straight on the engine (no sockets, no pauses), to compare
// how well each skill plays and how long the cunning bot thinks.

import { apply, createGame } from '@fkfc/engine';
import type { Action, BotSkill, GameState } from '@fkfc/engine';
import { botMoves } from '../src/bots';

export interface ArenaResult {
  winner: string;
  /** Milliseconds each cunning decision took. */
  thinking: number[];
  /** How often cunning bots took each kind of action. */
  moves: Record<string, number>;
}

function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function playGame(
  skills: BotSkill[],
  seed: number,
  cunning: { budgetMs?: number; samples?: number } = {},
): ArenaResult {
  const rand = seeded(seed);
  const players = skills.map((_, i) => ({ id: `p${i}`, name: `P${i}` }));
  const skillOf = new Map(players.map((p, i) => [p.id, skills[i]!]));
  let s: GameState = createGame({ players, seed }).state;
  const thinking: number[] = [];
  const tally: Record<string, number> = {};
  const offers = new Map<string, number>();

  const tryMoves = (id: string): boolean => {
    const skill = skillOf.get(id)!;
    const t0 = performance.now();
    const moves = botMoves(skill, s, id, {
      rand,
      ...cunning,
      offersMade: offers.get(`${s.round}:${id}`) ?? 0,
    });
    if (skill === 'cunning' && moves.length > 0) thinking.push(performance.now() - t0);
    for (const m of moves) {
      const r = apply(s, m);
      if (!r.ok) continue;
      if (m.type === 'offerTrade') {
        const key = `${s.round}:${id}`;
        offers.set(key, (offers.get(key) ?? 0) + 1);
      }
      if (skill === 'cunning') {
        const kind = m.type === 'answerTrade' ? `answerTrade:${m.accept}` : m.type;
        tally[kind] = (tally[kind] ?? 0) + 1;
      }
      s = r.state;
      return true;
    }
    return false;
  };
  const force = (a: Action) => {
    const r = apply(s, a);
    if (!r.ok) throw new Error(`${a.type}: ${r.error}`);
    s = r.state;
  };

  let negotiationSteps = 0;
  for (let step = 0; step < 5000 && s.phase !== 'ended'; step++) {
    const p = s.pending?.prompt;
    if (p) {
      const who = Object.keys(p.choices).find((id) => !(id in p.answers));
      if (!who || !tryMoves(who)) force({ type: 'promptTimeout' });
      continue;
    }
    if (s.phase === 'negotiation') {
      let acted = false;
      if (negotiationSteps++ < 40) for (const pl of s.players) if (tryMoves(pl.id)) acted = true;
      if (!acted) {
        force({ type: 'endNegotiation' });
        negotiationSteps = 0;
      }
      continue;
    }
    if (!tryMoves(s.activePlayer!)) force({ type: 'turnTimeout' });
  }
  if (s.phase !== 'ended') throw new Error(`Game ${seed} did not finish`);
  return { winner: s.winner!, thinking, moves: tally };
}
