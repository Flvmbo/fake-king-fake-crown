// Rooms: lobby, seats, sessions, and hosting one authoritative game per room.
// No socket code here: the manager talks to clients through the Transport interface.

import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import {
  BOT_SKILLS,
  MAX_PLAYERS,
  MIN_PLAYERS,
  STATE_VERSION,
  apply,
  createGame,
  eventsFor,
  viewFor,
  waveEnd,
} from '@fkfc/engine';
import type {
  Action,
  ChatMessage,
  GameEvent,
  GameState,
  GameUpdate,
  PlayerId,
  RoomInfo,
  RoomSettings,
  Session,
} from '@fkfc/engine';
import { botMoves } from './bots';
import { BANTER_GAP_MS, banterFor } from './bots/banter';
import { cleanFlick, diceOf, randomFlick, view as diceView } from './dice';
import type { Rolling } from './dice';
import { noStore } from './storage';
import type { RoomRecord, Store } from './storage';
import { Timers } from './timers';

export interface Transport {
  roomInfo(socketIds: string[], info: RoomInfo): void;
  gameUpdate(socketId: string, update: GameUpdate): void;
  closed(socketId: string, reason: 'kicked' | 'expired' | 'left'): void;
  chat(socketIds: string[], payload: { messages: ChatMessage[]; replace: boolean }): void;
}

export interface ManagerOptions {
  defaults?: Partial<RoomSettings>;
  /** Rooms with nobody connected for this long are removed. */
  idleMs?: number;
  /** Events kept per room for reconnect syncs. */
  historySize?: number;
  /** How long a disconnected host keeps the role before it passes to someone still here. */
  hostGraceMs?: number;
  /** Where rooms are saved. Defaults to nowhere (tests). */
  store?: Store;
  /** A fixed pause before each bot move (tests). Unset, bots pace themselves like players. */
  botDelayMs?: number;
  /** Players' dice: time to throw before it's done for them, and time to let them land. */
  diceMs?: { throw: number; settle: number };
}

export interface Seat {
  playerId: PlayerId;
  name: string;
  token: string;
  sockets: Set<string>;
  open: boolean;
  /** The browser (device id) that holds this seat, to put a returning player back. */
  sid?: string;
  /** The server plays this seat: a bot the host added, or a stand-in until its player returns. */
  bot?: boolean;
}

export class RoomError extends Error {}

const CODE_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // no I or O
const DEFAULT_SETTINGS: RoomSettings = {
  negotiationSeconds: 120,
  promptSeconds: 30,
  turnSeconds: 0,
  rollDice: true,
  botSkill: 'easy',
};
type NumberSetting = 'negotiationSeconds' | 'promptSeconds' | 'turnSeconds';
const LIMITS: Record<NumberSetting, [number, number]> = {
  negotiationSeconds: [10, 600],
  promptSeconds: [5, 300],
  turnSeconds: [0, 300],
};
const BOT_NAMES = [
  'Sir Stabs-a-lot',
  'Lady Macdeath',
  'Count Your Days',
  'Baron Wasteland',
  'Duke of Earl-y Graves',
  'Viscount Shank',
  'Dame Arsenic',
  'Lord Embezzle',
];
const CHAT_KEEP = 50;
const CHAT_BURST = 5; // messages per socket...
const CHAT_WINDOW_MS = 5000; // ...in this window

