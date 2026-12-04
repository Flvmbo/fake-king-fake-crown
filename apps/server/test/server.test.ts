// End-to-end over real sockets: lobby, start, redacted views, action routing, reconnect,
// replacing a player, and the server-side timers.

import type {
  AckResult,
  ClientToServerEvents,
  GameUpdate,
  RoomInfo,
  ServerToClientEvents,
  Session,
} from '@fkfc/engine';
import { io as connect } from 'socket.io-client';
import type { Socket } from 'socket.io-client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { startServer } from '../src/server';
import type { FkfcServer } from '../src/server';

type ClientSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

class Client {
  info: RoomInfo | null = null;
  update: GameUpdate | null = null;
  updates: GameUpdate[] = [];
  closed: string | null = null;
  session: Session | null = null;

  constructor(readonly socket: ClientSocket) {
    socket.on('room:info', (i) => (this.info = i));
    socket.on('game:update', (u) => {
      this.update = u;
      this.updates.push(u);
    });
    socket.on('room:closed', (p) => (this.closed = p.reason));
  }

  /** Emits an event and resolves with its ack. */
  call<T = object>(event: keyof ClientToServerEvents, ...args: unknown[]): Promise<AckResult<T>> {
    return new Promise((resolve) => {
      (this.socket.emit as (...a: unknown[]) => void)(event, ...args, resolve);
    });
  }

  async must<T = object>(event: keyof ClientToServerEvents, ...args: unknown[]): Promise<T> {
    const r = await this.call<T>(event, ...args);
    if (!r.ok) throw new Error(`${event}: ${r.error}`);
    return r;
  }

  get me(): string {
    return this.session?.playerId as string;
  }
}

let server: FkfcServer;
const clients: Client[] = [];

async function client(): Promise<Client> {
  const socket: ClientSocket = connect(`http://localhost:${server.port}`, {
    transports: ['websocket'],
    forceNew: true,
  });
  await new Promise<void>((resolve) => socket.on('connect', () => resolve()));
  const c = new Client(socket);
  clients.push(c);
  return c;
}

const tick = (ms = 30) => new Promise((r) => setTimeout(r, ms));

async function until(check: () => boolean, ms = 2000): Promise<void> {
  const end = Date.now() + ms;
  while (!check()) {
    if (Date.now() > end) throw new Error('Timed out waiting');
    await tick(10);
  }
}

/** A host plus `n - 1` more players, all in one lobby. */
async function lobby(n: number): Promise<Client[]> {
  const host = await client();
  host.session = (await host.must<{ session: Session }>('room:create', { name: 'Host' })).session;
  const all = [host];
  for (let i = 1; i < n; i++) {
    const c = await client();
    c.session = (
      await c.must<{ session: Session }>('room:join', { code: host.session.code, name: `P${i}` })
    ).session;
    all.push(c);
  }
  await until(() => all.every((c) => c.info?.seats.length === n));
  return all;
}

async function startedGame(n = 4): Promise<Client[]> {
  const all = await lobby(n);
  await all[0]!.must('room:start');
  await until(() => all.every((c) => c.update?.kind === 'sync'));
  return all;
}

function active(all: Client[]): Client {
  const id = all[0]!.update!.view.activePlayer;
  return all.find((c) => c.me === id)!;
}

/** The active player places their first card face down (always legal). */
async function playFaceDown(all: Client[]): Promise<void> {
  const c = active(all);
  const v = c.update!.view;
  const card = v.myHand.find((x) => !x.startsWith('royal-bomb'))!;
  const noble = v.players.find((p) => p.role === 'noble')!.id;
  await c.must('game:action', { type: 'playCard', card, faceDown: true, targets: [noble] });
  await until(() =>
    all.every(
      (x) =>
        x.update!.view.playsRemaining === c.update!.view.playsRemaining &&
        x.update!.view.activePlayer === c.update!.view.activePlayer,
    ),
  );
}

beforeEach(async () => {
  server = await startServer({ defaults: { negotiationSeconds: 120, promptSeconds: 120 } });
});

afterEach(async () => {
  for (const c of clients.splice(0)) c.socket.disconnect();
  await server.close();
});

