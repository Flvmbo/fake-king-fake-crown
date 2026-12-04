// Turning engine data into words for players.

import { CARD_BY_ID, cardIdOf } from '@fkfc/engine';
import type { Effect, EventView, GameView, TradeOffer } from '@fkfc/engine';

export type Names = (id: string | null | undefined) => string;

export function namesFrom(game: GameView | null): Names {
  const map = new Map(game?.players.map((p) => [p.id, p.name]));
  return (id) => (id ? (map.get(id) ?? 'someone') : 'someone');
}

export function cardName(uid: string): string {
  return CARD_BY_ID.get(cardIdOf(uid))?.name ?? 'a card';
}

export function cardImage(uidOrId: string): string {
  return `/cards/${cardIdOf(uidOrId)}.svg`;
}

export const ROUND_WORDS = ['', 'One', 'Two', 'Three', 'Four'];

const REASONS: Record<string, string> = {
  'simultaneous King': 'to settle who becomes King',
};

/** One line for the game log, or null for events not worth showing. */
export function describe(e: EventView, n: Names, me: string | null): string | null {
  // "You" starts a sentence; "you" is used everywhere else.
  const you = (id: string | null | undefined) => (id === me ? 'You' : n(id));
  const obj = (id: string | null | undefined) => (id === me ? 'you' : n(id));
  switch (e.type) {
    case 'gameStarted':
      return `${you(e.kingId)} ${e.kingId === me ? 'are' : 'is'} dealt the King.`;
    case 'roundStarted':
      return `Round ${ROUND_WORDS[e.round]?.toLowerCase()} begins, going ${e.direction === 'clockwise' ? 'clockwise' : 'counter-clockwise'}.`;
    case 'turnStarted':
      return e.playerId === me
        ? `Your turn: ${e.plays} plays.`
        : `${n(e.playerId)}’s turn: ${e.plays} plays.`;
    case 'cardPlayed': {
      const targets = e.params.targets?.length
        ? ` on ${e.params.targets.map(you).join(' and ')}`
        : '';
      const amount = e.params.amount ? ` (${e.params.amount})` : '';
      return `${you(e.playerId)} played ${cardName(e.card)}${targets}${amount}.`;
    }
    case 'cardPlacedFaceDown':
      return e.inFrontOf === e.playerId
        ? `${you(e.playerId)} placed a card face down.`
        : `${you(e.playerId)} placed a card face down in front of ${obj(e.inFrontOf)}.`;
    case 'faceDownRemoved':
      return `${you(e.owner)} lost a face-down ${cardName(e.card)} (${e.reason}).`;
    case 'cardTaken':
      if (e.to === null)
        return `${e.card ? cardName(e.card) : 'A card'} was discarded from ${e.from === me ? 'your' : `${n(e.from)}’s`} hand.`;
      return `${you(e.to)} took ${e.card ? cardName(e.card) : 'a card'} from ${obj(e.from)}.`;
    case 'cardsRevealed':
      return e.what === 'hand'
        ? `You looked at ${n(e.of)}'s hand.`
        : `You looked at a face-down card of ${n(e.of)}.`;
    case 'deckReshuffled':
      return `The ${e.deck} deck was reshuffled.`;
    case 'goldChanged': {
      const diff = e.to - e.from;
      return `${you(e.playerId)} ${diff > 0 ? 'gained' : 'lost'} ${Math.abs(diff)} (now ${e.to}).`;
    }
    case 'diceRolled':
      return `${you(e.playerId)} rolled ${e.value} ${REASONS[e.reason] ?? `for ${e.reason}`}.`;
    case 'kingChanged':
      return `${you(e.newKing)} took the crown from ${obj(e.oldKing)}.`;
    case 'promptOpened':
      return null;
    case 'promptClosed':
      if (!e.prompt.tally) return null;
      return `Result: ${Object.entries(e.prompt.tally)
        .map(([a, c]) => `${c} × ${CHOICE_WORDS[a] ?? a}`)
        .join(', ')}.`;
    case 'effectStarted':
      return effectText(e.effect, n, me);
    case 'effectEnded':
      return `${effectName(e.effect)} ended: ${e.reason}.`;
    case 'social':
      return e.text;
    case 'blocked':
      return e.reason + '.';
    case 'tradeOffered':
      return e.offer.from === me
        ? `You made ${n(e.offer.to)} an offer.`
        : `${n(e.offer.from)} made you an offer.`;
    case 'tradeEnded': {
      const { from, to } = e.offer;
      if (e.reason === 'declined')
        return from === me ? `${n(to)} declined your offer.` : `You declined ${n(from)}’s offer.`;
      if (e.reason === 'cancelled')
        return from === me
          ? `You withdrew your offer to ${n(to)}.`
          : `${n(from)} withdrew their offer.`;
      return from === me
        ? `Your offer to ${n(to)} no longer works, so it was withdrawn.`
        : `${n(from)}’s offer no longer works, so it was withdrawn.`;
    }
    case 'tradeCompleted': {
      const { from, to, give, ask } = e.offer;
      const out: string[] = [];
      if (give.gold) out.push(`${you(from)} paid ${obj(to)} ${give.gold}.`);
      if (ask.gold) out.push(`${you(to)} paid ${obj(from)} ${ask.gold}.`);
      if (give.card && e.card)
        out.push(`${you(from)} swapped ${cardName(give.card)} for ${cardName(e.card)}.`);
      else if (give.card) out.push(`${you(from)} gave ${obj(to)} ${cardName(give.card)}.`);
      else if (e.cardsHidden === 2) out.push('They swapped a card each.');
      else if (e.cardsHidden === 1) out.push(`${you(from)} gave ${obj(to)} a card.`);
      if (give.discard) out.push(`${you(from)} discarded ${cardName(give.discard)}.`);
      if (e.discard) out.push(`${you(to)} discarded ${cardName(e.discard)}.`);
      return `Deal between ${obj(from)} and ${obj(to)}: ${out.join(' ')}`;
    }
    case 'cardDiscarded':
      return `${you(e.playerId)} discarded ${cardName(e.card)}.`;
    case 'phaseChanged':
      return e.phase === 'negotiation' ? 'Negotiation: make your deals.' : null;
    case 'gameEnded':
      return `${you(e.winner)} won the crown.`;
    default:
      return null;
  }
}

