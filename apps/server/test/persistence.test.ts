// Saved rooms survive a restart; the action log replays to the same game; a browser's
// device id gets the player back into their seat.

import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { STATE_VERSION, apply, createGame, viewFor } from '@fkfc/engine';
import type { AckResult, GameState, GameUpdate, Session } from '@fkfc/engine';
import { io as connect } from 'socket.io-client';
import type { Socket } from 'socket.io-client';
import { afterEach, describe, expect, it } from 'vitest';
import { startServer } from '../src/server';
import type { FkfcServer } from '../src/server';
import { SqliteStore } from '../src/storage';

const servers: FkfcServer[] = [];
const sockets: Socket[] = [];

afterEach(async () => {
  for (const s of sockets.splice(0)) s.disconnect();
  for (const s of servers.splice(0)) await s.close().catch(() => {});
});

function dbFile(): string {
  return join(mkdtempSync(join(tmpdir(), 'fkfc-db-')), 'fkfc.db');
}

async function boot(path: string): Promise<FkfcServer> {
  const s = await startServer({
    store: new SqliteStore(path),
    defaults: { negotiationSeconds: 120, promptSeconds: 120 },
  });
  servers.push(s);
  return s;
}

class Player {
  update: GameUpdate | null = null;
  session: Session | null = null;
  constructor(readonly socket: Socket) {
    socket.on('game:update', (u: GameUpdate) => (this.update = u));
  }
  call<T = object>(event: string, ...args: unknown[]): Promise<AckResult<T>> {
    return new Promise((resolve) => this.socket.emit(event, ...args, resolve));
  }
  async must<T = object>(event: string, ...args: unknown[]): Promise<T> {
    const r = await this.call<T>(event, ...args);
    if (!r.ok) throw new Error(`${event}: ${r.error}`);
    return r;
  }
}

async function player(server: FkfcServer, device?: string): Promise<Player> {
  const socket = connect(`http://localhost:${server.port}`, {
    transports: ['websocket'],
    forceNew: true,
    ...(device && { auth: { device } }),
  });
  sockets.push(socket);
  await new Promise<void>((r) => socket.on('connect', () => r()));
  return new Player(socket);
}

async function until(check: () => boolean, ms = 2000): Promise<void> {
  const end = Date.now() + ms;
  while (!check()) {
    if (Date.now() > end) throw new Error('Timed out waiting');
    await new Promise((r) => setTimeout(r, 10));
  }
}

const sid = (n: number) => `device-${n}-${'x'.repeat(24)}`;

async function startedGame(server: FkfcServer, devices = false): Promise<Player[]> {
  const all: Player[] = [];
  for (let i = 0; i < 4; i++) {
    const p = await player(server, devices ? sid(i + 1) : undefined);
    p.session = (
      i === 0
        ? await p.must<{ session: Session }>('room:create', { name: 'Host' })
        : await p.must<{ session: Session }>('room:join', {
            code: all[0]!.session!.code,
            name: `P${i}`,
          })
    ).session;
    all.push(p);
  }
  await all[0]!.must('room:start');
  await until(() => all.every((p) => p.update?.kind === 'sync'));
  return all;
}

async function playFaceDown(all: Player[]): Promise<void> {
  const id = all[0]!.update!.view.activePlayer;
  const p = all.find((x) => x.session!.playerId === id)!;
  const v = p.update!.view;
  const card = v.myHand.find((c) => !c.startsWith('royal-bomb'))!;
  const noble = v.players.find((x) => x.role === 'noble')!.id;
  const before = all[0]!.update!;
  await p.must('game:action', { type: 'playCard', card, faceDown: true, targets: [noble] });
  await until(() => all[0]!.update !== before);
}

function liveState(server: FkfcServer, code: string): GameState {
  return server.manager.rooms.get(code)!.state!;
}

