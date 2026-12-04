// HTTP + Socket.IO wiring around the RoomManager.

import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { CARDS } from '@fkfc/engine';
import type { AckResult, ClientToServerEvents, ServerToClientEvents } from '@fkfc/engine';
import { Server } from 'socket.io';
import { RoomError, RoomManager } from './rooms';
import type { ManagerOptions } from './rooms';
import { toAction } from './sanitize';
import { staticFiles } from './static';

export interface ServerOptions extends ManagerOptions {
  port?: number;
  clientOrigin?: string | string[];
  /** Built client to serve (apps/client/dist), for a single-process deployment. */
  clientDir?: string;
}

export interface FkfcServer {
  port: number;
  manager: RoomManager;
  close(): Promise<void>;
}

/**
 * The browser's device id: a random string the client keeps in localStorage and sends with
 * the handshake. It identifies the browser, not the player; which seat it holds is decided
 * here. (Not a cookie: those are blocked when client and server are on different sites.)
 */
function deviceOf(auth: unknown): string | undefined {
  const d = (auth as { device?: unknown } | undefined)?.device;
  return typeof d === 'string' && /^[\w-]{24,64}$/.test(d) ? d : undefined;
}

/** Runs a handler and turns its result or error into an ack. Unexpected errors are logged. */
function handle<T extends object>(ack: unknown, fn: () => T): void {
  if (typeof ack !== 'function') return;
  let result: AckResult<T>;
  try {
    result = { ok: true, ...fn() };
  } catch (e) {
    if (!(e instanceof RoomError)) console.error(e);
    result = { ok: false, error: e instanceof RoomError ? e.message : 'Something went wrong' };
  }
  (ack as (r: AckResult<T>) => void)(result);
}

export async function startServer(opts: ServerOptions = {}): Promise<FkfcServer> {
  const client = opts.clientDir ? staticFiles(opts.clientDir) : null;
  const http = createServer(async (req, res) => {
    if (req.url === '/health') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: true, cards: CARDS.length, rooms: manager.rooms.size }));
      return;
    }
    if (client && (await client(req, res))) return;
    res.writeHead(404).end();
  });

  const io = new Server<ClientToServerEvents, ServerToClientEvents>(http, {
    // No origin configured: accept any, so phones on the local network work in development.
    cors: { origin: opts.clientOrigin ?? true },
  });

  const manager: RoomManager = new RoomManager(
    {
      roomInfo: (ids, info) => {
        if (ids.length > 0) io.to(ids).emit('room:info', info);
      },
      gameUpdate: (id, update) => io.to(id).emit('game:update', update),
      closed: (id, reason) => io.to(id).emit('room:closed', { reason }),
      chat: (ids, payload) => {
        if (ids.length > 0) io.to(ids).emit('room:chat', payload);
      },
    },
    opts,
  );
  const restored = manager.restore();
  if (restored > 0) console.log(`Restored ${restored} saved room(s)`);
  manager.startSweeping();

  io.on('connection', (socket) => {
    const id = socket.id;
    const sid = deviceOf(socket.handshake.auth);
    socket.on('room:create', (p, ack) =>
      handle(ack, () => ({ session: manager.create(id, p?.name, sid) })),
    );
    socket.on('room:join', (p, ack) =>
      handle(ack, () => ({ session: manager.join(id, p?.code, p?.name, sid) })),
    );
    socket.on('room:resume', (p, ack) =>
      handle(ack, () => ({ session: manager.resume(id, p?.code, p?.token, sid) })),
    );
    socket.on('room:restore', (ack) =>
      handle(ack, () => ({ session: manager.restoreSession(id, sid) })),
    );
    socket.on('room:leave', (ack) => handle(ack, () => (manager.leave(id), {})));
    socket.on('room:kick', (p, ack) => handle(ack, () => (manager.kick(id, p?.playerId), {})));
    socket.on('room:settings', (p, ack) => handle(ack, () => (manager.settings(id, p), {})));
    socket.on('room:start', (ack) => handle(ack, () => (manager.start(id), {})));
    socket.on('game:action', (action, ack) =>
      handle(ack, () => {
        const { seat } = manager.where(id);
        manager.act(id, toAction(action, seat.playerId));
        return {};
      }),
    );
    socket.on('game:throw', (p, ack) =>
      handle(ack, () => {
        manager.throwDie(id, p?.id, p?.flick);
        return {};
      }),
    );
    socket.on('game:endNegotiation', (ack) => handle(ack, () => (manager.endNegotiation(id), {})));
    socket.on('room:watch', (p, ack) => handle(ack, () => manager.watch(id, p?.code, p?.name)));
    socket.on('room:reorder', (p, ack) =>
      handle(ack, () => (manager.reorder(id, p?.playerIds), {})),
    );
    socket.on('room:addBot', (ack) => handle(ack, () => (manager.addBot(id), {})));
    socket.on('room:botSeat', (p, ack) =>
      handle(ack, () => (manager.botSeat(id, p?.playerId), {})),
    );
    socket.on('room:rematch', (ack) => handle(ack, () => (manager.rematch(id), {})));
    socket.on('room:chat', (p, ack) => handle(ack, () => (manager.chat(id, p), {})));
    socket.on('disconnect', () => manager.detach(id));
  });

  await new Promise<void>((resolve) => http.listen(opts.port ?? 0, resolve));
  const port = (http.address() as AddressInfo).port;

  return {
    port,
    manager,
    close: () =>
      new Promise<void>((resolve) => {
        manager.close();
        io.close(() => {
          manager.store.close();
          resolve();
        });
      }),
  };
}
