// App state: connection, session, lobby, and the game as this player sees it.

import type {
  ChatMessage,
  ClientAction,
  DiceView,
  Flick,
  EventView,
  GameUpdate,
  RoomInfo,
  RoomSettings,
  Session,
} from '@fkfc/engine';
import { create } from 'zustand';
import { buzz, play, setSoundOn, soundOn } from './lib/sound';
import type { Cue } from './lib/sound';
import { call, socket } from './net/socket';
import { PAGES } from './pages';

export interface LogEntry {
  id: number;
  at: number;
  event: EventView;
}

export interface Roll {
  id: number;
  playerId: string;
  value: number;
  reason: string;
}

export interface Reveal {
  id: number;
  of: string;
  cards: string[];
  /** Hand (Sub Rosa on a hand) or a single face-down card. */
  faceDown: boolean;
}

interface State {
  connection: 'connecting' | 'online' | 'offline';
  /** Asking the server for this browser's seat, right after connecting. */
  restoring: boolean;
  session: Session | null;
  room: RoomInfo | null;
  game: GameUpdate['view'] | null;
  timers: GameUpdate['timers'];
  /** Dice waiting to be thrown (players throw their own); null when there are none. */
  dice: DiceView | null;
  log: LogEntry[];
  rolls: Roll[];
  reveals: Reveal[];
  /** The most recent look at each player's hand, for Sub Rosa's "take a card" choice. */
  seenHands: Record<string, string[]>;
  /** Face-down cards Sub Rosa showed you. */
  seenFaceDown: { of: string; card: string }[];
  notice: string | null;
  screen: 'main' | 'rules';
  sound: boolean;
  /** The room this tab is watching as a spectator, if any. */
  watching: string | null;
  chat: ChatMessage[];
  /** Reactions floating over seats right now. */
  floats: ChatMessage[];
  /** A card shown full size on request (long-press or tap on a card anywhere). */
  peek: string | null;
}

const SESSION_KEY = 'fkfc.session';
const WATCH_KEY = 'fkfc.watch';
const RULES_PATH = PAGES.rules.path;

/**
 * This tab's seat (sessionStorage, so two tabs can be two players while testing). A new tab
 * has none; the server then puts the browser back in its last seat by its device id.
 */
function loadSession(): Session | null {
  try {
    return JSON.parse(sessionStorage.getItem(SESSION_KEY) ?? 'null') as Session | null;
  } catch {
    return null;
  }
}

function saveSession(session: Session | null): void {
  if (session) {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
  } else {
    sessionStorage.removeItem(SESSION_KEY);
  }
}

export const useGame = create<State>(() => ({
  connection: 'connecting',
  restoring: true,
  session: loadSession(),
  room: null,
  game: null,
  timers: { negotiationEndsAt: null, promptEndsAt: null, turnEndsAt: null },
  dice: null,
  log: [],
  rolls: [],
  reveals: [],
  seenHands: {},
  seenFaceDown: [],
  notice: null,
  screen: location.pathname === RULES_PATH ? 'rules' : 'main',
  sound: soundOn(),
  watching: JSON.parse(sessionStorage.getItem(WATCH_KEY) ?? 'null') as string | null,
  chat: [],
  floats: [],
  peek: null,
}));

const set = useGame.setState;

// Back and forward between the home or table and /rules.
window.addEventListener('popstate', () => {
  set({ screen: location.pathname === RULES_PATH ? 'rules' : 'main' });
  window.scrollTo(0, 0);
});
let nextId = 1;

function notice(text: string): void {
  set({ notice: text });
}

function leaveLocally(): void {
  saveSession(null);
  sessionStorage.removeItem(WATCH_KEY);
  set({
    session: null,
    watching: null,
    room: null,
    game: null,
    log: [],
    rolls: [],
    reveals: [],
    seenHands: {},
    seenFaceDown: [],
    chat: [],
    floats: [],
  });
}

/** A rematch takes the room back to the lobby: forget the finished game. */
function clearGame(): void {
  set({
    game: null,
    dice: null,
    log: [],
    rolls: [],
    reveals: [],
    seenHands: {},
    seenFaceDown: [],
  });
}

