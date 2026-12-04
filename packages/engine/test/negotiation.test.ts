import { describe, expect, it } from 'vitest';
import { apply, eventsFor, getPlayer, viewFor } from '../src';
import type { Action, GameState } from '../src';
import { allCards, newGame, ok, playRound, rig } from './helpers';
import type { Rig } from './helpers';

/** A 5-player game (King p0 with 1000; nobles p1–p4 with 600) in round 1's negotiation phase. */
function atNegotiation(opts: Rig = {}): GameState {
  const s = rig(playRound(newGame(5, 'cards', 'p0')).state, opts);
  expect(s.phase).toBe('negotiation');
  return s;
}

type Offer = Extract<Action, { type: 'offerTrade' }>;

function offer(
  s: GameState,
  from: string,
  to: string,
  give: Offer['give'],
  ask: Offer['ask'] = { gold: 0 },
) {
  return apply(s, { type: 'offerTrade', playerId: from, to, give, ask });
}

function offered(...args: Parameters<typeof offer>): GameState {
  const r = offer(...args);
  if (!r.ok) throw new Error(r.error);
  return r.state;
}

function lastOffer(s: GameState) {
  const o = s.negotiation?.offers.at(-1);
  if (!o) throw new Error('No open offer');
  return o;
}

function accept(s: GameState, card?: string, discard?: string) {
  const o = lastOffer(s);
  return apply(s, {
    type: 'answerTrade',
    playerId: o.to,
    offerId: o.id,
    accept: true,
    ...(card && { card }),
    ...(discard && { discard }),
  });
}

function accepted(...args: Parameters<typeof accept>): GameState {
  const r = accept(...args);
  if (!r.ok) throw new Error(r.error);
  return r.state;
}

const card = (s: GameState, p: string, id: string) => {
  const c = getPlayer(s, p).hand.find((x) => x.startsWith(`${id}#`));
  if (!c) throw new Error(`${p} has no ${id}`);
  return c;
};
const hand = (s: GameState, p: string) => getPlayer(s, p).hand;
const goldOf = (s: GameState, p: string) => getPlayer(s, p).gold;

