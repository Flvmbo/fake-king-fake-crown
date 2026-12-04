// The cunning bot: for each move it could make, it plays the move out on several imagined
// copies of the game (see sandbox.ts) and picks the move that leaves it best placed. One
// simple rule covers every card, every question and every deal.

import { cardIdOf, getPlayer, playInputs } from '@fkfc/engine';
import type { Action, GameState, PlayParams, PlayerId } from '@fkfc/engine';
import { determinize, holdValue, playOut, score } from './sandbox';
import type { Rand } from './sandbox';

export interface CunningOptions {
  rand?: Rand;
  /** Time to think about one decision. */
  budgetMs?: number;
  /** Imagined copies of the game each move is tried on, at most. */
  samples?: number;
  /** Offers this bot has made so far in this negotiation phase. */
  offersMade?: number;
}

const DEFAULTS = { budgetMs: 45, samples: 8 };

/** A small seeded RNG, so each imagined copy answers questions the same way for every move. */
function seeded(seed: number): Rand {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Trial {
  copy: GameState;
  seed: number;
}

interface Scored {
  action: Action;
  total: number;
  n: number;
  mean: number;
  /** Scores for the other side of a deal (offers only). */
  them?: number;
}

/** Cards the bot has been shown: everything named in deals it is part of. */
function pinnedFor(s: GameState, me: PlayerId): Set<string> {
  const out = new Set<string>();
  for (const o of s.negotiation?.offers ?? []) {
    if (o.to !== me && o.from !== me) continue;
    if (o.give.card) out.add(o.give.card);
    if (o.give.discard) out.add(o.give.discard);
  }
  return out;
}

class Thinker {
  readonly rand: Rand;
  readonly deadline: number;
  readonly maxSamples: number;
  private readonly trials: Trial[] = [];
  private readonly pinned: Set<string>;

  constructor(
    readonly s: GameState,
    readonly me: PlayerId,
    opts: CunningOptions,
  ) {
    this.rand = opts.rand ?? Math.random;
    this.deadline = performance.now() + (opts.budgetMs ?? DEFAULTS.budgetMs);
    this.maxSamples = opts.samples ?? DEFAULTS.samples;
    this.pinned = pinnedFor(s, me);
  }

  /** Imagined copy `i` of the game (made on first use). */
  trial(i: number): Trial {
    while (this.trials.length <= i) {
      this.trials.push({
        copy: determinize(this.s, this.me, this.rand, this.pinned),
        seed: Math.floor(this.rand() * 2 ** 32),
      });
    }
    return this.trials[i]!;
  }

  /** The score of `action` on copy `i`, for `who` (default: the bot); null if not legal. */
  run(action: Action | null, i: number, who: PlayerId = this.me): number | null {
    const { copy, seed } = this.trial(i);
    if (!action) return score(copy, who);
    const after = playOut(copy, action, seeded(seed));
    return after ? score(after, who) : null;
  }

  /**
   * Scores every candidate, spending more copies on the promising ones while time allows
   * (a few copies each, then the better half gets more, and so on). Best first.
   */
  rank(actions: Action[]): Scored[] {
    const alive: Scored[] = [];
    for (const action of actions) {
      const v = this.run(action, 0);
      if (v !== null) alive.push({ action, total: v, n: 1, mean: v });
    }
    const done: Scored[] = [];
    let n = 1;
    while (alive.length > 0 && n < this.maxSamples && performance.now() < this.deadline) {
      const target = Math.min(this.maxSamples, n * 2);
      for (const c of alive) {
        for (let i = c.n; i < target && performance.now() < this.deadline; i++) {
          const v = this.run(c.action, i);
          if (v === null) continue;
          c.total += v;
          c.n++;
        }
        c.mean = c.total / c.n;
      }
      n = target;
      alive.sort((a, b) => b.mean - a.mean);
      if (alive.length > 2) done.push(...alive.splice(Math.ceil(alive.length / 2)));
    }
    // A little noise, so the bot isn't perfectly predictable.
    const all = [...alive, ...done.reverse()];
    for (const c of all) c.mean += (this.rand() - 0.5) * 30;
    return all.sort((a, b) => b.mean - a.mean);
  }

  /** The average score of doing nothing, over the same copies. */
  baseline(samples = 4, who: PlayerId = this.me): number {
    let total = 0;
    for (let i = 0; i < samples; i++) total += this.run(null, i, who)!;
    return total / samples;
  }
}

// ---------------------------------------------------------------------------------------
// Moves

/** Up to `cap` choices of targets for a card: the richest first, then a few others. */
function targetSets(
  s: GameState,
  me: PlayerId,
  inputs: ReturnType<typeof playInputs>,
  rand: Rand,
  cap: number,
): PlayerId[][] {
  const lists = inputs.targets.map((t) =>
    s.players
      .filter((p) => {
        if ((t.kind === 'other' || t.kind === 'otherNoble') && p.id === me) return false;
        if ((t.kind === 'noble' || t.kind === 'otherNoble') && p.role !== 'noble') return false;
        return true;
      })
      .sort((a, b) => b.gold - a.gold)
      .map((p) => p.id),
  );
  if (lists.length === 0) return [[]];
  if (lists.some((l) => l.length === 0)) return [];
  let combos: PlayerId[][] = [[]];
  for (const list of lists) {
    const next: PlayerId[][] = [];
    for (const c of combos)
      for (const id of list) if (inputs.allowSameTarget || !c.includes(id)) next.push([...c, id]);
    combos = next;
  }
  if (combos.length <= cap) return combos;
  // Keep the first few (aimed at the richest) and a random handful of the rest.
  const head = combos.slice(0, Math.ceil(cap / 2));
  const rest = combos.slice(head.length);
  while (head.length < cap && rest.length > 0) {
    head.push(rest.splice(Math.floor(rand() * rest.length), 1)[0]!);
  }
  return head;
}

function turnCandidates(s: GameState, me: PlayerId, rand: Rand): Action[] {
  const player = getPlayer(s, me);
  const out: Action[] = [];
  const seen = new Set<string>();
  for (const card of player.hand) {
    const cardId = cardIdOf(card);
    if (seen.has(cardId)) continue;
    seen.add(cardId);
    const base = playInputs(cardId);
    if (base.faceDownOnly) continue;
    for (const option of base.hasOptions ? ([0, 1] as const) : [undefined]) {
      const inputs = playInputs(cardId, option);
      for (const targets of targetSets(s, me, inputs, rand, 6)) {
        for (const amount of inputs.amounts ?? [undefined]) {
          const params: PlayParams = {
            ...(option !== undefined && { option }),
            ...(targets.length > 0 && { targets }),
            ...(amount !== undefined && { amount }),
            ...(inputs.slot && { slot: 0 }),
          };
          out.push({ type: 'playCard', playerId: me, card, ...params });
        }
      }
    }
  }
  return out;
}

/** Face-down plays worth considering: a real Knight, and a bluff with the least useful card. */
function faceDownCandidates(s: GameState, me: PlayerId): Action[] {
  const player = getPlayer(s, me);
  const usable = player.hand.filter((c) => cardIdOf(c) !== 'royal-bomb');
  if (usable.length === 0) return [];
  const knight = usable.find((c) => ['knight', 'k-knight'].includes(cardIdOf(c)));
  const bluff = [...usable].sort((a, b) => holdValue(a) - holdValue(b))[0]!;
  const cards = [...new Set([knight, bluff].filter((c): c is string => !!c))];
  const nobles = s.players
    .filter((p) => p.role === 'noble' && p.id !== me)
    .sort((a, b) => a.gold - b.gold)
    .map((p) => p.id);
  const out: Action[] = [];
  for (const card of cards) {
    if (player.role === 'king') {
      // The King's Knight guards a noble: the poorest (least threat) or the richest.
      for (const t of [...new Set([nobles[0], nobles.at(-1)])].filter(Boolean))
        out.push({ type: 'playCard', playerId: me, card, faceDown: true, targets: [t!] });
    } else out.push({ type: 'playCard', playerId: me, card, faceDown: true });
  }
  return out;
}

function isFaceDown(a: Action): boolean {
  return a.type === 'playCard' && !!a.faceDown;
}

/** The bot's turn: every play it could make, best first; the last ones are always legal. */
function turnMoves(s: GameState, me: PlayerId, opts: CunningOptions): Action[] {
  const t = new Thinker(s, me, opts);
  const ranked = t.rank([...turnCandidates(s, me, t.rand), ...faceDownCandidates(s, me)]);
  const actions = ranked.map((r) => r.action);
  // Now and then, bluff: a face-down card nearly as good as the best play goes first.
  const best = ranked[0];
  const fd = ranked.find((r) => isFaceDown(r.action));
  if (best && fd && fd !== best && best.mean - fd.mean < 100 && t.rand() < 0.15) {
    actions.splice(actions.indexOf(fd.action), 1);
    actions.unshift(fd.action);
  }
  actions.push({ type: 'turnTimeout' });
  return actions;
}

function promptMoves(s: GameState, me: PlayerId, opts: CunningOptions): Action[] {
  const choices = s.pending?.prompt.choices[me] ?? [];
  const t = new Thinker(s, me, opts);
  const ranked = t.rank(
    choices.map((answer) => ({ type: 'answerPrompt', playerId: me, answer }) as Action),
  );
  return ranked.map((r) => r.action);
}

// ---------------------------------------------------------------------------------------
// Negotiation

/** Answers to an offer made to the bot: decline, or accept with each card it could give. */
function answerCandidates(s: GameState, me: PlayerId, offerId: number): Action[] {
  const offer = s.negotiation!.offers.find((o) => o.id === offerId)!;
  const hand = getPlayer(s, me).hand;
  const out: Action[] = [{ type: 'answerTrade', playerId: me, offerId, accept: false }];
  const cards = offer.ask.card ? [...new Set(hand)].slice(0, 8) : [null];
  for (const card of cards) {
    const rest = hand.filter((c) => c !== card).sort((a, b) => holdValue(a) - holdValue(b));
    const discard = offer.ask.discard ? (rest[0] ?? null) : null;
    out.push({
      type: 'answerTrade',
      playerId: me,
      offerId,
      accept: true,
      ...(card && { card }),
      ...(discard && { discard }),
    });
  }
  return out;
}

/**
 * Offers the bot could make: a card swap with another noble, sweetened with gold or asking
 * for some. Only nobles swap cards (the King's deck is different), so the King doesn't offer.
 */
function offerCandidates(s: GameState, me: PlayerId): Action[] {
  const self = getPlayer(s, me);
  if (self.role !== 'noble' || !s.negotiation) return [];
  const mine = [...self.hand]
    .filter((c) => cardIdOf(c) !== 'royal-bomb')
    .sort((a, b) => holdValue(a) - holdValue(b))[0];
  if (!mine) return [];
  const out: Action[] = [];
  for (const p of s.players) {
    if (p.id === me || p.role !== 'noble' || p.hand.length === 0) continue;
    if (s.negotiation.offers.some((o) => o.from === me && o.to === p.id)) continue;
    for (const [give, ask] of [
      [0, 0],
      [100, 0],
      [0, 100],
    ] as const) {
      out.push({
        type: 'offerTrade',
        playerId: me,
        to: p.id,
        give: { gold: give, card: mine },
        ask: { gold: ask, card: true },
      });
    }
  }
  return out;
}

/**
 * The deal as it would go if accepted: the offer, then the other player giving a card from
 * their (imagined) hand. Scored for both sides, so the bot only offers deals worth taking.
 */
function scoreOffer(t: Thinker, offer: Extract<Action, { type: 'offerTrade' }>, samples: number) {
  let mine = 0;
  let theirs = 0;
  let n = 0;
  for (let i = 0; i < samples && (i < 2 || performance.now() < t.deadline); i++) {
    const made = playOut(t.trial(i).copy, offer, t.rand);
    const sent = made?.negotiation?.offers.find(
      (o) => o.from === offer.playerId && o.to === offer.to,
    );
    if (!made || !sent) return null;
    const card = getPlayer(made, offer.to).hand[0] ?? null;
    const done = playOut(
      made,
      { type: 'answerTrade', playerId: offer.to, offerId: sent.id, accept: true, card },
      t.rand,
    );
    if (!done) continue;
    mine += score(done, t.me);
    theirs += score(done, offer.to);
    n++;
  }
  return n === 0 ? null : { mine: mine / n, theirs: theirs / n };
}

function negotiationMoves(s: GameState, me: PlayerId, opts: CunningOptions): Action[] {
  const n = s.negotiation!;
  // Offers made to the bot come first.
  const incoming = n.offers.find((o) => o.to === me);
  if (incoming) {
    const t = new Thinker(s, me, opts);
    const ranked = t.rank(answerCandidates(s, me, incoming.id));
    const decline = ranked.find((r) => r.action.type === 'answerTrade' && !r.action.accept);
    const best = ranked[0];
    // Only take a deal that clearly helps.
    if (best && decline && best !== decline && best.mean - decline.mean > 15) return [best.action];
    return decline ? [decline.action] : [];
  }

  const anyTime = anyTimeMoves(s, me, opts);
  if (anyTime.length > 0) return anyTime;

  // A Royal Bomb can only be discarded now; worth it if holding it scores worse.
  const bomb = getPlayer(s, me).hand.find((c) => cardIdOf(c) === 'royal-bomb');
  if (bomb) {
    const t = new Thinker(s, me, { ...opts, budgetMs: 15 });
    const r = t.rank([{ type: 'discardBomb', playerId: me, card: bomb }]);
    if (r[0] && r[0].mean - t.baseline() > 40) return [r[0].action];
  }

  // Then perhaps an offer of its own: at most two a phase, now and then.
  if ((opts.offersMade ?? 0) >= 2) return [];
  const rand = opts.rand ?? Math.random;
  if (rand() > 0.5) return [];
  const t = new Thinker(s, me, { ...opts, budgetMs: 30 });
  const baseMine = t.baseline(3);
  let best: { action: Action; gain: number } | null = null;
  for (const offer of offerCandidates(s, me)) {
    if (performance.now() > t.deadline) break;
    if (offer.type !== 'offerTrade') continue;
    const r = scoreOffer(t, offer, 3);
    if (!r) continue;
    const baseTheirs = t.baseline(3, offer.to);
    const gain = r.mine - baseMine;
    // Worth making only if it helps the bot and the other side might well say yes.
    if (gain > 4 && r.theirs - baseTheirs > -25 && (!best || gain > best.gain))
      best = { action: offer, gain };
  }
  return best ? [best.action] : [];
}

// ---------------------------------------------------------------------------------------
// Any time: settling Bad Blood, freeing a debtor

function anyTimeMoves(s: GameState, me: PlayerId, opts: CunningOptions): Action[] {
  if (s.pending) return [];
  const options: Action[] = [];
  for (const e of s.effects) {
    if (e.kind === 'badBlood' && (e.a === me || e.b === me))
      options.push({ type: 'settleBadBlood', playerId: me, effectId: e.id });
    if (e.kind === 'indebted' && e.debtor !== me && e.creditor !== me)
      options.push({ type: 'freeDebtor', playerId: me, effectId: e.id });
  }
  if (options.length === 0 || getPlayer(s, me).gold < 200) return [];
  const t = new Thinker(s, me, { ...opts, budgetMs: 15, samples: 4 });
  const base = t.baseline();
  const ranked = t.rank(options);
  return ranked[0] && ranked[0].mean - base > 40 ? [ranked[0].action] : [];
}

/**
 * The cunning bot's moves right now, best first, for the room to try in order. Empty when
 * there is nothing it wants to do.
 */
export function cunningMoves(s: GameState, me: PlayerId, opts: CunningOptions = {}): Action[] {
  if (s.phase === 'ended') return [];
  const prompt = s.pending?.prompt;
  if (prompt) {
    if (!prompt.choices[me] || me in prompt.answers) return [];
    return promptMoves(s, me, opts);
  }
  if (s.phase === 'negotiation') return negotiationMoves(s, me, opts);
  if (s.phase === 'playing' && s.activePlayer === me) return turnMoves(s, me, opts);
  return anyTimeMoves(s, me, opts);
}
