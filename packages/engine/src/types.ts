import type { Deck } from './cards/catalogue';

export type PlayerId = string;
export type Role = 'king' | 'noble';
export type Direction = 'clockwise' | 'counterclockwise';
export type Phase = 'playing' | 'negotiation' | 'ended';

/**
 * One physical card: `<cardId>#<n>`, e.g. `actors#2`. Unique across the whole game, so
 * cards can be tracked (and conserved) as they move between decks, hands and discards.
 */
export type CardUid = string;

/** A card lying face down in front of a player: a real Knight or a bluff. */
export interface FaceDown {
  card: CardUid;
  /** Who put it there. The King's Knight is placed in front of a noble, who can't look at it. */
  placedBy: PlayerId;
}

export interface Player {
  id: PlayerId;
  name: string;
  /** Position around the table, 0..n-1. Seat order is turn order (clockwise = ascending). */
  seat: number;
  role: Role;
  gold: number;
  hand: CardUid[];
  faceDown: FaceDown[];
  /** Cards kept face up in front of the player until they resolve (Hindsight, Scout). */
  front: CardUid[];
}

export interface Pile {
  draw: CardUid[];
  discard: CardUid[];
}

/** What the player decided when playing a card. Which fields matter depends on the card. */
export interface PlayParams {
  /** Dotted-line cards: 0 = the top option, 1 = the bottom option. */
  option?: 0 | 1;
  /** Chosen players, in the order the card names them. */
  targets?: PlayerId[];
  /** Chosen gold amount (Shadow Deal, Loyal Dog). */
  amount?: number;
  /** Sub Rosa (noble), option 1: which of the target's face-down cards to look at. */
  slot?: number;
}

/** A card in the middle of resolving: the play plus whatever the card has worked out so far. */
export interface Resolution extends PlayParams {
  by: PlayerId;
  card: CardUid;
  cardId: string;
  data: Record<string, unknown>;
}

export type PromptKind = 'choose' | 'vote' | 'support' | 'react';

/** A question the game is waiting on. Players answer with one of their allowed choices. */
export interface Prompt {
  id: number;
  kind: PromptKind;
  /** What to show, e.g. "Will you support this Betrayal?" */
  text: string;
  /** Allowed answers per addressed player. The keys are the players who may answer. */
  choices: Record<PlayerId, string[]>;
  /** Answer used for anyone who hasn't answered when the server times the prompt out. */
  defaults: Record<PlayerId, string>;
  answers: Record<PlayerId, string>;
  /** Support windows close as soon as this many players have answered 'support'. */
  needed?: number;
  /** Votes stay hidden from other players until the prompt closes. */
  secret?: boolean;
}

export interface Pending extends Resolution {
  /** The card's step to run once the prompt closes. */
  step: string;
  prompt: Prompt;
}

export type Effect =
  | { id: number; kind: 'badBlood'; owner: PlayerId; a: PlayerId; b: PlayerId }
  | { id: number; kind: 'indebted'; creditor: PlayerId; debtor: PlayerId }
  | {
      id: number;
      kind: 'hindsight' | 'scout';
      owner: PlayerId;
      target: PlayerId;
      card: CardUid;
      /** Resolves (as a loss, unless it already paid out) at the end of this round. */
      expiresRound: number;
    }
  | {
      id: number;
      kind: 'isolation';
      owner: PlayerId;
      mode: 'hand' | 'gold';
      /** Turn ends of the owner still to pass before it wears off. */
      turnEndsLeft: number;
    }
  | { id: number; kind: 'kingsEye'; owner: PlayerId; protected: PlayerId }
  | { id: number; kind: 'shiftingTides'; owner: PlayerId; a: PlayerId; b: PlayerId };

/**
 * A deal offered in the negotiation phase. The offerer names what they give; for what they
 * ask, the other player picks the card (and the discard) when accepting, since the offerer
 * can't see their hand. Cards are exchanged 1 for 1, except that the Royal Bomb can be given
 * away for nothing. Discards are only allowed as part of a deal.
 */
export interface TradeOffer {
  id: number;
  from: PlayerId;
  to: PlayerId;
  give: { gold: number; card: CardUid | null; discard: CardUid | null };
  ask: { gold: number; card: boolean; discard: boolean };
}

export interface Negotiation {
  /** Gold each player has received through deals this phase (at most 400). */
  received: Record<PlayerId, number>;
  /** Open offers; only one per offerer and recipient. */
  offers: TradeOffer[];
}

/** Everyone's gold and who is King at one moment, for the end-of-game recap. */
export interface TimelinePoint {
  /** What happened just before: a turn starting, a new King, or the end of the game. */
  kind: 'start' | 'turn' | 'king' | 'end';
  round: number;
  /** Whose turn it is (kind 'turn'), or the new King (kind 'king'). */
  playerId: PlayerId | null;
  king: PlayerId;
  gold: Record<PlayerId, number>;
}

export interface GameState {
  /** Ordered by seat: players[i].seat === i always holds. */
  players: Player[];
  decks: Record<Deck, Pile>;
  /** 1..4 */
  round: number;
  direction: Direction;
  phase: Phase;
  /** Number of turns already completed in this round's playing phase. */
  turnIndex: number;
  /** Seat the King occupied when the round's playing phase began; turns count from here. */
  roundStartSeat: number;
  /** Player whose turn it is during the playing phase, or null outside it. */
  activePlayer: PlayerId | null;
  playsRemaining: number;
  /** Cards to draw once the active player has made all their plays. */
  drawsOwed: number;
  /** Helping Hand has been played this turn (only one per turn; see RULINGS.md). */
  helpingHandUsed: boolean;
  /** A card waiting on players' answers. Nothing else can be played until it resolves. */
  pending: Pending | null;
  effects: Effect[];
  /** Deals during the negotiation phase, or null outside it. */
  negotiation: Negotiation | null;
  /** Gold and crown over the game, for the recap. */
  timeline: TimelinePoint[];
  nextId: number;
  rng: number;
  /** Test hook: when non-empty, dice rolls are taken from the front of this list. */
  forcedDice?: number[];
  winner: PlayerId | null;
}