export class Room {
  hostId: PlayerId;
  seats: Seat[] = [];
  state: GameState | null = null;
  history: GameEvent[] = [];
  lastConnected = Date.now();
  gameNo = 0;
  readonly timers: Timers;
  hostHandover: ReturnType<typeof setTimeout> | null = null;
  botTimer: ReturnType<typeof setTimeout> | null = null;
  /** Spectators: socket id -> name. Not saved; they simply rejoin. */
  watchers = new Map<string, string>();
  chat: ChatMessage[] = [];
  nextChatId = 1;
  /** An update held back while players throw its dice. */
  rolling: Rolling | null = null;
  nextDieId = 1;
  /** The bot turn (round:turn) already announced with a longer first pause. */
  botTurnSeen = '';
  /** Offers each bot has made, by round:playerId, so cunning bots don't pester. */
  botOffers = new Map<string, number>();
  /** When each bot last said something in chat. */
  banterAt = new Map<PlayerId, number>();
  /** Which bot thinks first on the next tick, so no bot hogs the table. */
  botCursor = 0;
  diceTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    readonly code: string,
    host: Seat,
    public settings: RoomSettings,
    private readonly manager: RoomManager,
  ) {
    this.hostId = host.playerId;
    this.seats.push(host);
    this.timers = new Timers((action) => this.dispatch(action));
  }

  seat(playerId: PlayerId): Seat | undefined {
    return this.seats.find((s) => s.playerId === playerId);
  }

  info(): RoomInfo {
    return {
      code: this.code,
      hostId: this.hostId,
      seats: this.seats.map((s) => ({
        playerId: s.playerId,
        name: s.name,
        connected: s.sockets.size > 0,
        open: s.open,
        bot: !!s.bot,
      })),
      started: this.state !== null,
      settings: { ...this.settings },
      spectators: this.watchers.size,
    };
  }

  /** Applies an action to the game; on success, reschedules timers and broadcasts. */
  dispatch(action: Action): string | null {
    if (!this.state) return 'The game has not started';
    if (this.rolling) return 'Wait for the dice to land';
    const r = apply(this.state, action);
    if (!r.ok) return r.error;
    this.state = r.state;
    if (this.settings.rollDice && r.beforeDice) {
      // Show the game up to the first roll; the rest waits until the dice have landed.
      const early = r.events.slice(0, r.beforeDice.events);
      const late = r.events.slice(r.beforeDice.events);
      const dice = diceOf(late, this.nextDieId);
      this.nextDieId += dice.length;
      this.rolling = { mid: r.beforeDice.state, late, dice, shown: 0, endsAt: 0 };
      this.record(early);
      this.timers.pause();
      this.nextWave();
      this.manager.persist(this, action);
      this.broadcastGame('delta', early);
      this.manager.scheduleBots(this);
      return null;
    }
    this.record(r.events);
    this.timers.update(this.state, this.settings);
    this.manager.persist(this, action);
    this.broadcastGame('delta', r.events);
    this.manager.scheduleBots(this);
    return null;
  }

  /** Opens the next wave of dice to throw, with its timer. */
  nextWave(now = Date.now()): void {
    if (!this.rolling) return;
    this.rolling.shown = waveEnd(this.rolling.dice, this.rolling.shown);
    this.armWave(now);
  }

  /** Starts the clock on the current wave. */
  armWave(now = Date.now()): void {
    const r = this.rolling;
    if (!r) return;
    r.endsAt = now + this.manager.diceMs.throw;
    this.armDice(r.endsAt - now, () => {
      // Time's up: throw for everyone still holding a die.
      for (const d of r.dice.slice(0, r.shown)) d.flick ??= randomFlick();
      this.diceThrown();
    });
  }

  private armDice(ms: number, fn: () => void): void {
    if (this.diceTimer) clearTimeout(this.diceTimer);
    this.diceTimer = setTimeout(
      () => {
        this.diceTimer = null;
        fn();
      },
      Math.max(0, ms),
    );
    this.diceTimer.unref?.();
  }

  /** A player throws one of their dice. Returns an error, or null. */
  throwDie(playerId: PlayerId, id: unknown, flick: unknown): string | null {
    const r = this.rolling;
    if (!r) return 'There are no dice to throw';
    const die = r.dice.slice(0, r.shown).find((d) => d.id === id);
    if (!die || die.playerId !== playerId) return 'That die is not yours to throw';
    if (die.flick) return 'That die has been thrown';
    const clean = cleanFlick(flick);
    if (!clean) return 'Invalid throw';
    die.flick = clean;
    this.diceThrown();
    return null;
  }

  /** After a throw: when the wave is all thrown, let it land, then go on. */
  private diceThrown(): void {
    const r = this.rolling;
    if (!r) return;
    const waiting = r.dice.slice(0, r.shown).some((d) => !d.flick);
    if (!waiting) {
      if (this.diceTimer) clearTimeout(this.diceTimer);
      this.diceTimer = null;
      this.armDice(this.manager.diceMs.settle, () => {
        if (r.shown < r.dice.length) {
          this.nextWave();
          this.manager.persist(this);
          this.broadcastGame('delta', []);
          this.manager.scheduleBots(this);
        } else this.finishRolling();
      });
    }
    this.manager.persist(this);
    this.broadcastGame('delta', []);
  }

  /** Every die has landed: the rest of the update goes out, and the game moves on. */
  finishRolling(): void {
    const r = this.rolling;
    if (!r || !this.state) return;
    this.rolling = null;
    this.record(r.late);
    this.timers.resume();
    this.timers.update(this.state, this.settings);
    this.manager.persist(this);
    this.broadcastGame('delta', r.late);
    this.manager.scheduleBots(this);
  }

  /** Stops waiting on dice (the room is going away, or the game is). */
  dropRolling(): void {
    if (this.diceTimer) clearTimeout(this.diceTimer);
    this.diceTimer = null;
    this.rolling = null;
  }

  toRecord(): RoomRecord {
    const d = this.timers.deadlines();
    return {
      version: STATE_VERSION,
      code: this.code,
      hostId: this.hostId,
      settings: this.settings,
      seats: this.seats.map((s) => ({
        playerId: s.playerId,
        name: s.name,
        token: s.token,
        open: s.open,
        ...(s.sid && { sid: s.sid }),
        ...(s.bot && { bot: true }),
      })),
      state: this.state,
      history: this.history,
      deadlines: d,
      gameNo: this.gameNo,
      chat: this.chat,
      ...(this.rolling && { rolling: this.rolling }),
      nextDieId: this.nextDieId,
      lastConnected: this.lastConnected,
    };
  }

  record(events: GameEvent[]): void {
    this.manager.botBanter(this, events);
    this.history.push(...events);
    const max = this.manager.historySize;
    if (this.history.length > max) this.history.splice(0, this.history.length - max);
  }

  /** The game as `playerId` sees it; null for a spectator. */
  update(
    playerId: PlayerId | null,
    kind: GameUpdate['kind'],
    events: GameEvent[],
  ): GameUpdate | null {
    if (!this.state) return null;
    return {
      kind,
      view: viewFor(this.rolling?.mid ?? this.state, playerId),
      events: eventsFor(events, playerId),
      timers: this.timers.deadlines(),
      dice: this.rolling && diceView(this.rolling),
    };
  }

  broadcastGame(kind: GameUpdate['kind'], events: GameEvent[]): void {
    for (const seat of this.seats) {
      if (seat.sockets.size === 0) continue;
      const u = this.update(seat.playerId, kind, events);
      if (u) for (const id of seat.sockets) this.manager.transport.gameUpdate(id, u);
    }
    if (this.watchers.size > 0) {
      const u = this.update(null, kind, events);
      if (u) for (const id of this.watchers.keys()) this.manager.transport.gameUpdate(id, u);
    }
  }

  /** Every socket in the room: players and spectators. */
  allSockets(): string[] {
    return [...this.seats.flatMap((s) => [...s.sockets]), ...this.watchers.keys()];
  }

  syncSeat(seat: Seat, socketId: string): void {
    const u = this.update(seat.playerId, 'sync', this.history);
    if (u) this.manager.transport.gameUpdate(socketId, u);
  }

  /** Tells everyone about the room, and saves it: every change to seats ends here. */
  broadcastInfo(): void {
    this.manager.persist(this);
    this.manager.transport.roomInfo(this.allSockets(), this.info());
  }

  connectedCount(): number {
    return this.seats.reduce((n, s) => n + s.sockets.size, 0);
  }
}

