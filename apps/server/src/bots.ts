// A simple bot player: legal moves, a little sense, no deep strategy. Bots fill empty seats
// and stand in for players who dropped out.

import { cardIdOf, getPlayer, playInputs } from '@fkfc/engine';
import type { Action, GameState, PlayParams, PlayerId } from '@fkfc/engine';

type Rand = () => number;

const pick = <T>(rand: Rand, items: readonly T[]): T =>
  items[Math.floor(rand() * items.length)] as T;

/**
 * The bot's next action, or null if it has nothing to do. Bots answer their questions,
 * take their turns, and in negotiation accept offers that don't cost them gold.
 */
export function botAction(s: GameState, me: PlayerId, rand: Rand = Math.random): Action | null {
  if (s.phase === 'ended') return null;

  const prompt = s.pending?.prompt;
  if (prompt) {
    const choices = prompt.choices[me];
    if (!choices || me in prompt.answers) return null;
    // Stay out of other people's fights; otherwise choose at random.
    const answer =
      prompt.kind === 'support' && choices.includes('pass') && rand() < 0.6
        ? 'pass'
        : pick(rand, choices);
    return { type: 'answerPrompt', playerId: me, answer };
  }

  if (s.phase === 'negotiation') {
    const offer = s.negotiation?.offers.find((o) => o.to === me);
    if (!offer) return null;
    const hand = getPlayer(s, me).hand.filter(
      (c) => !['divine-right', 'peoples-champion'].includes(cardIdOf(c)),
    );
    const fair = offer.give.gold >= offer.ask.gold && hand.length >= 2;
    return {
      type: 'answerTrade',
      playerId: me,
      offerId: offer.id,
      accept: fair,
      ...(fair && offer.ask.card && { card: hand[0] }),
      ...(fair && offer.ask.discard && { discard: hand[1] }),
    };
  }

  if (s.phase !== 'playing' || s.activePlayer !== me || s.pending) return null;
  return null; // turns are planned by botTurnCandidates, tried in order by the room
}

/** Plays to try on the bot's turn, best guesses first; the last is always legal. */
export function botTurnCandidates(s: GameState, me: PlayerId, rand: Rand = Math.random): Action[] {
  const player = getPlayer(s, me);
  const out: Action[] = [];
  const hand = [...player.hand].sort(() => rand() - 0.5);
  for (const card of hand.slice(0, 6)) {
    const cardId = cardIdOf(card);
    if (cardId === 'royal-bomb') continue; // hold it, as a threat
    const base = playInputs(cardId);
    if (base.faceDownOnly) continue;
    const option = base.hasOptions ? (rand() < 0.5 ? 0 : 1) : undefined;
    const inputs = playInputs(cardId, option);
    const targets: PlayerId[] = [];
    let possible = true;
    for (const t of inputs.targets) {
      const ok = s.players.filter((p) => {
        if ((t.kind === 'other' || t.kind === 'otherNoble') && p.id === me) return false;
        if ((t.kind === 'noble' || t.kind === 'otherNoble') && p.role !== 'noble') return false;
        return inputs.allowSameTarget || !targets.includes(p.id);
      });
      if (ok.length === 0) {
        possible = false;
        break;
      }
      // Aim at the richest eligible player: usually the one worth slowing down.
      ok.sort((a, b) => b.gold - a.gold);
      targets.push((rand() < 0.6 ? ok[0] : pick(rand, ok))!.id);
    }
    if (!possible) continue;
    const params: PlayParams = {
      ...(option !== undefined && { option }),
      ...(targets.length > 0 && { targets }),
      ...(inputs.amounts && { amount: inputs.amounts[0] }),
      ...(inputs.slot && { slot: 0 }),
    };
    out.push({ type: 'playCard', playerId: me, card, ...params });
  }
  // Fallback: a card face down (a real Knight, or a bluff). Always allowed.
  const safe = player.hand.find((c) => cardIdOf(c) !== 'royal-bomb');
  const noble = s.players.find((p) => p.role === 'noble' && p.id !== me)?.id;
  if (safe) {
    out.push({
      type: 'playCard',
      playerId: me,
      card: safe,
      faceDown: true,
      ...(player.role === 'king' && noble && { targets: [noble] }),
    });
  }
  out.push({ type: 'turnTimeout' });
  return out;
}
