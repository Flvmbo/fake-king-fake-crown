// What one player is allowed to see. The server sends each player only their own view and
// their own filtered events: never other hands, face-down identities, deck order, the RNG,
// other players' prompt choices, or secret votes before they're counted.

import type {
  CardUid,
  Direction,
  Effect,
  GameEvent,
  GameState,
  Phase,
  PlayParams,
  PlayerId,
  Prompt,
  PromptKind,
  Role,
  TimelinePoint,
  TradeOffer,
} from './types';

export interface FaceDownView {
  placedBy: PlayerId;
  /** Only the player who placed it knows what it is. */
  card: CardUid | null;
}

export interface PlayerView {
  id: PlayerId;
  name: string;
  seat: number;
  role: Role;
  gold: number;
  handCount: number;
  faceDown: FaceDownView[];
  front: CardUid[];
}

export interface PromptView {
  id: number;
  kind: PromptKind;
  text: string;
  /** Everyone the prompt is waiting on or has heard from. */
  addressed: PlayerId[];
  answered: PlayerId[];
  /** Your allowed answers, if you are asked and haven't answered yet. */
  myChoices: string[] | null;
  myAnswer: string | null;
  /** Other players' answers, unless the vote is secret. */
  answers: Record<PlayerId, string> | null;
  needed: number | null;
  secret: boolean;
}

export interface PendingView {
  by: PlayerId;
  card: CardUid;
  cardId: string;
  params: PlayParams;
  prompt: PromptView;
}

export interface NegotiationView {
  /** Gold each player has received through deals this phase. */
  received: Record<PlayerId, number>;
  /** Only the offers you made or were made to you. */
  offers: TradeOffer[];
}

export interface GameView {
  /** The viewer, or null for a spectator. */
  me: PlayerId | null;
  myHand: CardUid[];
  players: PlayerView[];
  decks: Record<'noble' | 'king', { drawCount: number; discard: CardUid[] }>;
  round: number;
  direction: Direction;
  phase: Phase;
  activePlayer: PlayerId | null;
  playsRemaining: number;
  helpingHandUsed: boolean;
  pending: PendingView | null;
  effects: Effect[];
  negotiation: NegotiationView | null;
  /** Gold and crown over the game so far (all public). */
  timeline: TimelinePoint[];
  winner: PlayerId | null;
}

function promptView(p: Prompt, me: PlayerId | null): PromptView {
  const addressed = Object.keys(p.choices);
  const answered = addressed.filter((id) => id in p.answers);
  const mine = me !== null && me in p.choices;
  return {
    id: p.id,
    kind: p.kind,
    text: p.text,
    addressed,
    answered,
    myChoices: mine && !(me in p.answers) ? [...(p.choices[me] as string[])] : null,
    myAnswer: me !== null ? (p.answers[me] ?? null) : null,
    answers: p.secret ? null : { ...p.answers },
    needed: p.needed ?? null,
    secret: !!p.secret,
  };
}

export function viewFor(state: GameState, me: PlayerId | null): GameView {
  const pending = state.pending;
  const viewer = me === null ? undefined : state.players.find((p) => p.id === me);
  return {
    me: viewer ? viewer.id : null,
    myHand: viewer ? [...viewer.hand] : [],
    players: state.players.map((p) => ({
      id: p.id,
      name: p.name,
      seat: p.seat,
      role: p.role,
      gold: p.gold,
      handCount: p.hand.length,
      faceDown: p.faceDown.map((f) => ({
        placedBy: f.placedBy,
        card: viewer && f.placedBy === viewer.id ? f.card : null,
      })),
      front: [...p.front],
    })),
    decks: {
      noble: { drawCount: state.decks.noble.draw.length, discard: [...state.decks.noble.discard] },
      king: { drawCount: state.decks.king.draw.length, discard: [...state.decks.king.discard] },
    },
    round: state.round,
    direction: state.direction,
    phase: state.phase,
    activePlayer: state.activePlayer,
    playsRemaining: state.playsRemaining,
    helpingHandUsed: state.helpingHandUsed,
    pending: pending
      ? {
          by: pending.by,
          card: pending.card,
          cardId: pending.cardId,
          params: {
            ...(pending.option !== undefined && { option: pending.option }),
            ...(pending.targets !== undefined && { targets: pending.targets }),
            ...(pending.amount !== undefined && { amount: pending.amount }),
            ...(pending.slot !== undefined && { slot: pending.slot }),
          },
          prompt: promptView(pending.prompt, viewer ? viewer.id : null),
        }
      : null,
    effects: structuredClone(state.effects),
    negotiation: state.negotiation
      ? {
          received: { ...state.negotiation.received },
          offers: structuredClone(
            state.negotiation.offers.filter((o) => viewer && (o.from === me || o.to === me)),
          ),
        }
      : null,
    timeline: structuredClone(state.timeline),
    winner: state.winner,
  };
}