describe('saving rooms', () => {
  it('a restarted server picks the game up where it left off', async () => {
    const path = dbFile();
    const first = await boot(path);
    const all = await startedGame(first);
    for (let i = 0; i < 3; i++) await playFaceDown(all);
    const code = all[0]!.session!.code;
    const before = liveState(first, code);
    const myView = viewFor(before, all[1]!.session!.playerId);

    await first.close();
    servers.splice(servers.indexOf(first), 1);

    const second = await boot(path);
    expect(liveState(second, code)).toEqual(before);
    const back = await player(second);
    await back.must('room:resume', { code, token: all[1]!.session!.token });
    await until(() => back.update?.kind === 'sync');
    expect(back.update!.view).toEqual(myView);
    expect(back.update!.events.length).toBeGreaterThan(0);
  });

  it('keeps dice waiting to be thrown across a restart, results still hidden', async () => {
    const path = dbFile();
    const first = await boot(path);
    const all = await startedGame(first);
    const code = all[0]!.session!.code;
    const room = first.manager.rooms.get(code)!;
    const s = room.state!;
    const king = s.players.find((p) => p.role === 'king')!;
    const uid = [
      ...s.decks.king.draw,
      ...s.decks.king.discard,
      ...s.players.flatMap((p) => p.hand),
    ].find((c) => c.startsWith('k-mad-king#'))!;
    if (!king.hand.includes(uid)) {
      const pile = s.decks.king.draw.includes(uid) ? s.decks.king.draw : s.decks.king.discard;
      pile[pile.indexOf(uid)] = king.hand[0]!;
      king.hand[0] = uid;
    }
    expect(room.dispatch({ type: 'playCard', playerId: king.id, card: uid })).toBeNull();
    const thrower = all[1]!;
    await until(() => !!thrower.update?.dice);
    const die = thrower.update!.dice!.dice.find((d) => d.playerId === thrower.session!.playerId)!;
    await thrower.must('game:throw', { id: die.id, flick: { x: 200, y: 200, vx: 0, vy: -900 } });
    const after = room.state!;

    await first.close();
    servers.splice(servers.indexOf(first), 1);

    const second = await boot(path);
    expect(liveState(second, code)).toEqual(after);
    const back = await player(second);
    await back.must('room:resume', { code, token: all[2]!.session!.token });
    await until(() => back.update?.kind === 'sync');
    const dice = back.update!.dice!.dice;
    expect(dice).toHaveLength(4);
    // The throw made before the restart is kept, and only its number is known.
    expect(dice.filter((d) => d.value !== null).map((d) => d.id)).toEqual([die.id]);
    expect(back.update!.events.some((e) => e.type === 'diceRolled')).toBe(false);
    const mine = dice.find((d) => d.playerId === all[2]!.session!.playerId)!;
    await back.must('game:throw', { id: mine.id, flick: { x: 200, y: 200, vx: 0, vy: -900 } });
  });

  it('brings the negotiation clock back with its original deadline', async () => {
    const path = dbFile();
    const first = await boot(path);
    const all = await startedGame(first);
    while (all[0]!.update!.view.phase === 'playing') await playFaceDown(all);
    const endsAt = all[0]!.update!.timers.negotiationEndsAt;
    expect(endsAt).not.toBeNull();
    await first.close();
    servers.splice(0, 1);

    const second = await boot(path);
    const room = second.manager.rooms.get(all[0]!.session!.code)!;
    expect(room.timers.deadlines().negotiationEndsAt).toBe(endsAt);
  });

  it('logs every action, and replaying the log rebuilds the same game', async () => {
    const path = dbFile();
    const server = await boot(path);
    const all = await startedGame(server);
    while (all[0]!.update!.view.phase === 'playing') await playFaceDown(all);
    await all[0]!.must('game:endNegotiation');
    await playFaceDown(all);

    const code = all[0]!.session!.code;
    const log = new SqliteStore(path).gameLog(code, 1)!;
    expect(log.actions.length).toBeGreaterThan(5);
    let state = createGame(log.setup).state;
    for (const action of log.actions) {
      const r = apply(state, action);
      if (!r.ok) throw new Error(r.error);
      state = r.state;
    }
    expect(state).toEqual(liveState(server, code));
  });

  it('drops rooms saved by another state version instead of loading them', async () => {
    const path = dbFile();
    const store = new SqliteStore(path);
    const rec = {
      version: STATE_VERSION - 1,
      code: 'OLDXX',
      hostId: 'a',
      settings: {
        negotiationSeconds: 120,
        promptSeconds: 30,
        turnSeconds: 0,
        rollDice: false,
        botSkill: 'easy' as const,
      },
      seats: [{ playerId: 'a', name: 'A', token: 't', open: false }],
      state: null,
      history: [],
      deadlines: { negotiationEndsAt: null, promptEndsAt: null, turnEndsAt: null },
      gameNo: 0,
      chat: [],
      lastConnected: 0,
    };
    store.save(rec);
    store.close();
    const server = await boot(path);
    expect(server.manager.rooms.has('OLDXX')).toBe(false);
  });
});

describe('device id', () => {
  it('ignores ids that are missing or malformed', async () => {
    const server = await boot(':memory:');
    const p = await player(server, 'short');
    await p.must('room:create', { name: 'A' });
    expect(server.manager.rooms.values().next().value!.seats[0]!.sid).toBeUndefined();
  });

  it('puts a browser back in its seat after the tab was closed, even after a restart', async () => {
    const path = dbFile();
    const first = await boot(path);
    const all = await startedGame(first, true);
    const me = all[2]!.session!;
    all[2]!.socket.disconnect();

    // A new tab: no saved session in the page, only the cookie.
    const tab = await player(first, sid(3));
    const r = await tab.must<{ session: Session }>('room:restore');
    expect(r.session).toMatchObject({ code: me.code, playerId: me.playerId });
    await until(() => tab.update?.kind === 'sync');

    await first.close();
    servers.splice(0, 1);
    const second = await boot(path);
    const later = await player(second, sid(3));
    const again = await later.must<{ session: Session }>('room:restore');
    expect(again.session.playerId).toBe(me.playerId);

    // Another browser (or none) gets nothing.
    expect(await (await player(second, sid(9))).call('room:restore')).toMatchObject({ ok: false });
    expect(await (await player(second)).call('room:restore')).toMatchObject({ ok: false });
  });

  it('forgets the seat when the player leaves on purpose', async () => {
    const server = await boot(':memory:');
    const p = await player(server, sid(5));
    await p.must('room:create', { name: 'Solo' });
    await p.must('room:leave');
    expect(await (await player(server, sid(5))).call('room:restore')).toMatchObject({ ok: false });
  });
});