describe('negotiation phase', () => {
  it('opens with an empty ledger and closes with the phase', () => {
    const s = atNegotiation();
    expect(s.negotiation).toEqual({ received: {}, offers: [] });
    expect(ok(s, { type: 'endNegotiation' }).negotiation).toBeNull();
  });

  it('only allows deals in the negotiation phase', () => {
    const s = newGame(5, 'cards', 'p0');
    expect(offer(s, 'p1', 'p2', { gold: 100 })).toMatchObject({ ok: false });
  });

  it('moves gold once the other player accepts', () => {
    let s = offered(atNegotiation(), 'p1', 'p2', { gold: 200 });
    expect(goldOf(s, 'p1')).toBe(600);
    s = accepted(s);
    expect([goldOf(s, 'p1'), goldOf(s, 'p2')]).toEqual([400, 800]);
    expect(s.negotiation?.received).toEqual({ p2: 200 });
    expect(s.negotiation?.offers).toEqual([]);
  });

  it('trades gold both ways in one deal', () => {
    const s = accepted(offered(atNegotiation(), 'p1', 'p0', { gold: 300 }, { gold: 100 }));
    expect([goldOf(s, 'p1'), goldOf(s, 'p0')]).toEqual([400, 1200]);
    expect(s.negotiation?.received).toEqual({ p0: 300, p1: 100 });
  });

  it('caps what a player receives at 400 per phase', () => {
    let s = atNegotiation();
    expect(offer(s, 'p1', 'p2', { gold: 500 })).toMatchObject({
      ok: false,
      error: expect.stringMatching(/only receive 400/),
    });
    expect(offer(s, 'p1', 'p2', { gold: 0 }, { gold: 500 })).toMatchObject({ ok: false });
    s = accepted(offered(s, 'p1', 'p2', { gold: 300 }));
    expect(offer(s, 'p3', 'p2', { gold: 200 })).toMatchObject({
      ok: false,
      error: expect.stringMatching(/only receive 100/),
    });
    s = accepted(offered(s, 'p3', 'p2', { gold: 100 }));
    expect(s.negotiation?.received.p2).toBe(400);
  });

  it('withdraws an open offer once the cap would be broken', () => {
    let s = offered(atNegotiation(), 'p3', 'p2', { gold: 200 });
    s = offered(s, 'p1', 'p2', { gold: 300 });
    const r = accept(s);
    if (!r.ok) throw new Error(r.error);
    expect(r.state.negotiation?.offers).toEqual([]);
    expect(r.events).toContainEqual(
      expect.objectContaining({ type: 'tradeEnded', reason: 'void' }),
    );
    s = r.state;
    expect(goldOf(s, 'p3')).toBe(600);
  });

  it("can't give gold you don't have", () => {
    const s = atNegotiation({ gold: { p1: 100 } });
    expect(offer(s, 'p1', 'p2', { gold: 200 })).toMatchObject({ ok: false });
    expect(offer(s, 'p1', 'p2', { gold: 150 })).toMatchObject({ ok: false });
  });

  it('refuses empty offers and offers to yourself', () => {
    const s = atNegotiation();
    expect(offer(s, 'p1', 'p2', { gold: 0 })).toMatchObject({ ok: false });
    expect(offer(s, 'p1', 'p1', { gold: 100 })).toMatchObject({ ok: false });
  });

  it('exchanges cards 1 for 1, the recipient choosing theirs', () => {
    let s = atNegotiation({ hands: { p1: ['actors'], p2: ['tithe'] } });
    const mine = card(s, 'p1', 'actors');
    const theirs = card(s, 'p2', 'tithe');
    expect(offer(s, 'p1', 'p2', { gold: 0, card: mine })).toMatchObject({
      ok: false,
      error: expect.stringMatching(/1 for 1/),
    });
    expect(offer(s, 'p1', 'p2', { gold: 100 }, { gold: 0, card: true })).toMatchObject({
      ok: false,
    });
    s = offered(s, 'p1', 'p2', { gold: 0, card: mine }, { gold: 0, card: true });
    expect(accept(s)).toMatchObject({ ok: false, error: 'Choose the card to give' });
    const sizes = [hand(s, 'p1').length, hand(s, 'p2').length];
    s = accepted(s, theirs);
    expect(hand(s, 'p1')).toContain(theirs);
    expect(hand(s, 'p2')).toContain(mine);
    expect(hand(s, 'p1')).not.toContain(mine);
    expect([hand(s, 'p1').length, hand(s, 'p2').length]).toEqual(sizes);
  });

  it("keeps the King's cards out of exchanges, but not gold", () => {
    const s = atNegotiation();
    const kingCard = hand(s, 'p0')[0] as string;
    expect(
      offer(s, 'p0', 'p1', { gold: 0, card: kingCard }, { gold: 0, card: true }),
    ).toMatchObject({ ok: false, error: expect.stringMatching(/King/) });
    expect(
      offer(s, 'p1', 'p0', { gold: 0, card: hand(s, 'p1')[0] }, { gold: 0, card: true }),
    ).toMatchObject({ ok: false });
    expect(offer(s, 'p0', 'p1', { gold: 300 })).toMatchObject({ ok: true });
  });

  it('only allows discards as part of a deal, and refills the hand', () => {
    let s = atNegotiation({ hands: { p1: ['actors'] } });
    const c = card(s, 'p1', 'actors');
    expect(offer(s, 'p1', 'p2', { gold: 0, discard: c })).toMatchObject({
      ok: false,
      error: expect.stringMatching(/part of a deal/),
    });
    expect(offer(s, 'p1', 'p2', { gold: 100 }, { gold: 0, discard: true })).toMatchObject({
      ok: true,
    });
    s = offered(s, 'p1', 'p2', { gold: 0, discard: c }, { gold: 100 });
    const total = allCards(s).length;
    s = accepted(s);
    expect(s.decks.noble.discard).toContain(c);
    expect(hand(s, 'p1')).not.toContain(c);
    expect(hand(s, 'p1').length).toBeGreaterThanOrEqual(8);
    expect(allCards(s)).toHaveLength(total);
  });

  it('a mutual discard: both players discard a card', () => {
    let s = atNegotiation({ hands: { p1: ['actors'], p2: ['tithe'] } });
    const a = card(s, 'p1', 'actors');
    const b = card(s, 'p2', 'tithe');
    s = offered(s, 'p1', 'p2', { gold: 0, discard: a }, { gold: 0, discard: true });
    expect(accept(s)).toMatchObject({ ok: false, error: 'Choose the card to discard' });
    s = accepted(s, undefined, b);
    expect(s.decks.noble.discard.slice(-2)).toEqual([a, b]);
  });

  it('keeps Divine Right until round 3 and People’s Champion until round 4', () => {
    for (const [id, from] of [
      ['divine-right', 3],
      ['peoples-champion', 4],
    ] as const) {
      for (let round = 1; round <= 4; round++) {
        const s = atNegotiation({ hands: { p1: [id] }, round });
        const r = offer(s, 'p1', 'p2', { gold: 0, discard: card(s, 'p1', id) }, { gold: 100 });
        expect(r.ok, `${id} in round ${round}`).toBe(round >= from);
      }
    }
    // The same goes for the player discarding on the receiving end.
    let s = atNegotiation({ hands: { p2: ['divine-right'] } });
    s = offered(s, 'p1', 'p2', { gold: 100 }, { gold: 0, discard: true });
    expect(accept(s, undefined, card(s, 'p2', 'divine-right'))).toMatchObject({
      ok: false,
      error: expect.stringMatching(/last 2 rounds/),
    });
  });

  it('the Royal Bomb can be given away for nothing', () => {
    let s = atNegotiation({ hands: { p1: ['royal-bomb'] } });
    const bomb = card(s, 'p1', 'royal-bomb');
    s = accepted(offered(s, 'p1', 'p2', { gold: 0, card: bomb }));
    expect(hand(s, 'p2')).toContain(bomb);
    expect(hand(s, 'p1')).not.toContain(bomb);
    expect(hand(s, 'p1').length).toBeGreaterThanOrEqual(8);
  });

  it('the Royal Bomb can be discarded without a deal, but only in negotiation', () => {
    const playing = rig(newGame(5, 'cards', 'p0'), { hands: { p1: ['royal-bomb'] } });
    const bombAtStart = card(playing, 'p1', 'royal-bomb');
    expect(
      apply(playing, { type: 'discardBomb', playerId: 'p1', card: bombAtStart }),
    ).toMatchObject({ ok: false });

    const s = atNegotiation({ hands: { p1: ['royal-bomb', 'actors'] } });
    const bomb = card(s, 'p1', 'royal-bomb');
    expect(
      apply(s, { type: 'discardBomb', playerId: 'p1', card: card(s, 'p1', 'actors') }),
    ).toMatchObject({ ok: false });
    expect(apply(s, { type: 'discardBomb', playerId: 'p2', card: bomb })).toMatchObject({
      ok: false,
    });
    const after = ok(s, { type: 'discardBomb', playerId: 'p1', card: bomb });
    expect(after.decks.noble.discard).toContain(bomb);
    expect(hand(after, 'p1').length).toBeGreaterThanOrEqual(8);
  });

  it('declining, withdrawing and replacing offers', () => {
    let s = offered(atNegotiation(), 'p1', 'p2', { gold: 100 });
    const first = lastOffer(s);
    expect(
      apply(s, { type: 'answerTrade', playerId: 'p3', offerId: first.id, accept: true }),
    ).toMatchObject({ ok: false });
    expect(apply(s, { type: 'cancelTrade', playerId: 'p2', offerId: first.id })).toMatchObject({
      ok: false,
    });

    // A new offer to the same player replaces the old one.
    s = offered(s, 'p1', 'p2', { gold: 200 });
    expect(s.negotiation?.offers).toHaveLength(1);
    expect(lastOffer(s).give.gold).toBe(200);

    const declined = ok(s, {
      type: 'answerTrade',
      playerId: 'p2',
      offerId: lastOffer(s).id,
      accept: false,
    });
    expect(declined.negotiation?.offers).toEqual([]);
    expect(goldOf(declined, 'p2')).toBe(600);

    const withdrawn = ok(s, { type: 'cancelTrade', playerId: 'p1', offerId: lastOffer(s).id });
    expect(withdrawn.negotiation?.offers).toEqual([]);
  });

  it("voids offers that can't be kept any more", () => {
    let s = atNegotiation({ gold: { p1: 300 }, hands: { p1: ['actors'] } });
    const c = card(s, 'p1', 'actors');
    s = offered(s, 'p1', 'p3', { gold: 0, card: c }, { gold: 0, card: true });
    s = offered(s, 'p1', 'p4', { gold: 300 });
    s = offered(s, 'p1', 'p2', { gold: 0, card: c }, { gold: 0, card: true });
    expect(s.negotiation?.offers).toHaveLength(3);
    // The Actors go to p2: the same card offered to p3 is gone.
    s = accepted(s, hand(s, 'p2')[0]);
    expect(s.negotiation?.offers.map((o) => o.to)).toEqual(['p4']);
    // Paying out Bad Blood or the like leaves p1 short: the gold offer goes too.
    s = rig(s, { gold: { p1: 200 } });
    const r = apply(s, { type: 'cancelTrade', playerId: 'p1', offerId: 999 });
    expect(r.ok).toBe(false);
    const any = ok(s, {
      type: 'offerTrade',
      playerId: 'p3',
      to: 'p4',
      give: { gold: 100 },
      ask: { gold: 0 },
    });
    expect(any.negotiation?.offers.map((o) => o.to)).toEqual(['p4']);
    expect(any.negotiation?.offers[0]?.from).toBe('p3');
  });

  it('a deal can make a new King, who swaps hands and can no longer trade cards', () => {
    let s = atNegotiation({ gold: { p1: 800 }, hands: { p1: ['actors'] } });
    const c = card(s, 'p1', 'actors');
    s = offered(s, 'p1', 'p3', { gold: 0, card: c }, { gold: 0, card: true });
    s = offered(s, 'p2', 'p1', { gold: 300 });
    const r = accept(s);
    if (!r.ok) throw new Error(r.error);
    expect(r.events).toContainEqual({ type: 'kingChanged', newKing: 'p1', oldKing: 'p0' });
    expect(getPlayer(r.state, 'p1').role).toBe('king');
    expect(r.state.negotiation?.offers).toEqual([]);
  });

  it('keeps offers between the two players, and hides exchanged cards from the rest', () => {
    let s = atNegotiation({ hands: { p1: ['actors'], p2: ['tithe'] } });
    const mine = card(s, 'p1', 'actors');
    const theirs = card(s, 'p2', 'tithe');
    const r1 = offer(s, 'p1', 'p2', { gold: 100, card: mine }, { gold: 0, card: true });
    if (!r1.ok) throw new Error(r1.error);
    s = r1.state;
    expect(viewFor(s, 'p2').negotiation?.offers).toHaveLength(1);
    expect(viewFor(s, 'p3').negotiation?.offers).toEqual([]);
    expect(eventsFor(r1.events, 'p3')).toEqual([]);
    expect(eventsFor(r1.events, 'p2')).toHaveLength(1);

    const r2 = accept(s, theirs);
    if (!r2.ok) throw new Error(r2.error);
    const seen = eventsFor(r2.events, 'p3').find((e) => e.type === 'tradeCompleted');
    expect(seen).toMatchObject({ card: null, offer: { give: { card: null } }, cardsHidden: 2 });
    expect(JSON.stringify(eventsFor(r2.events, 'p3'))).not.toMatch(/actors|tithe/);
    const party = eventsFor(r2.events, 'p2').find((e) => e.type === 'tradeCompleted');
    expect(party).toMatchObject({ card: theirs, offer: { give: { card: mine } } });
  });
});