function cleanName(name: unknown): string {
  if (typeof name !== 'string') throw new RoomError('Enter a name');
  const n = name.trim().replace(/\s+/g, ' ');
  if (n.length < 1 || n.length > 20) throw new RoomError('Names are 1–20 characters');
  return n;
}

function cleanCode(code: unknown): string {
  if (typeof code !== 'string') throw new RoomError('Enter a room code');
  return code.trim().toUpperCase();
}

export class RoomManager {
  readonly rooms = new Map<string, Room>();
  /** socket id -> where that socket is seated */
  private readonly sockets = new Map<string, { code: string; playerId: PlayerId }>();
  /** socket id -> the room it is watching */
  private readonly watching = new Map<string, string>();
  /** socket id -> times of its recent chat messages */
  private readonly chatTimes = new Map<string, number[]>();
  private readonly botDelayMs: number | undefined;
  readonly diceMs: { throw: number; settle: number };
  readonly historySize: number;
  private readonly defaults: RoomSettings;
  private readonly idleMs: number;
  private sweeper: ReturnType<typeof setInterval> | null = null;
  private readonly hostGraceMs: number;
  readonly store: Store;

  constructor(
    readonly transport: Transport,
    opts: ManagerOptions = {},
  ) {
    this.defaults = { ...DEFAULT_SETTINGS, ...opts.defaults };
    this.idleMs = opts.idleMs ?? 30 * 60_000;
    this.historySize = opts.historySize ?? 200;
    this.hostGraceMs = opts.hostGraceMs ?? 20_000;
    this.store = opts.store ?? noStore;
    this.botDelayMs = opts.botDelayMs;
    this.diceMs = opts.diceMs ?? { throw: 15_000, settle: 2_600 };
  }

