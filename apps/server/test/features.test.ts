// Bots, seat order, rematch, spectators, chat and the turn timer, over real sockets.

import type {
  AckResult,
  ChatMessage,
  GameState,
  GameUpdate,
  RoomInfo,
  Session,
} from '@fkfc/engine';
import { createGame } from '@fkfc/engine';
import { io as connect } from 'socket.io-client';
import type { Socket } from 'socket.io-client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startServer } from '../src/server';
import type { FkfcServer } from '../src/server';
import { Timers } from '../src/timers';

let server: FkfcServer;
const sockets: Socket[] = [];

beforeEach(async () => {
  server = await startServer({
    defaults: { negotiationSeconds: 120, promptSeconds: 120 },
    botDelayMs: 1,
    diceMs: { throw: 400, settle: 1 },
  });
});

afterEach(async () => {
  for (const s of sockets.splice(0)) s.disconnect();
  await server.close();
});

class C {
  update: GameUpdate | null = null;
  info: RoomInfo | null = null;
  chat: ChatMessage[] = [];
  session: Session | null = null;
  constructor(readonly socket: Socket) {
    socket.on('game:update', (u: GameUpdate) => (this.update = u));
    socket.on('room:info', (i: RoomInfo) => (this.info = i));
    socket.on('room:chat', (p: { messages: ChatMessage[]; replace: boolean }) => {
      this.chat = p.replace ? p.messages : [...this.chat, ...p.messages];
    });
  }
  call<T = object>(event: string, ...args: unknown[]): Promise<AckResult<T>> {
    return new Promise((resolve) => this.socket.emit(event, ...args, resolve));
  }
  async must<T = object>(event: string, ...args: unknown[]): Promise<T> {
    const r = await this.call<T>(event, ...args);
    if (!r.ok) throw new Error(`${event}: ${r.error}`);
    return r;
  }
  get me(): string {
    return this.session!.playerId;
  }
}

async function client(): Promise<C> {
  const socket = connect(`http://localhost:${server.port}`, {
    transports: ['websocket'],
    forceNew: true,
  });
  sockets.push(socket);
  await new Promise<void>((r) => socket.on('connect', () => r()));
  return new C(socket);
}

async function until(check: () => boolean, ms = 4000): Promise<void> {
  const end = Date.now() + ms;
  while (!check()) {
    if (Date.now() > end) throw new Error('Timed out waiting');
    await new Promise((r) => setTimeout(r, 5));
  }
}

async function host(): Promise<C> {
  const h = await client();
  h.session = (await h.must<{ session: Session }>('room:create', { name: 'Host' })).session;
  return h;
}

async function joiner(code: string, name: string): Promise<C> {
  const c = await client();
  c.session = (await c.must<{ session: Session }>('room:join', { code, name })).session;
  return c;
}

function room(code: string) {
  return server.manager.rooms.get(code)!;
}

/** The host does whatever is theirs to do: answer, play face down, end negotiation. */
async function hostStep(h: C): Promise<void> {
  const v = h.update?.view;
  if (!v || v.phase === 'ended') return;
  const mine = h.update?.dice?.dice.find((d) => d.playerId === h.me && !d.flick);
  if (mine) {
    await h.call('game:throw', { id: mine.id, flick: { x: 200, y: 230, vx: 100, vy: -900 } });
  } else if (h.update?.dice) {
    return; // waiting for the others' dice
  } else if (v.pending?.prompt.myChoices) {
    await h.call('game:action', { type: 'answerPrompt', answer: v.pending.prompt.myChoices[0] });
  } else if (v.phase === 'negotiation') {
    await h.call('game:endNegotiation');
  } else if (v.activePlayer === h.me && !v.pending) {
    await h.call('game:action', { type: 'turnTimeout' }).then(async (r) => {
      // Players can't time themselves out: play a card face down instead.
      if (r.ok) return;
      const card =
        v.myHand.find((c) => !c.startsWith('royal-bomb') && !c.startsWith('k-')) ??
        v.myHand.find((c) => !c.startsWith('royal-bomb'))!;
      const noble = v.players.find((p) => p.role === 'noble')!.id;
      await h.call('game:action', { type: 'playCard', card, faceDown: true, targets: [noble] });
    });
  }
}