/** Cards an event names that this player may see, for tappable thumbnails in the log. */
export function cardsIn(e: EventView): string[] {
  const out: (string | null | undefined)[] = [];
  switch (e.type) {
    case 'cardPlayed':
    case 'faceDownRemoved':
    case 'cardDiscarded':
      out.push(e.card);
      break;
    case 'cardTaken':
      out.push(e.card);
      break;
    case 'tradeCompleted':
      out.push(e.offer.give.card, e.card, e.offer.give.discard, e.discard);
      break;
  }
  return [...new Set(out.filter((c): c is string => !!c))];
}

function and(items: string[]): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;
}

/** An offer in words, from the viewer's side of it. */
export function dealText(o: TradeOffer, n: Names, me: string | null): string {
  const mine = o.from === me;
  const gives = [
    ...(o.give.gold ? [`${o.give.gold} gold`] : []),
    ...(o.give.card ? [cardName(o.give.card)] : []),
  ];
  const whose = mine ? 'their' : 'your';
  const asks = [
    ...(o.ask.gold ? [`${o.ask.gold} gold`] : []),
    ...(o.ask.card ? [`a card of ${whose} choice`] : []),
    ...(o.ask.discard ? [`a discard of ${whose} choice`] : []),
  ];
  const out: string[] = [];
  if (mine) {
    if (gives.length) out.push(`You give ${n(o.to)} ${and(gives)}.`);
    if (o.give.discard) out.push(`You discard ${cardName(o.give.discard)}.`);
    out.push(asks.length ? `You ask for ${and(asks)}.` : 'You ask for nothing back.');
  } else {
    if (gives.length) out.push(`${n(o.from)} gives you ${and(gives)}.`);
    if (o.give.discard) out.push(`${n(o.from)} discards ${cardName(o.give.discard)}.`);
    out.push(asks.length ? `In return: ${and(asks)}.` : 'Nothing asked in return.');
  }
  return out.join(' ');
}

/** Button text for a prompt answer. Player ids and hand positions are handled by the caller. */
export const CHOICE_WORDS: Record<string, string> = {
  support: 'Support',
  pass: 'Pass',
  agree: 'Agree',
  disagree: 'Disagree',
  refuse: 'Refuse',
  comply: 'I did it',
  gain: 'They gain 100',
  lose: 'They lose 200',
  yes: 'Yes',
  no: 'No',
  raise: 'Raise my hand',
  'keep down': 'Keep my hand down',
  oppose: 'Oppose the King',
  pay: 'I pay 100',
  king: 'The King pays',
  lose200: 'I lose 200',
  give100: 'They lose 100 to the King',
  none: "Don't take one",
};

export function effectName(e: Effect): string {
  return {
    badBlood: 'Bad Blood',
    indebted: 'Indebted',
    hindsight: 'Hindsight',
    scout: 'Scout',
    isolation: 'Isolation',
    kingsEye: "King's Eye",
    shiftingTides: 'Shifting Tides',
  }[e.kind];
}

export function effectText(e: Effect, n: Names, me: string | null): string {
  const who = (id: string) => (id === me ? 'you' : n(id));
  const whose = (id: string) => (id === me ? 'your' : `${n(id)}’s`);
  switch (e.kind) {
    case 'badBlood':
      return `Bad Blood: 200 a round to ${who(e.owner)}, until one of ${who(e.a)} and ${who(e.b)} pays the other 200.`;
    case 'indebted':
      return `Indebted: 100 a round from ${who(e.debtor)} to ${who(e.creditor)}, until someone else pays ${who(e.creditor)} 200.`;
    case 'hindsight':
      return `Hindsight: ${whose(e.owner)} bet that ${who(e.target)} will play Betrayal by the end of round ${e.expiresRound}.`;
    case 'scout':
      return `Scout: ${whose(e.owner)} bet that ${who(e.target)} will be King by the end of round ${e.expiresRound}.`;
    case 'isolation':
      return e.mode === 'hand'
        ? `Isolation: nobody can look at ${whose(e.owner)} cards.`
        : `Isolation: nobody can take ${whose(e.owner)} gold, except by Betrayal.`;
    case 'kingsEye':
      return `King’s Eye: a noble who looks at ${whose(e.protected)} cards or takes ${whose(e.protected)} gold pays 100.`;
    case 'shiftingTides':
      return `Shifting Tides: ${who(e.a)} and ${who(e.b)} can only take gold from each other.`;
  }
}
