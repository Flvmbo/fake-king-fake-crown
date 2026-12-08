// Socket.IO protocol shared by the server and the client. Types only.

import type { Action, PlayerId } from './types';
import type { EventView, GameView } from './view';

export interface RoomSettings {
  /** Length of each negotiation phase. The guide says 2 minutes. */
  negotiationSeconds: number;
  /** How long players get to answer a prompt before the default answer is used. */
  promptSeconds: number;
  /** Time for each play on your turn before it's placed face down for you. 0 = no limit. */
  turnSeconds: number;
  /** Players throw their own dice (flick, tap or shake); off, dice roll by themselves. */
  rollDice: boolean;
  /** How well the bots play: easy (simple, for learning the game) or cunning. */
  botSkill: BotSkill;
}

export type BotSkill = 'easy' | 'cunning';
export const BOT_SKILLS: readonly BotSkill[] = ['easy', 'cunning'];

export interface SeatInfo {
  playerId: PlayerId;
  name: string;
  connected: boolean;
  /** A seat in a running game whose player was removed by the host; anyone joining takes it. */
  open: boolean;
  /** Played by the server: added by the host, or standing in for a player who dropped out. */
  bot: boolean;
}

export interface RoomInfo {
  code: string;
  hostId: PlayerId;
  seats: SeatInfo[];
  started: boolean;
  settings: RoomSettings;
  /** People watching without a seat. */
  spectators: number;
}

export interface ChatMessage {
  id: number;
  at: number;
  /** The sender's seat, or null for a spectator. */
  from: PlayerId | null;
  name: string;
  text: string;
}

/** What a client keeps (e.g. in localStorage) to get back into its seat after a reconnect. */
export interface Session {
  code: string;
  playerId: PlayerId;
  token: string;
}

export interface GameUpdate {
  /** 'sync' replaces everything the client knows (start, reconnect); 'delta' follows an action. */
  kind: 'sync' | 'delta';
  view: GameView;
  /** New events, or for a sync the recent history. Already filtered for this player. */
  events: EventView[];
  /** Epoch milliseconds, or null when no timer is running. */
  timers: {
    negotiationEndsAt: number | null;
    promptEndsAt: number | null;
    /** The turn timer for the current play, if the room uses one. */
    turnEndsAt: number | null;
  };
  /** Dice to throw. While set, the view is the game just before the first roll. */
  dice: DiceView | null;
}

/**
 * A throw, in the dice tray's own units (TRAY_W x TRAY_H, whatever its size on screen):
 * where the die was let go and how fast it was moving, in units per second.
 */
export interface Flick {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

export const TRAY_W = 400;
export const TRAY_H = 260;

/**
 * End (exclusive) of the wave of dice starting at `from`: the longest run with no player
 * twice and one reason for rolling. A re-roll needs the dice before it to have landed, and
 * a new reason (a roll-off for the crown after Mad King, say) gets a tray of its own.
 */
export function waveEnd(
  dice: readonly { playerId: string; reason: string }[],
  from: number,
): number {
  const seen = new Set<string>();
  const reason = dice[from]?.reason;
  let i = from;
  while (i < dice.length && !seen.has(dice[i]!.playerId) && dice[i]!.reason === reason)
    seen.add(dice[i++]!.playerId);
  return i;
}

export interface DieView {
  id: number;
  playerId: PlayerId;
  /** What the roll is for, e.g. "Icarus". */
  reason: string;
  /** Set once thrown; everyone animates the same throw. */
  flick: Flick | null;
  /** Sent with the throw, so it lands on the server's number. */
  value: number | null;
}

/** Dice waiting to be thrown. Only the current wave is shown: later dice (re-rolls of ties) appear once it has landed. */
export interface DiceView {
  dice: DieView[];
  /** When anyone who hasn't thrown yet has their die thrown for them. */
  endsAt: number;
}

type WithoutPlayer<A> = A extends { playerId: PlayerId } ? Omit<A, 'playerId'> : never;

/** Actions a player may send. The server fills in who sent it; timers are server-only. */
export type ClientAction = WithoutPlayer<
  Extract<
    Action,
    {
      type:
        | 'playCard'
        | 'answerPrompt'
        | 'settleBadBlood'
        | 'freeDebtor'
        | 'offerTrade'
        | 'answerTrade'
        | 'cancelTrade'
        | 'discardBomb';
    }
  >
>;

export type AckResult<T = object> = ({ ok: true } & T) | { ok: false; error: string };
export type Ack<T = object> = (result: AckResult<T>) => void;

export interface ClientToServerEvents {
  'room:create': (p: { name: string }, ack: Ack<{ session: Session }>) => void;
  'room:join': (p: { code: string; name: string }, ack: Ack<{ session: Session }>) => void;
  'room:resume': (p: { code: string; token: string }, ack: Ack<{ session: Session }>) => void;
  /** Back into the seat this browser's device id holds (after closing the tab). */
  'room:restore': (ack: Ack<{ session: Session }>) => void;
  'room:leave': (ack: Ack) => void;
  /** Host only. In the lobby: removes the player. In a game: opens a disconnected seat. */
  'room:kick': (p: { playerId: PlayerId }, ack: Ack) => void;
  'room:settings': (p: Partial<RoomSettings>, ack: Ack) => void;
  'room:start': (ack: Ack) => void;
  'game:action': (action: ClientAction, ack: Ack) => void;
  /** Host only: end the negotiation phase before the timer runs out. */
  'game:endNegotiation': (ack: Ack) => void;
  /** Watch a game without a seat. */
  'room:watch': (p: { code: string; name: string }, ack: Ack<{ code: string }>) => void;
  /** Host only, in the lobby: put the seats in this order (to match the real table). */
  'room:reorder': (p: { playerIds: PlayerId[] }, ack: Ack) => void;
  /** Host only, in the lobby: add a bot player. */
  'room:addBot': (ack: Ack) => void;
  /** Host only, in a game: a bot plays a disconnected player's seat until they come back. */
  'room:botSeat': (p: { playerId: PlayerId }, ack: Ack) => void;
  /** Host only, once the game is over: back to the lobby with the same players. */
  'room:rematch': (ack: Ack) => void;
  'room:chat': (p: { text: string }, ack: Ack) => void;
  /** Throw one of your dice. */
  'game:throw': (p: { id: number; flick: Flick }, ack: Ack) => void;
}

export interface ServerToClientEvents {
  'room:info': (info: RoomInfo) => void;
  'game:update': (update: GameUpdate) => void;
  /** You no longer have a seat in this room. */
  'room:closed': (p: { reason: 'kicked' | 'expired' | 'left' }) => void;
  /** New chat messages; `replace` (on joining) means these are the whole recent history. */
  'room:chat': (p: { messages: ChatMessage[]; replace: boolean }) => void;
}