  /** Saves a room. A storage failure is logged, never allowed to break the game. */
  persist(room: Room, action?: Action): void {
    if (!this.rooms.has(room.code)) return;
    try {
      this.store.save(room.toRecord(), action);
    } catch (e) {
      console.error(`Could not save room ${room.code}`, e);
    }
  }

  /** Loads saved rooms after a restart. Players get the usual idle window to come back. */
  restore(now = Date.now()): number {
    for (const rec of this.store.load()) {
      try {
        const seats: Seat[] = rec.seats.map((s) => ({ ...s, sockets: new Set<string>() }));
        const host = seats.find((s) => s.playerId === rec.hostId) ?? seats[0];
        if (!host) continue;
        const room = new Room(rec.code, host, rec.settings, this);
        room.seats = seats;
        room.state = rec.state;
        room.history = rec.history;
        room.gameNo = rec.gameNo;
        room.chat = (rec.chat as ChatMessage[]) ?? [];
        room.nextChatId = (room.chat.at(-1)?.id ?? 0) + 1;
        room.settings = { ...DEFAULT_SETTINGS, ...rec.settings };
        room.lastConnected = now;
        room.nextDieId = rec.nextDieId ?? 1;
        this.rooms.set(room.code, room);
        if (room.state && rec.rolling) {
          // Back to throwing: the clocks start again once the dice have landed.
          const r = (room.rolling = rec.rolling);
          if (r.dice.slice(0, r.shown).some((d) => !d.flick)) room.armWave(now);
          else if (r.shown < r.dice.length) room.nextWave(now);
          else room.finishRolling();
        } else if (room.state) room.timers.update(room.state, room.settings, rec.deadlines);
        this.scheduleBots(room);
      } catch (e) {
        console.error(`Could not restore room ${rec.code}`, e);
      }
    }
    return this.rooms.size;
  }

  startSweeping(everyMs = 60_000): void {
    this.sweeper = setInterval(() => this.sweep(), everyMs);
    this.sweeper.unref?.();
  }

  /** Removes rooms nobody has been connected to for longer than the idle limit. */
  sweep(now = Date.now()): void {
    for (const room of this.rooms.values()) {
      if (room.connectedCount() > 0) room.lastConnected = now;
      else if (now - room.lastConnected > this.idleMs) this.remove(room);
    }
  }

  close(): void {
    if (this.sweeper) clearInterval(this.sweeper);
    for (const room of this.rooms.values()) this.stopTimers(room);
    this.rooms.clear();
  }

  private stopTimers(room: Room): void {
    room.timers.clear();
    room.dropRolling();
    if (room.botTimer) clearTimeout(room.botTimer);
    room.botTimer = null;
    if (room.hostHandover) clearTimeout(room.hostHandover);
    room.hostHandover = null;
  }

  private remove(room: Room): void {
    this.stopTimers(room);
    this.rooms.delete(room.code);
    try {
      this.store.remove(room.code);
    } catch (e) {
      console.error(`Could not forget room ${room.code}`, e);
    }
  }

  private newCode(): string {
    for (;;) {
      const code = Array.from(
        { length: 5 },
        () => CODE_LETTERS[randomInt(CODE_LETTERS.length)],
      ).join('');
      if (!this.rooms.has(code)) return code;
    }
  }

  private newSeat(name: string): Seat {
    return {
      playerId: randomUUID().slice(0, 8),
      name,
      token: randomBytes(24).toString('hex'),
      sockets: new Set(),
      open: false,
    };
  }

  private room(code: string): Room {
    const room = this.rooms.get(code);
    if (!room) throw new RoomError('No room with that code');
    return room;
  }

  /** The room and seat a socket is sitting in. */
  where(socketId: string): { room: Room; seat: Seat } {
    const at = this.sockets.get(socketId);
    const room = at && this.rooms.get(at.code);
    const seat = at && room?.seat(at.playerId);
    if (!room || !seat) throw new RoomError('You are not in a room');
    return { room, seat };
  }