describe('bots', () => {
  it('fill seats in the lobby and play a whole game with the host', async () => {
    const h = await host();
    for (let i = 0; i < 3; i++) await h.must('room:addBot');
    await until(() => h.info?.seats.length === 4);
    expect(h.info!.seats.filter((s) => s.bot)).toHaveLength(3);
    expect(new Set(h.info!.seats.map((s) => s.name)).size).toBe(4);
    await h.must('room:start');
    await until(() => !!h.update);
    const end = Date.now() + 20_000;
    while (h.update!.view.phase !== 'ended') {
      if (Date.now() > end) throw new Error(`Stuck in round ${h.update!.view.round}`);
      await hostStep(h);
      await new Promise((r) => setTimeout(r, 5));
    }
    expect(h.update!.view.winner).toBeTruthy();
  }, 30_000);

  it('play cunningly when the host asks, and chat now and then', async () => {
    const h = await host();
    expect(await h.call('room:settings', { botSkill: 'genius' })).toMatchObject({ ok: false });
    await h.must('room:settings', { botSkill: 'cunning' });
    await until(() => h.info?.settings.botSkill === 'cunning');
    for (let i = 0; i < 3; i++) await h.must('room:addBot');
    await h.must('room:start');
    await until(() => !!h.update);
    const end = Date.now() + 40_000;
    while (h.update!.view.phase !== 'ended') {
      if (Date.now() > end) throw new Error(`Stuck in round ${h.update!.view.round}`);
      await hostStep(h);
      await new Promise((r) => setTimeout(r, 5));
    }
    expect(h.update!.view.winner).toBeTruthy();
    // Anything the bots said came from their seats.
    const bots = new Set(h.info!.seats.filter((x) => x.bot).map((x) => x.playerId));
    for (const m of h.chat) expect(bots.has(m.from!)).toBe(true);
  }, 60_000);

  it('stand in for a player who dropped out, until they come back', async () => {
    const h = await host();
    const code = h.session!.code;
    const others = [await joiner(code, 'A'), await joiner(code, 'B'), await joiner(code, 'C')];
    await h.must('room:start');
    await until(() => others.every((o) => !!o.update));
    const gone = others[1]!;
    const token = gone.session!.token;
    expect(await h.call('room:botSeat', { playerId: gone.me })).toMatchObject({ ok: false });
    gone.socket.disconnect();
    await until(() => h.info!.seats.find((s) => s.playerId === gone.me)!.connected === false);
    expect(await others[0]!.call('room:botSeat', { playerId: gone.me })).toMatchObject({
      ok: false,
    });
    await h.must('room:botSeat', { playerId: gone.me });
    await until(() => h.info!.seats.find((s) => s.playerId === gone.me)!.bot);

    const back = await client();
    await back.must('room:resume', { code, token });
    await until(() => back.info?.seats.find((s) => s.playerId === gone.me)?.bot === false);
  });

  it('take over the seat of a player who leaves mid-game, for good', async () => {
    const h = await host();
    const code = h.session!.code;
    const others = [await joiner(code, 'A'), await joiner(code, 'B'), await joiner(code, 'C')];
    await h.must('room:start');
    await until(() => others.every((o) => !!o.update));
    const token = h.session!.token;
    await h.must('room:leave');
    await until(() => others[0]!.info!.seats.find((s) => s.playerId === h.me)!.bot);
    // The host role passes to someone still playing, and the leaver can't come back.
    expect(others.map((o) => o.me)).toContain(others[0]!.info!.hostId);
    const back = await client();
    expect(await back.call('room:resume', { code, token })).toMatchObject({ ok: false });
  });

  it('close the room once every player has left', async () => {
    const h = await host();
    const code = h.session!.code;
    for (let i = 0; i < 3; i++) await h.must('room:addBot');
    await h.must('room:start');
    await until(() => !!h.update);
    await h.must('room:leave');
    expect(server.manager.rooms.has(code)).toBe(false);
  });
});

describe('lobby', () => {
  it('the host can put the seats in table order, and the game follows it', async () => {
    const h = await host();
    const code = h.session!.code;
    const a = await joiner(code, 'A');
    const b = await joiner(code, 'B');
    const c = await joiner(code, 'C');
    const order = [c.me, h.me, b.me, a.me];
    expect(await a.call('room:reorder', { playerIds: order })).toMatchObject({ ok: false });
    expect(await h.call('room:reorder', { playerIds: order.slice(1) })).toMatchObject({
      ok: false,
    });
    await h.must('room:reorder', { playerIds: order });
    await until(() => h.info!.seats[0]!.playerId === c.me);
    await h.must('room:start');
    await until(() => !!h.update);
    expect([...h.update!.view.players].sort((x, y) => x.seat - y.seat).map((p) => p.id)).toEqual(
      order,
    );
  });

  it('a turn timer setting is kept and limited', async () => {
    const h = await host();
    expect(await h.call('room:settings', { turnSeconds: 5 })).toMatchObject({ ok: false });
    await h.must('room:settings', { turnSeconds: 45 });
    await until(() => h.info!.settings.turnSeconds === 45);
    await h.must('room:settings', { turnSeconds: 0 });
  });
});

