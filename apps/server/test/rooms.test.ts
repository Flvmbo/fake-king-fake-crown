import { describe, expect, it } from 'vitest';
import { RoomManager } from '../src/rooms';

const silent = { roomInfo() {}, gameUpdate() {}, closed() {}, chat() {} };

describe('room cleanup', () => {
  it('removes rooms nobody has been connected to for longer than the idle limit', () => {
    const m = new RoomManager(silent, { idleMs: 1000 });
    const { code } = m.create('s1', 'Host');
    m.join('s2', code, 'Two');
    m.sweep(Date.now() + 5000);
    expect(m.rooms.has(code)).toBe(true); // still connected

    m.detach('s1');
    m.detach('s2');
    m.sweep(Date.now() + 500);
    expect(m.rooms.has(code)).toBe(true); // not idle long enough
    m.sweep(Date.now() + 5000);
    expect(m.rooms.has(code)).toBe(false);
  });

  it('keeps a seat for a disconnected player and gives it back on resume', () => {
    const m = new RoomManager(silent);
    const host = m.create('s1', 'Host');
    m.detach('s1');
    expect(m.resume('s9', host.code, host.token).playerId).toBe(host.playerId);
  });
});

describe('host handover', () => {
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

  it('keeps the host role through a quick reconnect (e.g. a page reload)', async () => {
    const m = new RoomManager(silent, { hostGraceMs: 60 });
    const host = m.create('s1', 'Host');
    m.join('s2', host.code, 'Two');
    m.detach('s1');
    m.resume('s3', host.code, host.token);
    await wait(100);
    expect(m.rooms.get(host.code)?.hostId).toBe(host.playerId);
    m.close();
  });

  it('passes the host role on if the host stays away', async () => {
    const m = new RoomManager(silent, { hostGraceMs: 60 });
    const host = m.create('s1', 'Host');
    const two = m.join('s2', host.code, 'Two');
    m.detach('s1');
    expect(m.rooms.get(host.code)?.hostId).toBe(host.playerId);
    await wait(100);
    expect(m.rooms.get(host.code)?.hostId).toBe(two.playerId);
    m.close();
  });
});
