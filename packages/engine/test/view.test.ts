// viewFor / eventsFor must never leak another player's hand, a face-down card's identity
// (except to whoever placed it), deck order, the RNG, other players' prompt choices, or
// secret votes. Checked at every step of many random games, for every player.

import { describe, expect, it } from 'vitest';
import { eventsFor, getPlayer, viewFor } from '../src';
import type { GameState, PlayerId } from '../src';
import { seedState } from '../src/rng';
import type { Rng } from '../src/rng';
import { stepWithEvents } from './bot';
import { answer, atKingTurn, newGame, played } from './helpers';

/** Card uids `me` must not see in their view: other hands, others' face-down cards, draw piles. */
function secretsFrom(s: GameState, me: PlayerId | null): Set<string> {
  const secret = new Set<string>();
  // Cards named in an offer are shown to the player it was made to.
  const offered = new Set(
    (s.negotiation?.offers ?? [])
      .filter((o) => o.to === me)
      .flatMap((o) => [o.give.card, o.give.discard]),
  );
  for (const p of s.players) {
    if (p.id !== me) for (const c of p.hand) if (!offered.has(c)) secret.add(c);
    for (const f of p.faceDown) if (f.placedBy !== me) secret.add(f.card);
  }
  for (const d of Object.values(s.decks)) for (const c of d.draw) secret.add(c);
  return secret;
}

function uidsIn(json: string): string[] {
  return json.match(/[a-z-]+#\d+/g) ?? [];
}

describe('viewFor and eventsFor', () => {
  it('never leak hidden information during random games', () => {
    for (let g = 0; g < 40; g++) {
      const rng: Rng = { state: seedState(`view/${g}`) };
      let s = newGame(4 + (g % 5), `v${g}`, `p${g % 4}`);
      let steps = 0;
      while (s.phase !== 'ended' && steps++ < 3000) {
        const { state, events } = stepWithEvents(s, rng);
        for (const me of [...state.players.map((p) => p.id), null]) {
          const view = JSON.stringify(viewFor(state, me));
          const secret = secretsFrom(state, me);
          for (const uid of uidsIn(view))
            expect(secret.has(uid), `${uid} leaked to ${me}`).toBe(false);
          expect(view).not.toMatch(/"(rng|forcedDice|defaults|choices|draw)"/);

          // Events can show what the player just saw (Sub Rosa) or took, but nothing else hidden.
          const evs = eventsFor(events, me);
          const allowed = new Set<string>();
          for (const e of evs) {
            if (e.type === 'cardsRevealed') {
              expect(e.to).toBe(me);
              e.cards.forEach((c) => allowed.add(c));
            }
            if (e.type === 'cardTaken' && e.card) {
              if (e.to !== null) expect([e.to, e.from]).toContain(me);
              allowed.add(e.card);
            }
            // Played face up or turned over onto the discard pile: public, even if the
            // discard pile was reshuffled into the draw pile later in the same action.
            if (e.type === 'cardPlayed' || e.type === 'faceDownRemoved') allowed.add(e.card);
            if (e.type === 'cardDiscarded') allowed.add(e.card);
            // Deals: discards are public; offers and swapped cards only reach the two players.
            if (
              e.type === 'tradeOffered' ||
              e.type === 'tradeEnded' ||
              e.type === 'tradeCompleted'
            ) {
              const o = e.offer;
              const party = o.from === me || o.to === me;
              if (e.type !== 'tradeCompleted') expect(party).toBe(true);
              else if (!party) expect([o.give.card, e.card]).toEqual([null, null]);
              for (const c of [o.give.card, o.give.discard]) if (c) allowed.add(c);
              if (e.type === 'tradeCompleted') {
                for (const c of [e.card, e.discard]) if (c) allowed.add(c);
              }
            }
            if (e.type === 'effectStarted' || e.type === 'effectEnded') {
              if ('card' in e.effect) allowed.add(e.effect.card);
            }
          }
          const evJson = JSON.stringify(evs);
          for (const uid of uidsIn(evJson)) {
            if (allowed.has(uid)) continue;
            expect(secret.has(uid), `${uid} leaked to ${me} in events`).toBe(false);
          }
          expect(evJson).not.toMatch(/"(defaults|choices)"/);
        }
        s = state;
      }
    }
  });

  it('shows only your own prompt choices, and hides secret votes until the tally', () => {
    const s = played(atKingTurn({ hands: { p0: ['k-snakes'] } }), 'p0', 'k-snakes', {
      targets: ['p2'],
    });
    const v1 = viewFor(s, 'p1');
    expect(v1.pending?.prompt.myChoices).toEqual(['raise', 'keep down']);
    expect(viewFor(s, 'p0').pending?.prompt.myChoices).toBeNull();

    const one = answer(s, 'p1', 'raise');
    expect(viewFor(one, 'p3').pending?.prompt).toMatchObject({ answers: null, answered: ['p1'] });
    expect(viewFor(one, 'p1').pending?.prompt.myAnswer).toBe('raise');

    let done = one;
    for (const id of ['p2', 'p3', 'p4']) done = answer(done, id, 'keep down');
    expect(done.pending).toBeNull();
  });

  it('reports a secret vote as an anonymous tally when it closes', async () => {
    const { apply } = await import('../src');
    let s = played(atKingTurn({ hands: { p0: ['k-snakes'] } }), 'p0', 'k-snakes', {
      targets: ['p2'],
    });
    s = answer(answer(answer(s, 'p1', 'raise'), 'p2', 'keep down'), 'p3', 'keep down');
    const r = apply(s, { type: 'answerPrompt', playerId: 'p4', answer: 'raise' });
    if (!r.ok) throw new Error(r.error);
    const closed = eventsFor(r.events, 'p1').find((e) => e.type === 'promptClosed');
    expect(closed).toMatchObject({
      prompt: { answers: null, tally: { raise: 2, 'keep down': 2 } },
    });
  });

  it('lets the placer, and only the placer, see a face-down card', () => {
    const s = played(atKingTurn({ hands: { p0: ['k-knight'] } }), 'p0', 'k-knight', {
      targets: ['p2'],
    });
    expect(viewFor(s, 'p0').players[2]?.faceDown[0]?.card).toMatch(/^k-knight#/);
    expect(viewFor(s, 'p2').players[2]?.faceDown[0]?.card).toBeNull();
    expect(viewFor(s, 'p3').players[2]?.faceDown[0]?.card).toBeNull();
    expect(viewFor(s, 'p2').myHand).toEqual(getPlayer(s, 'p2').hand);
  });
});