/** A prompt as it may appear inside an event: choices and defaults are never shared. */
export interface PromptEventView extends Omit<PromptView, 'myChoices' | 'myAnswer'> {
  /** Secret votes, once closed: how many gave each answer, without saying who. */
  tally: Record<string, number> | null;
}

type TradeCompleted = Extract<GameEvent, { type: 'tradeCompleted' }>;

export type EventView =
  | Exclude<
      GameEvent,
      { type: 'promptOpened' | 'promptClosed' | 'cardsRevealed' | 'cardTaken' | 'tradeCompleted' }
    >
  | { type: 'promptOpened'; prompt: PromptEventView }
  | { type: 'promptClosed'; prompt: PromptEventView }
  | {
      type: 'cardsRevealed';
      to: PlayerId;
      of: PlayerId;
      what: 'hand' | 'faceDown';
      cards: CardUid[];
    }
  | { type: 'cardTaken'; from: PlayerId; to: PlayerId | null; card: CardUid | null }
  /**
   * For anyone but the two players, the exchanged cards are hidden: `cardsHidden` says how
   * many changed hands. Discards stay visible.
   */
  | (TradeCompleted & { cardsHidden: number });

function promptEventView(p: Prompt, closed: boolean): PromptEventView {
  const { myChoices: _c, myAnswer: _a, ...rest } = promptView(p, null);
  let tally: Record<string, number> | null = null;
  if (closed && p.secret) {
    tally = {};
    for (const a of Object.values(p.answers)) tally[a] = (tally[a] ?? 0) + 1;
  }
  return { ...rest, tally };
}

/** The events one player may see, with private details removed. */
export function eventsFor(events: GameEvent[], me: PlayerId | null): EventView[] {
  const out: EventView[] = [];
  for (const e of events) {
    switch (e.type) {
      case 'cardsRevealed':
        if (e.to === me) out.push(e);
        break;
      case 'cardTaken':
        // A card that went to the discard pile is public; one taken into a hand is not.
        out.push(e.to === null || e.to === me || e.from === me ? e : { ...e, card: null });
        break;
      case 'tradeOffered':
      case 'tradeEnded':
        if (e.offer.from === me || e.offer.to === me) out.push(e);
        break;
      case 'tradeCompleted': {
        if (e.offer.from === me || e.offer.to === me) {
          out.push({ ...e, cardsHidden: 0 });
          break;
        }
        const moved = (e.offer.give.card ? 1 : 0) + (e.card ? 1 : 0);
        out.push({
          ...e,
          offer: { ...e.offer, give: { ...e.offer.give, card: null } },
          card: null,
          cardsHidden: moved,
        });
        break;
      }
      case 'promptOpened':
        out.push({ type: 'promptOpened', prompt: promptEventView(e.prompt, false) });
        break;
      case 'promptClosed':
        out.push({ type: 'promptClosed', prompt: promptEventView(e.prompt, true) });
        break;
      default:
        out.push(e);
    }
  }
  return out;
}