export type Action =
  | ({ type: 'playCard'; playerId: PlayerId; card: CardUid; faceDown?: boolean } & PlayParams)
  | { type: 'answerPrompt'; playerId: PlayerId; answer: string }
  /** The server's prompt timer ran out: anyone who hasn't answered gets their default. */
  | { type: 'promptTimeout' }
  /** Bad Blood: one of the two nobles pays the other 200 to end it. Any time. */
  | { type: 'settleBadBlood'; playerId: PlayerId; effectId: number }
  /** Indebted: another player pays the creditor 200 to free the debtor. Any time. */
  | { type: 'freeDebtor'; playerId: PlayerId; effectId: number }
  /** Ends the negotiation phase. The server dispatches this when the 2:00 timer runs out. */
  | { type: 'endNegotiation' }
  /** The server's turn timer ran out: the active player's remaining plays go face down. */
  | { type: 'turnTimeout' }
  /** Negotiation: offer a deal to one player, replacing any earlier offer to them. */
  | {
      type: 'offerTrade';
      playerId: PlayerId;
      to: PlayerId;
      give: { gold: number; card?: CardUid | null; discard?: CardUid | null };
      ask: { gold: number; card?: boolean; discard?: boolean };
    }
  /** Negotiation: the recipient accepts (naming the card and discard asked for) or declines. */
  | {
      type: 'answerTrade';
      playerId: PlayerId;
      offerId: number;
      accept: boolean;
      card?: CardUid | null;
      discard?: CardUid | null;
    }
  /** Negotiation: the offerer withdraws an offer. */
  | { type: 'cancelTrade'; playerId: PlayerId; offerId: number }
  /** Negotiation: the Royal Bomb's holder may discard it, no deal needed. */
  | { type: 'discardBomb'; playerId: PlayerId; card: CardUid };

export type GameEvent =
  | { type: 'gameStarted'; kingId: PlayerId }
  | { type: 'roundStarted'; round: number; direction: Direction }
  | { type: 'turnStarted'; playerId: PlayerId; plays: number }
  | { type: 'cardPlayed'; playerId: PlayerId; card: CardUid; params: PlayParams }
  /** Public: the card's identity is not part of the event. */
  | { type: 'cardPlacedFaceDown'; playerId: PlayerId; inFrontOf: PlayerId }
  | { type: 'faceDownRemoved'; owner: PlayerId; card: CardUid; reason: string }
  | { type: 'cardsDrawn'; playerId: PlayerId; count: number }
  | { type: 'cardTaken'; from: PlayerId; to: PlayerId | null; card: CardUid }
  /** Private to `to`: cards they were allowed to look at. */
  | {
      type: 'cardsRevealed';
      to: PlayerId;
      of: PlayerId;
      what: 'hand' | 'faceDown';
      cards: CardUid[];
    }
  | { type: 'deckReshuffled'; deck: Deck }
  | { type: 'goldChanged'; playerId: PlayerId; from: number; to: number }
  | { type: 'diceRolled'; playerId: PlayerId; value: number; reason: string }
  | { type: 'kingChanged'; newKing: PlayerId; oldKing: PlayerId }
  | { type: 'promptOpened'; prompt: Prompt }
  | { type: 'promptAnswered'; promptId: number; playerId: PlayerId }
  | { type: 'promptClosed'; prompt: Prompt }
  | { type: 'effectStarted'; effect: Effect }
  | { type: 'effectEnded'; effect: Effect; reason: string }
  /** Something a card asks the players to do out loud, with no in-game consequence. */
  | { type: 'social'; text: string; players: PlayerId[] }
  | { type: 'blocked'; playerId: PlayerId; reason: string }
  /** Private to the two players. */
  | { type: 'tradeOffered'; offer: TradeOffer }
  /** Private to the two players. */
  | { type: 'tradeEnded'; offer: TradeOffer; reason: 'declined' | 'cancelled' | 'void' }
  /**
   * Public, but the exchanged cards are only shown to the two players. `card` and `discard`
   * are the recipient's (asked-for) cards; discarded cards are public.
   */
  | {
      type: 'tradeCompleted';
      offer: TradeOffer;
      card: CardUid | null;
      discard: CardUid | null;
    }
  | { type: 'cardDiscarded'; playerId: PlayerId; card: CardUid }
  | { type: 'turnTimedOut'; playerId: PlayerId }
  | { type: 'phaseChanged'; phase: Phase; round: number }
  | { type: 'gameEnded'; winner: PlayerId };

/**
 * The game just before the action's first dice roll, and how many of its events came before
 * it. The server shows this while players throw their dice, and the rest once they land.
 */
export interface BeforeDice {
  state: GameState;
  events: number;
}

export type ApplyResult =
  | { ok: true; state: GameState; events: GameEvent[]; beforeDice?: BeforeDice }
  | { ok: false; error: string };

/** Mutable working context used inside the engine while one action is applied. */
export interface Ctx {
  state: GameState;
  events: GameEvent[];
  beforeDice?: BeforeDice;
}