/** The one cue worth playing for a batch of events, most important first. */
function cueFor(events: EventView[], me: string | null): { cue: Cue; you: boolean } | null {
  const has = (f: (e: EventView) => boolean) => events.some(f);
  if (has((e) => e.type === 'gameEnded')) return { cue: 'end', you: false };
  if (has((e) => e.type === 'kingChanged')) return { cue: 'crown', you: false };
  if (has((e) => e.type === 'turnStarted' && e.playerId === me)) return { cue: 'turn', you: true };
  if (has((e) => e.type === 'promptOpened' && !!me && e.prompt.addressed.includes(me)))
    return { cue: 'ask', you: true };
  if (has((e) => e.type === 'tradeOffered' && e.offer.to === me))
    return { cue: 'offer', you: true };
  if (has((e) => e.type === 'phaseChanged' && e.phase === 'negotiation'))
    return { cue: 'bell', you: false };
  if (has((e) => e.type === 'diceRolled')) return { cue: 'dice', you: false };
  return null;
}

function receive(update: GameUpdate): void {
  // Thrown dice are seen landing in the tray; their rolls need no second announcement.
  const thrown = !!useGame.getState().room?.settings.rollDice;
  const myDie = (d: DiceView | null) =>
    d?.dice.some((x) => x.playerId === update.view.me && !x.flick) ?? false;
  if (myDie(update.dice) && !myDie(useGame.getState().dice)) {
    play('ask');
    buzz();
  }
  if (update.kind === 'delta') {
    const events = thrown ? update.events.filter((e) => e.type !== 'diceRolled') : update.events;
    const c = cueFor(events, update.view.me);
    if (c) {
      play(c.cue);
      if (c.you) buzz();
    }
  }
  const now = Date.now();
  const entries = update.events.map((event) => ({ id: nextId++, at: now, event }));
  set((s) => {
    const rolls = [...s.rolls];
    const reveals = [...s.reveals];
    const seenHands = { ...s.seenHands };
    const seenFaceDown = [...s.seenFaceDown];
    const live = update.kind === 'delta';
    if (!live) seenFaceDown.length = 0; // rebuilt from the history below
    for (const { id, event: e } of entries) {
      if (live && !thrown && e.type === 'diceRolled')
        rolls.push({ id, playerId: e.playerId, value: e.value, reason: e.reason });
      if (e.type === 'cardsRevealed') {
        if (live) reveals.push({ id, of: e.of, cards: e.cards, faceDown: e.what === 'faceDown' });
        if (e.what === 'hand') seenHands[e.of] = e.cards;
        else for (const card of e.cards) seenFaceDown.push({ of: e.of, card });
      }
    }
    return {
      game: update.view,
      timers: update.timers,
      dice: update.dice ?? null,
      log: update.kind === 'sync' ? entries : [...s.log, ...entries].slice(-300),
      rolls: rolls.slice(-6),
      reveals,
      seenHands,
      seenFaceDown,
    };
  });
}