  private attach(socketId: string, room: Room, seat: Seat, sid?: string): Session {
    this.detach(socketId);
    if (sid) this.claim(seat, sid);
    seat.sockets.add(socketId);
    delete seat.bot; // a player coming back takes over from their stand-in
    this.sockets.set(socketId, { code: room.code, playerId: seat.playerId });
    room.broadcastInfo();
    room.syncSeat(seat, socketId);
    this.transport.chat([socketId], { messages: room.chat, replace: true });
    return { code: room.code, playerId: seat.playerId, token: seat.token };
  }

  /** A socket went away (disconnect or leave). Its seat stays, for a reconnect. */
  detach(socketId: string): void {
    this.chatTimes.delete(socketId);
    const watched = this.watching.get(socketId);
    if (watched) {
      this.watching.delete(socketId);
      const room = this.rooms.get(watched);
      if (room?.watchers.delete(socketId)) room.broadcastInfo();
    }
    const at = this.sockets.get(socketId);
    if (!at) return;
    this.sockets.delete(socketId);
    const room = this.rooms.get(at.code);
    const seat = room?.seat(at.playerId);
    if (!room || !seat) return;
    seat.sockets.delete(socketId);
    if (room.connectedCount() === 0) room.lastConnected = Date.now();
    // A host who drops out (not just reloading) hands over to someone who is still here.
    if (room.hostId === seat.playerId && seat.sockets.size === 0 && !room.hostHandover) {
      room.hostHandover = setTimeout(() => {
        room.hostHandover = null;
        if (!this.rooms.has(room.code) || (room.seat(room.hostId)?.sockets.size ?? 0) > 0) return;
        const next = room.seats.find((s) => s.sockets.size > 0);
        if (next) {
          room.hostId = next.playerId;
          room.broadcastInfo();
        }
      }, this.hostGraceMs);
      room.hostHandover.unref?.();
    }
    room.broadcastInfo();
  }

  /**
   * A browser holds one seat at a time: taking a new seat releases its old ones,
   * so a returning player is put back in the game they were last in.
   */
  private claim(seat: Seat, sid: string): void {
    for (const room of this.rooms.values()) {
      for (const s of room.seats) if (s.sid === sid && s !== seat) delete s.sid;
    }
    seat.sid = sid;
  }

  /** Puts a returning browser back in the seat its device id holds, if any. */
  restoreSession(socketId: string, sid: unknown): Session {
    if (typeof sid !== 'string' || !sid) throw new RoomError('No saved seat');
    for (const room of this.rooms.values()) {
      const seat = room.seats.find((s) => s.sid === sid && !s.open);
      if (seat) return this.attach(socketId, room, seat, sid);
    }
    throw new RoomError('No saved seat');
  }

  create(socketId: string, name: unknown, sid?: string): Session {
    const seat = this.newSeat(cleanName(name));
    const room = new Room(this.newCode(), seat, { ...this.defaults }, this);
    this.rooms.set(room.code, room);
    return this.attach(socketId, room, seat, sid);
  }

  join(socketId: string, code: unknown, name: unknown, sid?: string): Session {
    const room = this.room(cleanCode(code));
    const n = cleanName(name);
    if (room.state) {
      const open = room.seats.find((s) => s.open);
      if (!open) throw new RoomError('That game has already started');
      open.open = false;
      delete open.bot;
      open.name = n;
      open.token = randomBytes(24).toString('hex');
      return this.attach(socketId, room, open, sid);
    }
    if (room.seats.length >= MAX_PLAYERS) throw new RoomError('That room is full');
    if (room.seats.some((s) => s.name.toLowerCase() === n.toLowerCase())) {
      throw new RoomError('Someone in the room already has that name');
    }
    const seat = this.newSeat(n);
    room.seats.push(seat);
    return this.attach(socketId, room, seat, sid);
  }

  resume(socketId: string, code: unknown, token: unknown, sid?: string): Session {
    const room = this.room(cleanCode(code));
    const seat = room.seats.find((s) => !s.open && typeof token === 'string' && s.token === token);
    if (!seat) throw new RoomError('That seat is no longer yours');
    return this.attach(socketId, room, seat, sid);
  }

