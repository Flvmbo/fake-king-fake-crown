import type { AckResult, ClientToServerEvents, ServerToClientEvents } from '@fkfc/engine';
import { io } from 'socket.io-client';
import type { Socket } from 'socket.io-client';

/**
 * The game server: VITE_SERVER_URL if set. Otherwise, in development, port 3001 on whatever
 * host served this page (so phones on the same network work); in a production build, the
 * same origin, since the server serves the client itself.
 */
const SERVER_URL: string | undefined =
  import.meta.env.VITE_SERVER_URL ??
  (import.meta.env.DEV ? `${location.protocol}//${location.hostname}:3001` : undefined);

/**
 * This browser's device id, kept in localStorage and sent with every connection. The server
 * remembers which seat it holds, so closing the tab (or the browser) doesn't lose the seat.
 */
function deviceId(): string {
  const KEY = 'fkfc.device';
  let id = localStorage.getItem(KEY);
  if (!id || !/^[\w-]{24,64}$/.test(id)) {
    id = crypto.randomUUID();
    localStorage.setItem(KEY, id);
  }
  return id;
}

const options = { autoConnect: false, auth: { device: deviceId() } };
export const socket: Socket<ServerToClientEvents, ClientToServerEvents> = SERVER_URL
  ? io(SERVER_URL, options)
  : io(options);

type EventName = keyof ClientToServerEvents;
type Payload<E extends EventName> =
  Parameters<ClientToServerEvents[E]> extends [infer P, unknown] ? [P] : [];
type Result<E extends EventName> =
  Parameters<ClientToServerEvents[E]> extends [...unknown[], (r: infer R) => void] ? R : never;

/** Emits an event and resolves with the server's ack (or a timeout error). */
export function call<E extends EventName>(event: E, ...payload: Payload<E>): Promise<Result<E>> {
  return new Promise((resolve) => {
    const timeout = { ok: false, error: 'The server did not respond. Check your connection.' };
    (socket.timeout(8000).emit as (...a: unknown[]) => void)(
      event,
      ...payload,
      (err: unknown, res: AckResult) => resolve((err ? timeout : res) as Result<E>),
    );
  });
}