socket.on('connect', async () => {
  set({ connection: 'online' });
  const { session, watching } = useGame.getState();
  if (watching && !session) {
    const name = localStorage.getItem('fkfc.name') ?? 'Spectator';
    const r = await call('room:watch', { code: watching, name });
    if (!r.ok) leaveLocally();
    set({ restoring: false });
    return;
  }
  if (session) {
    const r = await call('room:resume', { code: session.code, token: session.token });
    if (r.ok) {
      set({ restoring: false });
      return;
    }
    leaveLocally();
  }
  // No seat in this tab (or it's gone): is this browser seated somewhere?
  const r = await call('room:restore');
  if (r.ok) {
    saveSession(r.session);
    set({ session: r.session });
  } else if (session) {
    notice(`Couldn't get back into room ${session.code}: ${r.error}`);
  }
  set({ restoring: false });
});
socket.on('disconnect', () => set({ connection: 'offline' }));
socket.on('connect_error', () => set({ connection: 'offline', restoring: false }));
socket.on('room:info', (room) => {
  if (!room.started && useGame.getState().game) clearGame();
  set({ room });
});
socket.on('room:chat', ({ messages, replace }) => {
  set((s) => ({ chat: replace ? messages : [...s.chat, ...messages].slice(-100) }));
  if (replace) return;
  const reactions = messages.filter((m) => m.reaction);
  if (reactions.length === 0) return;
  set((s) => ({ floats: [...s.floats, ...reactions] }));
  for (const r of reactions) {
    setTimeout(() => set((s) => ({ floats: s.floats.filter((f) => f.id !== r.id) })), 2600);
  }
});
socket.on('game:update', receive);
socket.on('room:closed', ({ reason }) => {
  leaveLocally();
  notice(
    reason === 'kicked'
      ? 'You were removed from the room.'
      : reason === 'left'
        ? 'You left the game.'
        : 'The room has closed.',
  );
});

socket.connect();

async function enter(r: Awaited<ReturnType<typeof call<'room:create'>>>): Promise<boolean> {
  if (!r.ok) {
    notice(r.error);
    return false;
  }
  saveSession(r.session);
  set({ session: r.session, notice: null });
  return true;
}

export const actions = {
  dismissNotice: () => set({ notice: null }),
  toggleSound: () => {
    const on = !useGame.getState().sound;
    setSoundOn(on);
    set({ sound: on });
    if (on) play('turn');
  },
  // The rules have their own URL (/rules), so they can be linked to and found by search engines.
  showRules: (show: boolean) => {
    if (show && location.pathname !== RULES_PATH)
      history.pushState({ rules: true }, '', RULES_PATH);
    else if (!show && location.pathname === RULES_PATH) {
      if ((history.state as { rules?: boolean } | null)?.rules) return history.back();
      history.replaceState(null, '', '/');
    }
    set({ screen: show ? 'rules' : 'main' });
    window.scrollTo(0, 0);
  },
  dismissReveal: (id: number) => set((s) => ({ reveals: s.reveals.filter((r) => r.id !== id) })),
  dismissRoll: (id: number) => set((s) => ({ rolls: s.rolls.filter((r) => r.id !== id) })),

  create: async (name: string) => enter(await call('room:create', { name })),
  join: async (code: string, name: string) => enter(await call('room:join', { code, name })),
  leave: async () => {
    if (useGame.getState().watching) {
      leaveLocally();
      // Reconnecting drops the spectator registration on the server.
      socket.disconnect().connect();
      return;
    }
    await call('room:leave');
    leaveLocally();
  },
  watch: async (code: string, name: string) => {
    const r = await call('room:watch', { code, name });
    if (!r.ok) {
      notice(r.error);
      return;
    }
    sessionStorage.setItem(WATCH_KEY, JSON.stringify(r.code));
    set({ watching: r.code, notice: null });
  },
  peek: (card: string | null) => set({ peek: card }),

  /** Runs a host or game request; returns the error message, or null on success. */
  async run(r: Promise<{ ok: true } | { ok: false; error: string }>): Promise<string | null> {
    const res = await r;
    return res.ok ? null : res.error;
  },
  start: () => actions.run(call('room:start')),
  kick: (playerId: string) => actions.run(call('room:kick', { playerId })),
  settings: (patch: Partial<RoomSettings>) => actions.run(call('room:settings', patch)),
  act: (action: ClientAction) => actions.run(call('game:action', action)),
  endNegotiation: () => actions.run(call('game:endNegotiation')),
  throwDie: (id: number, flick: Flick) => actions.run(call('game:throw', { id, flick })),
  reorder: (playerIds: string[]) => actions.run(call('room:reorder', { playerIds })),
  addBot: () => actions.run(call('room:addBot')),
  botSeat: (playerId: string) => actions.run(call('room:botSeat', { playerId })),
  rematch: () => actions.run(call('room:rematch')),
  say: (p: { text?: string; reaction?: string }) => actions.run(call('room:chat', p)),
};