  /**
   * Leaving gives up the seat for good. In the lobby the seat goes; in a running game a bot
   * takes it over and plays out the hand, so the game carries on without them.
   */
  leave(socketId: string): void {
    const { room, seat } = this.where(socketId);
    // Leaving on purpose: don't pull this browser back into the seat next time.
    delete seat.sid;
    this.detach(socketId);
    for (const id of seat.sockets) {
      this.sockets.delete(id);
      this.transport.closed(id, 'left');
    }
    seat.sockets.clear();
    if (!room.state || room.state.phase === 'ended') {
      this.removeSeat(room, seat);
      return;
    }
    seat.bot = true;
    seat.token = randomBytes(24).toString('hex'); // the old session can't take it back
    if (room.seats.every((s) => s.bot)) {
      this.remove(room); // nobody left to play for
      return;
    }
    if (room.hostId === seat.playerId) {
      const people = room.seats.filter((s) => !s.bot);
      room.hostId = (people.find((s) => s.sockets.size > 0) ?? people[0])!.playerId;
    }
    room.broadcastInfo();
    this.scheduleBots(room);
  }

  private removeSeat(room: Room, seat: Seat): void {
    room.seats = room.seats.filter((s) => s !== seat);
    if (room.seats.length === 0) {
      this.remove(room);
      return;
    }
    if (room.hostId === seat.playerId) {
      room.hostId = (room.seats.find((s) => s.sockets.size > 0) ?? room.seats[0])!.playerId;
    }
    room.broadcastInfo();
  }

  private hostOnly(socketId: string): { room: Room; seat: Seat } {
    const at = this.where(socketId);
    if (at.room.hostId !== at.seat.playerId) throw new RoomError('Only the host can do that');
    return at;
  }

  kick(socketId: string, playerId: unknown): void {
    const { room, seat: host } = this.hostOnly(socketId);
    const target = typeof playerId === 'string' ? room.seat(playerId) : undefined;
    if (!target) throw new RoomError('No such player');
    if (target === host) throw new RoomError('You cannot remove yourself');
    if (room.state) {
      if (target.sockets.size > 0)
        throw new RoomError('Only a disconnected player can be replaced');
      target.open = true;
      target.token = randomBytes(24).toString('hex');
      delete target.sid;
      delete target.bot;
      room.broadcastInfo();
      return;
    }
    for (const id of target.sockets) {
      this.sockets.delete(id);
      this.transport.closed(id, 'kicked');
    }
    target.sockets.clear();
    this.removeSeat(room, target);
  }

