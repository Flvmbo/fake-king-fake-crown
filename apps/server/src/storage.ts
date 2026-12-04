// Durable storage for rooms, so games survive a restart, crash or redeploy.
//
// Two kinds of record, written in one transaction per change:
// - a snapshot of each room (seats, tokens, settings, game state, recent events, timer
//   deadlines), which is what a restarted server loads;
// - an append-only log of every game's setup and actions. The engine is deterministic, so
//   replaying the log rebuilds the game exactly: useful when looking into a reported bug.
//
// SQLite (built into Node) on the server's disk: enough for hundreds of simultaneous rooms
// on one instance. Everything else talks to the `Store` interface, so another database can
// replace it without touching the room logic.

import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { STATE_VERSION } from '@fkfc/engine';
import type { Rolling } from './dice';
import type {
  Action,
  GameEvent,
  GameState,
  PlayerId,
  RoomSettings,
  SetupOptions,
} from '@fkfc/engine';

export interface SeatRecord {
  playerId: PlayerId;
  name: string;
  token: string;
  open: boolean;
  bot?: boolean;
  /** Device id of the browser holding the seat. */
  sid?: string;
}

export interface Deadlines {
  negotiationEndsAt: number | null;
  promptEndsAt: number | null;
  turnEndsAt: number | null;
}

export interface RoomRecord {
  version: number;
  code: string;
  hostId: PlayerId;
  settings: RoomSettings;
  seats: SeatRecord[];
  state: GameState | null;
  history: GameEvent[];
  deadlines: Deadlines;
  /** Games played in this room so far (a rematch starts the next one). */
  gameNo: number;
  chat: unknown[];
  lastConnected: number;
  /** An update held back while players throw its dice. */
  rolling?: Rolling;
  nextDieId?: number;
}

export interface GameLog {
  setup: SetupOptions;
  actions: Action[];
}

export interface Store {
  /** Every saved room this server version can load. Unreadable ones are skipped. */
  load(): RoomRecord[];
  /** Saves a room's snapshot, and the action that led to it, if any. */
  save(room: RoomRecord, action?: Action): void;
  /** Records a new game's setup, so its log can be replayed. */
  gameStarted(code: string, gameNo: number, setup: SetupOptions): void;
  gameLog(code: string, gameNo: number): GameLog | null;
  remove(code: string): void;
  close(): void;
}

/** For tests and throwaway servers: remembers nothing. */
export const noStore: Store = {
  load: () => [],
  save: () => {},
  gameStarted: () => {},
  gameLog: () => null,
  remove: () => {},
  close: () => {},
};

const SCHEMA = 1;

export class SqliteStore implements Store {
  private readonly db: DatabaseSync;

  /** `path` is a file, or ':memory:'. */
  constructor(path: string) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = NORMAL;
      PRAGMA busy_timeout = 5000;
      CREATE TABLE IF NOT EXISTS rooms (
        code TEXT PRIMARY KEY,
        version INTEGER NOT NULL,
        data TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS games (
        code TEXT NOT NULL,
        game_no INTEGER NOT NULL,
        setup TEXT NOT NULL,
        started_at INTEGER NOT NULL,
        PRIMARY KEY (code, game_no)
      );
      CREATE TABLE IF NOT EXISTS actions (
        code TEXT NOT NULL,
        game_no INTEGER NOT NULL,
        seq INTEGER NOT NULL,
        action TEXT NOT NULL,
        at INTEGER NOT NULL,
        PRIMARY KEY (code, game_no, seq)
      );
      PRAGMA user_version = ${SCHEMA};
    `);
  }

  load(): RoomRecord[] {
    const rows = this.db.prepare('SELECT code, version, data FROM rooms').all() as {
      code: string;
      version: number;
      data: string;
    }[];
    const out: RoomRecord[] = [];
    for (const row of rows) {
      if (row.version !== STATE_VERSION) {
        console.warn(`Dropping room ${row.code}: saved by state version ${row.version}`);
        this.remove(row.code);
        continue;
      }
      try {
        out.push(JSON.parse(row.data) as RoomRecord);
      } catch (e) {
        console.error(`Skipping unreadable room ${row.code}`, e);
      }
    }
    return out;
  }

  save(room: RoomRecord, action?: Action): void {
    const now = Date.now();
    this.db.exec('BEGIN');
    try {
      this.db
        .prepare(
          `INSERT INTO rooms (code, version, data, updated_at) VALUES (?, ?, ?, ?)
           ON CONFLICT (code) DO UPDATE SET version = excluded.version, data = excluded.data,
           updated_at = excluded.updated_at`,
        )
        .run(room.code, room.version, JSON.stringify(room), now);
      if (action) {
        this.db
          .prepare(
            `INSERT INTO actions (code, game_no, seq, action, at)
             SELECT ?, ?, COALESCE(MAX(seq), 0) + 1, ?, ? FROM actions
             WHERE code = ? AND game_no = ?`,
          )
          .run(room.code, room.gameNo, JSON.stringify(action), now, room.code, room.gameNo);
      }
      this.db.exec('COMMIT');
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
  }

  gameStarted(code: string, gameNo: number, setup: SetupOptions): void {
    this.db.exec('BEGIN');
    try {
      // A room code can be reused after a room is removed: start its log afresh.
      this.db.prepare('DELETE FROM actions WHERE code = ? AND game_no = ?').run(code, gameNo);
      this.db
        .prepare(
          `INSERT OR REPLACE INTO games (code, game_no, setup, started_at) VALUES (?, ?, ?, ?)`,
        )
        .run(code, gameNo, JSON.stringify(setup), Date.now());
      this.db.exec('COMMIT');
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
  }

  gameLog(code: string, gameNo: number): GameLog | null {
    const game = this.db
      .prepare('SELECT setup FROM games WHERE code = ? AND game_no = ?')
      .get(code, gameNo) as { setup: string } | undefined;
    if (!game) return null;
    const actions = this.db
      .prepare('SELECT action FROM actions WHERE code = ? AND game_no = ? ORDER BY seq')
      .all(code, gameNo) as { action: string }[];
    return {
      setup: JSON.parse(game.setup) as SetupOptions,
      actions: actions.map((a) => JSON.parse(a.action) as Action),
    };
  }

  /** Forgets a room's snapshot. Its game logs are kept for a while (see `prune`). */
  remove(code: string): void {
    this.db.prepare('DELETE FROM rooms WHERE code = ?').run(code);
  }

  /** Deletes game logs older than `maxAgeMs` whose room is gone. */
  prune(maxAgeMs: number, now = Date.now()): void {
    const cutoff = now - maxAgeMs;
    this.db.exec('BEGIN');
    try {
      const old = `SELECT code, game_no FROM games WHERE started_at < ?
                   AND code NOT IN (SELECT code FROM rooms)`;
      this.db.prepare(`DELETE FROM actions WHERE (code, game_no) IN (${old})`).run(cutoff);
      this.db.prepare(`DELETE FROM games WHERE (code, game_no) IN (${old})`).run(cutoff);
      this.db.exec('COMMIT');
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
  }

  close(): void {
    this.db.close();
  }
}
