import { existsSync, renameSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { startServer } from './server';
import { SqliteStore } from './storage';

// CLIENT_ORIGIN: comma-separated origins allowed to connect. Unset means any (development).
const origins = process.env.CLIENT_ORIGIN?.split(',').map((o) => o.trim());

// CLIENT_DIR: the built client to serve as well (production). Unset: Vite serves it (dev).
const clientDir = process.env.CLIENT_DIR;

// DB_PATH: the SQLite file rooms are saved in (default data/fkfc.db), or ':memory:'.
const dbPath = process.env.DB_PATH ?? resolve('data/fkfc.db');
// Earlier names of the project: pick up a database saved under one of them. Remove this once
// no install has a data/okoc.db or data/usurp.db left.
for (const old of ['okoc.db', 'usurp.db'].map((f) => join(dirname(dbPath), f))) {
  if (dbPath.endsWith('fkfc.db') && !existsSync(dbPath) && existsSync(old)) {
    for (const ext of ['', '-wal', '-shm'])
      if (existsSync(old + ext)) renameSync(old + ext, dbPath + ext);
  }
}
const store = new SqliteStore(dbPath);
store.prune(7 * 24 * 60 * 60_000);

const server = await startServer({
  port: Number(process.env.PORT ?? 3001),
  store,
  ...(origins && { clientOrigin: origins }),
  ...(clientDir && { clientDir }),
});

console.log(`fkfc server on :${server.port}${clientDir ? `, serving ${clientDir}` : ''}`);
console.log(`saving rooms to ${dbPath}`);

// Saves are synchronous, so nothing is lost on shutdown; close cleanly so the WAL is merged.
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, async () => {
    await server.close();
    process.exit(0);
  });
}