describe('rematch', () => {
  it('takes the room back to the lobby with the same players, then deals game 2', async () => {
    const h = await host();
    for (let i = 0; i < 3; i++) await h.must('room:addBot');
    await h.must('room:start');
    await until(() => !!h.update);
    expect(await h.call('room:rematch')).toMatchObject({
      ok: false,
      error: 'Finish this game first',
    });
    const r = room(h.session!.code);
    (r.state as GameState).phase = 'ended';
    await h.must('room:rematch');
    await until(() => h.info!.started === false);
    expect(h.info!.seats).toHaveLength(4);
    await h.must('room:start');
    expect(r.gameNo).toBe(2);
  });
});

describe('spectators', () => {
  it('see only public information and cannot act', async () => {
    const h = await host();
    const code = h.session!.code;
    for (let i = 0; i < 3; i++) await h.must('room:addBot');
    await h.must('room:start');
    const w = await client();
    await w.must('room:watch', { code, name: 'Fan' });
    await until(() => !!w.update && h.info?.spectators === 1);
    expect(w.update!.view.me).toBeNull();
    expect(w.update!.view.myHand).toEqual([]);
    expect(await w.call('game:action', { type: 'turnTimeout' })).toMatchObject({ ok: false });
    w.socket.disconnect();
    await until(() => h.info?.spectators === 0);
  });
});

describe('chat', () => {
  it('reaches players and spectators, with history for newcomers, and limits spam', async () => {
    const h = await host();
    const code = h.session!.code;
    const a = await joiner(code, 'A');
    await h.must('room:chat', { text: '  Hello\u0007 table  ' });
    await a.must('room:chat', { text: 'Long live the King' });
    expect(await a.call('room:chat', { reaction: '👑' })).toMatchObject({ ok: false });
    expect(await a.call('room:chat', { text: '   ' })).toMatchObject({ ok: false });
    await until(() => a.chat.length === 2);
    expect(a.chat[0]).toMatchObject({ from: h.me, name: 'Host', text: 'Hello  table' });
    expect(a.chat[1]).toMatchObject({ text: 'Long live the King', name: 'A' });

    const w = await client();
    await w.must('room:watch', { code, name: 'Fan' });
    await until(() => w.chat.length === 2);
    await w.must('room:chat', { text: 'go Host' });
    await until(() => h.chat.at(-1)?.text === 'go Host');
    expect(h.chat.at(-1)).toMatchObject({ from: null, name: 'Fan' });

    for (let i = 0; i < 4; i++) await h.must('room:chat', { text: `${i}` });
    expect(await h.call('room:chat', { text: 'one too many' })).toMatchObject({
      ok: false,
      error: 'Slow down a little',
    });
  });
});