  settings(socketId: string, patch: unknown): void {
    const { room } = this.hostOnly(socketId);
    if (room.state) throw new RoomError('Settings are fixed once the game starts');
    if (typeof patch !== 'object' || patch === null) throw new RoomError('Invalid settings');
    const dice = (patch as Record<string, unknown>).rollDice;
    if (dice !== undefined) {
      if (typeof dice !== 'boolean') throw new RoomError('rollDice must be true or false');
      room.settings.rollDice = dice;
    }
    const skill = (patch as Record<string, unknown>).botSkill;
    if (skill !== undefined) {
      if (!(BOT_SKILLS as readonly unknown[]).includes(skill))
        throw new RoomError(`botSkill must be one of: ${BOT_SKILLS.join(', ')}`);
      room.settings.botSkill = skill as RoomSettings['botSkill'];
    }
    for (const key of Object.keys(LIMITS) as NumberSetting[]) {
      const v = (patch as Record<string, unknown>)[key];
      if (v === undefined) continue;
      const [min, max] = LIMITS[key];
      if (key === 'turnSeconds' && v !== 0 && typeof v === 'number' && v < 10) {
        throw new RoomError('The turn timer is off (0) or at least 10 seconds');
      }
      if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max) {
        throw new RoomError(`${key} must be between ${min} and ${max}`);
      }
      room.settings[key] = Math.round(v);
    }
    room.broadcastInfo();
  }

  start(socketId: string): void {
    const { room } = this.hostOnly(socketId);
    if (room.state) throw new RoomError('The game has already started');
    if (room.seats.length < MIN_PLAYERS)
      throw new RoomError(`You need at least ${MIN_PLAYERS} players`);
    const setup = {
      players: room.seats.map((s) => ({ id: s.playerId, name: s.name })),
      seed: randomBytes(8).toString('hex'),
    };
    const { state, events } = createGame(setup);
    room.gameNo++;
    room.state = state;
    room.history = [];
    room.botOffers.clear();
    room.record(events);
    this.scheduleBots(room);
    try {
      // Exactly the setup used: replaying it must deal the same game.
      this.store.gameStarted(room.code, room.gameNo, setup);
    } catch (e) {
      console.error(`Could not log the start of room ${room.code}'s game`, e);
    }
    room.timers.update(state, room.settings);
    room.broadcastInfo();
    room.broadcastGame('sync', room.history);
  }

  act(socketId: string, action: Action): void {
    const { room } = this.where(socketId);
    const error = room.dispatch(action);
    if (error) throw new RoomError(error);
  }

  throwDie(socketId: string, id: unknown, flick: unknown): void {
    const { room, seat } = this.where(socketId);
    const error = room.throwDie(seat.playerId, id, flick);
    if (error) throw new RoomError(error);
  }

  endNegotiation(socketId: string): void {
    const { room } = this.hostOnly(socketId);
    const error = room.dispatch({ type: 'endNegotiation' });
    if (error) throw new RoomError(error);
  }

  // -------------------------------------------------------------------------------------
  // Spectators

  watch(socketId: string, code: unknown, name: unknown): { code: string } {
    const room = this.room(cleanCode(code));
    const n = cleanName(name);
    this.detach(socketId);
    room.watchers.set(socketId, n);
    this.watching.set(socketId, room.code);
    room.broadcastInfo();
    const u = room.update(null, 'sync', room.history);
    if (u) this.transport.gameUpdate(socketId, u);
    this.transport.chat([socketId], { messages: room.chat, replace: true });
    return { code: room.code };
  }

  // -------------------------------------------------------------------------------------
  // Lobby: seat order and bots

  reorder(socketId: string, playerIds: unknown): void {
    const { room } = this.hostOnly(socketId);
    if (room.state) throw new RoomError('Seats are fixed once the game starts');
    const ids = Array.isArray(playerIds) ? playerIds : [];
    const current = room.seats.map((s) => s.playerId);
    if (ids.length !== current.length || !current.every((id) => ids.includes(id))) {
      throw new RoomError('List every player once');
    }
    room.seats = ids.map((id) => room.seat(id as string)!);
    room.broadcastInfo();
  }

  addBot(socketId: string): void {
    const { room } = this.hostOnly(socketId);
    if (room.state) throw new RoomError('Bots join in the lobby');
    if (room.seats.length >= MAX_PLAYERS) throw new RoomError('That room is full');
    const taken = new Set(room.seats.map((s) => s.name.toLowerCase()));
    const name = BOT_NAMES.find((b) => !taken.has(b.toLowerCase())) ?? `Bot ${room.seats.length}`;
    room.seats.push({ ...this.newSeat(name), bot: true });
    room.broadcastInfo();
  }

  /** A bot plays a disconnected player's seat; the player gets it back by reconnecting. */
  botSeat(socketId: string, playerId: unknown): void {
    const { room } = this.hostOnly(socketId);
    if (!room.state) throw new RoomError('Add bots in the lobby instead');
    const target = typeof playerId === 'string' ? room.seat(playerId) : undefined;
    if (!target || target.open) throw new RoomError('No such player');
    if (target.sockets.size > 0) throw new RoomError('That player is still here');
    target.bot = true;
    room.broadcastInfo();
    this.scheduleBots(room);
  }

  /** Moves bots along: one action per tick, so the table can follow what they do. */
  scheduleBots(room: Room): void {
    const shown = room.rolling?.mid ?? room.state;
    if (room.botTimer || !shown || (shown.phase === 'ended' && !room.rolling)) return;
    if (!room.seats.some((s) => s.bot)) return;
    room.botTimer = setTimeout(() => {
      room.botTimer = null;
      if (this.rooms.get(room.code) === room) this.runBots(room);
    }, this.botPause(room));
    room.botTimer.unref?.();
  }

  /**
   * How long a bot waits before its next move: long enough for the table to read what just
   * happened, a bit longer at the start of a bot's turn, and never exactly the same.
   */
  private botPause(room: Room): number {
    if (this.botDelayMs !== undefined) return this.botDelayMs;
    const s = room.state!;
    const jitter = Math.round((Math.random() - 0.5) * 600);
    if (room.rolling) return 1200 + jitter;
    if (s.pending) return 1500 + jitter;
    if (s.phase === 'negotiation') return 2000 + jitter;
    const turn = `${s.round}:${s.turnIndex}`;
    if (s.activePlayer && room.seat(s.activePlayer)?.bot && room.botTurnSeen !== turn) {
      room.botTurnSeen = turn;
      return 3200 + jitter;
    }
    return 2500 + jitter;
  }

  private runBots(room: Room): void {
    const state = room.state;
    if (!state) return;
    if (room.rolling) {
      // One die per tick, so the table sees each throw.
      const r = room.rolling;
      const die = r.dice
        .slice(0, r.shown)
        .find((d) => !d.flick && room.seat(d.playerId)?.bot && !room.seat(d.playerId)?.open);
      if (die) {
        room.throwDie(die.playerId, die.id, randomFlick());
        this.scheduleBots(room);
      }
      return;
    }
    const seats = room.seats.filter((s) => s.bot && !s.open);
    const first = room.botCursor++ % Math.max(1, seats.length);
    const t0 = performance.now();
    for (let k = 0; k < seats.length; k++) {
      // Cunning bots think for a while; past this, the rest wait for the next tick.
      if (k > 0 && performance.now() - t0 > 150) {
        this.scheduleBots(room);
        return;
      }
      const seat = seats[(first + k) % seats.length]!;
      const key = `${state.round}:${seat.playerId}`;
      const moves = botMoves(room.settings.botSkill, state, seat.playerId, {
        offersMade: room.botOffers.get(key) ?? 0,
      });
      for (const a of moves) {
        if (room.dispatch(a) !== null) continue;
        if (a.type === 'offerTrade') room.botOffers.set(key, (room.botOffers.get(key) ?? 0) + 1);
        return;
      }
    }
  }

  /** Now and then a bot has something to say about what just happened to it. */
  botBanter(room: Room, events: readonly GameEvent[]): void {
    if (!room.state) return;
    const now = Date.now();
    const lines = banterFor(events, (id) => {
      const seat = room.seat(id);
      return !!seat?.bot && !seat.open && now - (room.banterAt.get(id) ?? 0) >= BANTER_GAP_MS;
    });
    for (const [id, text] of lines) {
      room.banterAt.set(id, now);
      this.postChat(room, {
        id: room.nextChatId++,
        at: now,
        from: id,
        name: room.seat(id)!.name,
        text,
      });
    }
  }

  private postChat(room: Room, msg: ChatMessage): void {
    room.chat.push(msg);
    if (room.chat.length > CHAT_KEEP) room.chat.splice(0, room.chat.length - CHAT_KEEP);
    this.persist(room);
    this.transport.chat(room.allSockets(), { messages: [msg], replace: false });
  }

  // -------------------------------------------------------------------------------------
  // After the game

  rematch(socketId: string): void {
    const { room } = this.hostOnly(socketId);
    if (room.state?.phase !== 'ended') throw new RoomError('Finish this game first');
    this.stopTimers(room);
    room.state = null;
    room.history = [];
    room.seats = room.seats.filter((s) => !s.open);
    room.broadcastInfo();
  }

  // -------------------------------------------------------------------------------------
  // Chat

  chat(socketId: string, p: unknown): void {
    const watched = this.watching.get(socketId);
    let room: Room;
    let from: PlayerId | null = null;
    let name: string;
    if (watched) {
      room = this.room(watched);
      name = room.watchers.get(socketId) ?? 'Spectator';
    } else {
      const at = this.where(socketId);
      room = at.room;
      from = at.seat.playerId;
      name = at.seat.name;
    }
    const now = Date.now();
    const times = (this.chatTimes.get(socketId) ?? []).filter((t) => now - t < CHAT_WINDOW_MS);
    if (times.length >= CHAT_BURST) throw new RoomError('Slow down a little');
    const { text } = (typeof p === 'object' && p !== null ? p : {}) as { text?: unknown };
    const clean =
      // eslint-disable-next-line no-control-regex
      typeof text === 'string' ? text.replace(/[\u0000-\u001f\u007f]/g, ' ').trim() : '';
    if (!clean) throw new RoomError('Write something first');
    const msg: ChatMessage = {
      id: room.nextChatId++,
      at: now,
      from,
      name,
      text: clean.slice(0, 200),
    };
    times.push(now);
    this.chatTimes.set(socketId, times);
    this.postChat(room, msg);
  }
}