describe('lobby', () => {
  it('creates a room and lets players join by code', async () => {
    const all = await lobby(4);
    const info = all[3]!.info!;
    expect(info.code).toMatch(/^[A-Z]{5}$/);
    expect(info.hostId).toBe(all[0]!.me);
    expect(info.seats.map((s) => s.name)).toEqual(['Host', 'P1', 'P2', 'P3']);
    expect(info.started).toBe(false);
  });

  it('rejects bad codes, duplicate names, a full room, and bad names', async () => {
    const all = await lobby(8);
    const code = all[0]!.session!.code;
    const c = await client();
    expect(await c.call('room:join', { code: 'ZZZZZ', name: 'X' })).toMatchObject({ ok: false });
    expect(await c.call('room:join', { code, name: 'x'.repeat(21) })).toMatchObject({ ok: false });
    expect(await c.call('room:join', { code, name: 'Ninth' })).toEqual({
      ok: false,
      error: 'That room is full',
    });
    await all[7]!.must('room:leave');
    expect(await c.call('room:join', { code: code.toLowerCase(), name: 'p1' })).toMatchObject({
      ok: false,
      error: 'Someone in the room already has that name',
    });
    expect((await c.call('room:join', { code, name: 'Ninth' })).ok).toBe(true);
  });

  it('only the host can start, kick or change settings; at least 4 players', async () => {
    const all = await lobby(3);
    expect(await all[1]!.call('room:start')).toEqual({
      ok: false,
      error: 'Only the host can do that',
    });
    expect(await all[0]!.call('room:start')).toEqual({
      ok: false,
      error: 'You need at least 4 players',
    });
    expect((await all[1]!.call('room:settings', { promptSeconds: 10 })).ok).toBe(false);
    expect((await all[0]!.call('room:settings', { promptSeconds: 1 })).ok).toBe(false);
    await all[0]!.must('room:settings', { promptSeconds: 15 });
    await until(() => all[2]!.info?.settings.promptSeconds === 15);

    await all[0]!.must('room:kick', { playerId: all[2]!.me });
    await until(() => all[2]!.closed === 'kicked' && all[1]!.info?.seats.length === 2);
  });

  it('passes the host on when the host leaves the lobby', async () => {
    const all = await lobby(3);
    await all[0]!.must('room:leave');
    await until(() => all[1]!.info?.hostId === all[1]!.me && all[1]!.info.seats.length === 2);
  });
});

describe('game', () => {
  it('sends each player only their own hand', async () => {
    const all = await startedGame(5);
    const hands = all.map((c) => c.update!.view.myHand);
    for (const h of hands) expect(h).toHaveLength(8);
    for (const [i, c] of all.entries()) {
      const json = JSON.stringify(c.updates);
      for (const [j, h] of hands.entries()) {
        if (i === j) continue;
        for (const card of h) expect(json).not.toContain(`"${card}"`);
      }
    }
    expect(all[2]!.info!.started).toBe(true);
  });

  it('routes actions through the engine, as the sender, and broadcasts', async () => {
    const all = await startedGame(4);
    const king = active(all);
    const noble = all.find((c) => c !== king)!;
    const nobleCard = noble.update!.view.myHand[0];
    // Not your turn, even when claiming to be someone else.
    expect(
      await noble.call('game:action', {
        type: 'playCard',
        playerId: king.me,
        card: nobleCard,
        faceDown: true,
      }),
    ).toMatchObject({ ok: false });
    // Timer actions are server-only.
    expect(await king.call('game:action', { type: 'promptTimeout' })).toEqual({
      ok: false,
      error: 'Unknown action',
    });
    expect(await king.call('game:action', null)).toEqual({ ok: false, error: 'Invalid action' });

    await playFaceDown(all);
    for (const c of all) {
      expect(c.update!.kind).toBe('delta');
      expect(c.update!.events.some((e) => e.type === 'cardPlacedFaceDown')).toBe(true);
    }
  });

  it('lets a player reconnect into their seat with their token', async () => {
    const all = await startedGame(4);
    const p = all[2]!;
    const hand = p.update!.view.myHand;
    p.socket.disconnect();
    await until(() => all[0]!.info!.seats.find((s) => s.playerId === p.me)?.connected === false);

    const again = await client();
    const r = await again.must<{ session: Session }>('room:resume', p.session);
    expect(r.session.playerId).toBe(p.me);
    await until(() => again.update?.kind === 'sync');
    expect(again.update!.view.myHand).toEqual(hand);
    expect(again.update!.events.some((e) => e.type === 'gameStarted')).toBe(true);
    expect(
      await (await client()).call('room:resume', { ...p.session, token: 'nope' }),
    ).toMatchObject({ ok: false });
  });

  it('lets the host open a disconnected seat for a new player', async () => {
    const all = await startedGame(4);
    const gone = all[3]!;
    const code = gone.session!.code;
    expect(await all[0]!.call('room:kick', { playerId: gone.me })).toEqual({
      ok: false,
      error: 'Only a disconnected player can be replaced',
    });
    gone.socket.disconnect();
    await until(() => all[0]!.info!.seats[3]!.connected === false);
    const newcomer = await client();
    expect(await newcomer.call('room:join', { code, name: 'Late' })).toEqual({
      ok: false,
      error: 'That game has already started',
    });
    await all[0]!.must('room:kick', { playerId: gone.me });
    const r = await newcomer.must<{ session: Session }>('room:join', { code, name: 'Late' });
    expect(r.session.playerId).toBe(gone.me);
    expect(await (await client()).call('room:resume', gone.session)).toMatchObject({ ok: false });
    await until(() => newcomer.update?.view.myHand.length === 8);
  });
});