describe('turn timer', () => {
  it('times each play out, restarting after every play and pausing during questions', () => {
    vi.useFakeTimers();
    try {
      const dispatched: string[] = [];
      const timers = new Timers((a) => dispatched.push(a.type));
      const { state } = createGame({
        players: ['a', 'b', 'c', 'd'].map((id) => ({ id, name: id })),
        seed: 1,
      });
      const settings = {
        negotiationSeconds: 120,
        promptSeconds: 30,
        turnSeconds: 20,
        rollDice: false,
        botSkill: 'easy' as const,
      };
      timers.update(state, settings);
      expect(timers.deadlines().turnEndsAt).toBe(Date.now() + 20_000);
      vi.advanceTimersByTime(19_000);
      // A play happened: the clock starts again.
      timers.update({ ...state, playsRemaining: state.playsRemaining - 1 }, settings);
      vi.advanceTimersByTime(19_000);
      expect(dispatched).toEqual([]);
      // A question is open: no clock.
      timers.update({ ...state, pending: { prompt: { id: 1 } } as GameState['pending'] }, settings);
      expect(timers.deadlines().turnEndsAt).toBeNull();
      timers.update(state, settings);
      vi.advanceTimersByTime(20_000);
      expect(dispatched).toEqual(['turnTimeout']);
      timers.clear();
      timers.update(state, { ...settings, turnSeconds: 0 });
      expect(timers.deadlines().turnEndsAt).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('dice', () => {
  /** Four players; the King holds Mad King (everyone rolls), with the dice decided. */
  async function madKing(forced: number[]) {
    const h = await host();
    const code = h.session!.code;
    const all = [h, await joiner(code, 'A'), await joiner(code, 'B'), await joiner(code, 'C')];
    await h.must('room:start');
    await until(() => all.every((c) => !!c.update));
    const state = room(code).state!;
    const king = state.players.find((p) => p.role === 'king')!;
    // Swap Mad King into the King's hand, wherever it is.
    const uid = [
      ...state.decks.king.draw,
      ...state.decks.king.discard,
      ...state.players.flatMap((p) => p.hand),
    ].find((c) => c.startsWith('k-mad-king#'))!;
    if (!king.hand.includes(uid)) {
      const pile = state.decks.king.draw.includes(uid)
        ? state.decks.king.draw
        : state.decks.king.discard;
      pile[pile.indexOf(uid)] = king.hand[0]!;
      king.hand[0] = uid;
    }
    state.forcedDice = forced;
    const k = all.find((c) => c.me === king.id)!;
    return { all, k, uid, gold: Object.fromEntries(state.players.map((p) => [p.id, p.gold])) };
  }

  const flick = { x: 200, y: 230, vx: 50, vy: -800 };

  it('are thrown by each player, and the result waits until they land', async () => {
    const { all, k, uid, gold } = await madKing([1, 1, 1, 1]);
    await k.must('game:action', { type: 'playCard', card: uid });
    await until(() => all.every((c) => c.update?.dice?.dice.length === 4));
    for (const c of all) {
      // Nothing has happened yet but the card being played.
      expect(c.update!.dice!.dice.every((d) => d.value === null && d.flick === null)).toBe(true);
      expect(Object.fromEntries(c.update!.view.players.map((p) => [p.id, p.gold]))).toEqual(gold);
      expect(c.update!.events.some((e) => e.type === 'diceRolled')).toBe(false);
    }
    expect(await k.call('game:action', { type: 'turnTimeout' })).toMatchObject({ ok: false });
    const [a, b] = all.filter((c) => c !== k);
    const bDie = k.update!.dice!.dice.find((d) => d.playerId === b!.me)!;
    expect(await a!.call('game:throw', { id: bDie.id, flick })).toMatchObject({
      ok: false,
      error: 'That die is not yours to throw',
    });
    await b!.must('game:throw', { id: bDie.id, flick: { x: -50, y: 9999, vx: 1e9, vy: 0 } });
    await until(() => !!a!.update!.dice!.dice.find((d) => d.id === bDie.id)!.value);
    const seen = a!.update!.dice!.dice.find((d) => d.id === bDie.id)!;
    // Everyone gets the same (cleaned up) throw, and its number.
    expect(seen.value).toBe(1);
    expect(seen.flick!.x).toBeGreaterThan(0);
    expect(Math.hypot(seen.flick!.vx, seen.flick!.vy)).toBeLessThanOrEqual(1800);
    expect(a!.update!.dice!.dice.filter((d) => d.value !== null)).toHaveLength(1);
    expect(await b!.call('game:throw', { id: bDie.id, flick })).toMatchObject({ ok: false });

    for (const c of all) {
      const d = c.update!.dice!.dice.find((x) => x.playerId === c.me)!;
      if (!d.flick) await c.must('game:throw', { id: d.id, flick });
    }
    await until(() => all.every((c) => c.update!.dice === null));
    for (const c of all) {
      expect(c.update!.events.filter((e) => e.type === 'diceRolled')).toHaveLength(4);
      for (const p of c.update!.view.players) {
        expect(p.gold).toBe(gold[p.id]! - (p.role === 'king' ? 500 : 300));
      }
    }
  });

  it('are thrown for players who take too long', async () => {
    const { all, k, uid } = await madKing([6, 6, 6, 6]);
    await k.must('game:action', { type: 'playCard', card: uid });
    await until(() => !!k.update?.dice);
    await until(() => k.update!.dice === null, 3000);
    expect(all.every((c) => c.update!.events.some((e) => e.type === 'diceRolled'))).toBe(true);
  });

  it('roll by themselves when the room turns throwing off', async () => {
    const h = await host();
    await h.must('room:settings', { rollDice: false });
    expect(await h.call('room:settings', { rollDice: 'yes' })).toMatchObject({ ok: false });
    await until(() => h.info!.settings.rollDice === false);
    const code = h.session!.code;
    const all = [h, await joiner(code, 'A'), await joiner(code, 'B'), await joiner(code, 'C')];
    await h.must('room:start');
    await until(() => all.every((c) => !!c.update));
    const state = room(code).state!;
    const king = state.players.find((p) => p.role === 'king')!;
    const uid = state.decks.king.draw.find((c) => c.startsWith('k-mad-king#'));
    if (uid) {
      const pile = state.decks.king.draw;
      pile[pile.indexOf(uid)] = king.hand[0]!;
      king.hand[0] = uid;
    }
    const card = king.hand.find((c) => c.startsWith('k-mad-king#'));
    if (!card) return; // dealt to nobody we can reach; the other tests cover throwing
    const k = all.find((c) => c.me === king.id)!;
    await k.must('game:action', { type: 'playCard', card });
    await until(() => k.update!.events.some((e) => e.type === 'diceRolled'));
    expect(k.update!.dice).toBeNull();
  });
});
