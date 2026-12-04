import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startServer } from '../src/server';
import type { FkfcServer } from '../src/server';

let server: FkfcServer;
let base: string;

beforeAll(async () => {
  const dir = mkdtempSync(join(tmpdir(), 'fkfc-client-'));
  writeFileSync(join(dir, 'index.html'), '<!doctype html><title>fkfc</title>');
  mkdirSync(join(dir, 'assets'));
  writeFileSync(join(dir, 'assets', 'app-123.js'), 'console.log(1)');
  mkdirSync(join(dir, 'cards'));
  writeFileSync(join(dir, 'cards', 'knight.svg'), '<svg/>');
  writeFileSync(join(dir, '..', 'secret.txt'), 'nope');
  server = await startServer({ clientDir: dir });
  base = `http://localhost:${server.port}`;
});

afterAll(() => server.close());

describe('serving the built client', () => {
  it('serves files with their type and caching', async () => {
    const js = await fetch(`${base}/assets/app-123.js`);
    expect(js.status).toBe(200);
    expect(js.headers.get('content-type')).toMatch(/javascript/);
    expect(js.headers.get('cache-control')).toMatch(/immutable/);
    const svg = await fetch(`${base}/cards/knight.svg`);
    expect(svg.headers.get('content-type')).toBe('image/svg+xml');
    expect(svg.headers.get('cache-control')).toBe('no-cache');
  });

  it('serves index.html at the root and for app routes, but not for missing files', async () => {
    expect(await (await fetch(`${base}/`)).text()).toMatch(/fkfc/);
    expect(await (await fetch(`${base}/somewhere`)).text()).toMatch(/fkfc/);
    expect((await fetch(`${base}/cards/missing.svg`)).status).toBe(404);
  });

  it("doesn't serve anything outside the folder", async () => {
    expect((await fetch(`${base}/..%2Fsecret.txt`)).status).toBe(404);
    expect((await fetch(`${base}/%2e%2e/secret.txt`)).status).toBe(404);
  });

  it('still answers the health check', async () => {
    expect(await (await fetch(`${base}/health`)).json()).toMatchObject({ ok: true });
  });
});