describe('timers', () => {
  it('ends the negotiation phase when its time runs out', async () => {
    await server.close();
    server = await startServer({ defaults: { negotiationSeconds: 0.2, promptSeconds: 120 } });
    const all = await startedGame(4);
    while (all[0]!.update!.view.phase === 'playing') await playFaceDown(all);
    const neg = all[0]!.update!;
    expect(neg.view.phase).toBe('negotiation');
    expect(neg.timers.negotiationEndsAt).toBeGreaterThan(Date.now() - 50);
    await until(() => all[0]!.update!.view.round === 2);
    expect(all[0]!.update!.view.phase).toBe('playing');
    expect(all[0]!.update!.timers.negotiationEndsAt).toBeNull();
  });

  it('lets the host end negotiation early', async () => {
    const all = await startedGame(4);
    while (all[0]!.update!.view.phase === 'playing') await playFaceDown(all);
    expect(await all[1]!.call('game:endNegotiation')).toMatchObject({ ok: false });
    await all[0]!.must('game:endNegotiation');
    await until(() => all[1]!.update!.view.round === 2);
  });

  it('carries out a deal between two players, keeping the offer between them', async () => {
    const all = await startedGame(5);
    while (all[0]!.update!.view.phase === 'playing') await playFaceDown(all);
    const view = all[0]!.update!.view;
    const [a, b, c] = view.players
      .filter((p) => p.role === 'noble')
      .map((p) => all.find((x) => x.me === p.id)!);
    const mine = a!.update!.view.myHand[0]!;
    await a!.must('game:action', {
      type: 'offerTrade',
      to: b!.me,
      give: { gold: 200, card: mine },
      ask: { gold: 0, card: true },
    });
    await until(() => (b!.update!.view.negotiation?.offers.length ?? 0) === 1);
    expect(c!.update!.view.negotiation?.offers).toEqual([]);
    const offer = b!.update!.view.negotiation!.offers[0]!;
    expect(offer.give.card).toBe(mine);
    const theirs = b!.update!.view.myHand[0]!;
    // Anything beyond the known fields is dropped before the engine sees it.
    expect(
      await b!.call('game:action', {
        type: 'answerTrade',
        offerId: offer.id,
        accept: true,
        card: 7,
      }),
    ).toMatchObject({ ok: false, error: 'Invalid card' });
    await b!.must('game:action', {
      type: 'answerTrade',
      offerId: offer.id,
      accept: true,
      card: theirs,
    });
    await until(() => a!.update!.view.myHand.includes(theirs));
    expect(b!.update!.view.myHand).toContain(mine);
    await until(() => c!.update!.view.negotiation?.received[b!.me] === 200);
    const seen = c!.updates.flatMap((u) => u.events).find((e) => e.type === 'tradeCompleted');
    expect(seen).toMatchObject({ card: null, cardsHidden: 2 });
  });

  it('applies default answers when a prompt times out', async () => {
    await server.close();
    server = await startServer({ defaults: { negotiationSeconds: 120, promptSeconds: 0.2 } });
    const all = await startedGame(4);
    const king = active(all);
    // Put a Royal Parrot in the King's hand, swapping it with whatever card held it.
    const room = server.manager.rooms.get(king.session!.code)!;
    const state = room.state!;
    const hand = state.players.find((p) => p.id === king.me)!.hand;
    const locs = [...state.players.map((p) => p.hand), state.decks.king.draw];
    const loc = locs.find((l) => l.some((c) => c.startsWith('k-royal-parrot#')))!;
    const i = loc.findIndex((c) => c.startsWith('k-royal-parrot#'));
    [loc[i], hand[0]] = [hand[0]!, loc[i]!];
    const target = all.find((c) => c !== king)!;

    await king.must('game:action', { type: 'playCard', card: hand[0], targets: [target.me] });
    await until(() => Array.isArray(target.update!.view.pending?.prompt.myChoices));
    expect(target.update!.timers.promptEndsAt).not.toBeNull();
    const before = target.update!.view.players.find((p) => p.id === target.me)!.gold;
    await until(() => target.update!.view.pending === null);
    expect(target.update!.view.players.find((p) => p.id === target.me)!.gold).toBe(before - 300);
  });
});
