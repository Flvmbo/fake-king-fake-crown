// The dice tray: when the game needs a roll, the tray opens on the table and each roller
// throws their own die. Drag it and let go to flick it; tap it, press Enter or shake the
// phone to just throw. Everyone sees every throw: the same flick plays out on every screen
// and lands on the number the server rolled.

import { TRAY_H, TRAY_W, waveEnd } from '@fkfc/engine';
import type { DiceView, DieView, Flick } from '@fkfc/engine';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { DIE, PIPS, faceAt, randomFlick, simulate } from '../lib/dice';
import type { Throw } from '../lib/dice';
import { useNames } from '../lib/hooks';
import { play } from '../lib/sound';
import { actions, useGame } from '../store';
import { diceRemark } from '../lib/voice';

/** What each roll is for, in a line. Keyed by the engine's roll reason. */
const REASONS: Record<string, { title: string; goal: string }> = {
  'Mad King': { title: 'Mad King', goal: 'Everyone rolls. A 1 costs 300 (the King 500).' },
  'Black Plague': { title: 'Black Plague', goal: 'A 1 costs both nobles in the pair 200.' },
  'Black Plague (with the King)': {
    title: 'Black Plague',
    goal: 'The King rolls with the lone noble. A 1 on either die costs the noble 200.',
  },
  'Meat for Meat': { title: 'Meat for Meat', goal: 'Roll higher to collect 200.' },
  'We Ride Together': {
    title: 'We Ride Together',
    goal: 'The lower roll loses 200. Ties roll again.',
  },
  Icarus: { title: 'Icarus', goal: '4 or more: every noble pays 100. Otherwise you pay them.' },
  'Divine Right': { title: 'Divine Right', goal: '5 or more wins 1200 gold.' },
  'Scapegoat tie': { title: 'Scapegoat', goal: 'The votes tied. The lowest roll pays.' },
  'Betray the King': {
    title: 'Betray the King',
    goal: 'The King keeps the crown on 4 or more, after support.',
  },
  "People's Champion": {
    title: 'People’s Champion',
    goal: 'The higher roll takes the throne. Ties roll again.',
  },
  'Suppress Rebellion': {
    title: 'Suppress Rebellion',
    goal: 'On 1–3 the bank pays the nobles.',
  },
  'Sub Rosa': { title: 'Sub Rosa', goal: '4 or more to go further.' },
  Unprotected: { title: 'Unprotected', goal: '5 or more clears the other Knights.' },
  Indebted: { title: 'Indebted', goal: '3 or more and the debt stands.' },
  'simultaneous King': {
    title: 'A tie for the crown',
    goal: 'Nobles tied for the most gold passed the King. The lowest roll loses 100.',
  },
};

/** The roll-off's goal line, naming who is tied. */
function crownTie(names: string[]): string {
  if (names.length === 2)
    return `${names[0]} and ${names[1]} are tied for the most gold, and both passed the King. The lower roll loses 100; the other takes the crown.`;
  const list = `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
  return `${list} are tied for the most gold, and all passed the King. The lowest roll loses 100.`;
}

const FRAME_MS = 1000 / 60;
/** How long the tray stays open after the last die lands, to read the result. */
const HOLD_MS = 1100;

interface Anim {
  t: Throw;
  start: number;
  lastFrame: number;
  landed: boolean;
}

const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const coarse = () => matchMedia('(pointer: coarse)').matches;

/** Where a die waits before it's thrown: spread along the near edge of the tray. */
function restOf(i: number, count: number): { x: number; y: number } {
  return { x: (TRAY_W * (i + 1)) / (count + 1), y: TRAY_H - DIE / 2 - 10 };
}

export function DiceTray() {
  const live = useGame((s) => s.dice);
  const me = useGame((s) => s.game?.me ?? null);
  const n = useNames();
  // The dice on show. Kept after the server is done with them until they've all landed.
  const [shown, setShown] = useState<DiceView | null>(live);
  const [faces, setFaces] = useState<Record<number, number>>({});
  const [landed, setLanded] = useState<Record<number, boolean>>({});
  const [said, setSaid] = useState('');
  const [error, setError] = useState<string | null>(null);
  const trayRef = useRef<HTMLDivElement>(null);
  const dieEls = useRef(new Map<number, HTMLElement>());
  const anims = useRef(new Map<number, Anim>());
  const scale = useRef(1);
  const values = useRef(new Map<number, number>());
  const [, setTick] = useState(0);

  // Take in new dice; when the server is done, keep them until they've landed.
  useEffect(() => {
    if (live) {
      setShown(live);
      return;
    }
    if (!shown) return;
    const wait = setInterval(() => {
      const all = shown.dice.every((d) => anims.current.get(d.id)?.landed ?? !d.flick);
      if (all) {
        clearInterval(wait);
        setTimeout(() => {
          if (useGame.getState().dice) return; // a new roll began meanwhile
          setShown(null);
          anims.current.clear();
          setFaces({});
          setLanded({});
          setError(null);
        }, HOLD_MS);
      }
    }, 100);
    return () => clearInterval(wait);
  }, [live, shown]);

  for (const d of shown?.dice ?? []) if (d.value !== null) values.current.set(d.id, d.value);

  // Only the current wave is on show, so a roll-off after a card's own dice (or a re-roll of
  // a tie) opens a fresh tray with its own title. The server starts a wave only once the
  // dice before it have landed.
  const all = shown?.dice ?? [];
  let waveStart = 0;
  for (let i = 0; i < all.length;) {
    const end = waveEnd(all, i);
    if (end >= all.length) {
      waveStart = i;
      break;
    }
    i = end;
  }
  const wave = all.slice(waveStart);
  const reroll = waveStart > 0 && all[waveStart - 1]!.reason === wave[0]?.reason;

  // The tray's size on screen: everything inside is in tray units, scaled to fit.
  const isOpen = shown !== null;
  useLayoutEffect(() => {
    const el = trayRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => {
      scale.current = e!.contentRect.width / TRAY_W;
      setTick((t) => t + 1);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [isOpen]);

  const place = useCallback((id: number, x: number, y: number, a: number) => {
    const el = dieEls.current.get(id);
    if (!el) return;
    const s = scale.current;
    el.style.transform = `translate(${(x - DIE / 2) * s}px, ${(y - DIE / 2) * s}px) rotate(${a}deg)`;
  }, []);

  const start = useCallback((d: DieView | { id: number }, flick: Flick) => {
    if (anims.current.has(d.id)) return;
    const t = simulate(flick, d.id);
    const now = performance.now();
    // With reduced motion, skip straight to where it stops.
    const begin = reducedMotion() ? now - t.frames.length * FRAME_MS : now;
    anims.current.set(d.id, { t, start: begin, lastFrame: -1, landed: false });
    setTick((x) => x + 1);
  }, []);

  // Others' throws (and our own, after a reload) arrive with the dice.
  useEffect(() => {
    for (const d of shown?.dice ?? []) if (d.flick) start(d, d.flick);
  }, [shown, start]);

  // One animation loop for every die in the air.
  useEffect(() => {
    if (!shown) return;
    let raf = 0;
    const loop = (now: number) => {
      let clacked = false;
      for (const [id, an] of anims.current) {
        const last = an.t.frames.length - 1;
        const i = Math.min(last, Math.max(0, Math.floor((now - an.start) / FRAME_MS)));
        const f = an.t.frames[i]!;
        const value = values.current.get(id) ?? null;
        for (let k = an.lastFrame + 1; k <= i; k++) if (an.t.frames[k]!.hit) clacked = true;
        an.lastFrame = i;
        let a = f.a;
        if (i === last && value === null) a += Math.sin(now / 45) * 6; // waiting on the number
        place(id, f.x, f.y, a);
        const face = faceAt(an.t, f, value);
        setFaces((fs) => (fs[id] === face ? fs : { ...fs, [id]: face }));
        if (i === last && value !== null && !an.landed) {
          an.landed = true;
          play('land');
          setLanded((l) => ({ ...l, [id]: true }));
          const die = shown.dice.find((d) => d.id === id);
          if (die)
            setSaid(
              `${die.playerId === me ? 'You' : n(die.playerId)} rolled ${value}. ${diceRemark(value, id) ?? ''}`,
            );
        }
      }
      if (clacked) play('clack');
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [shown, place, me, n]);

  const unthrown = wave.filter((d) => !d.flick && !anims.current.has(d.id));
  const mine = unthrown.find((d) => d.playerId === me) ?? null;

  const throwMine = useCallback(
    async (flick: Flick) => {
      if (!mine) return;
      start(mine, flick);
      const err = await actions.throwDie(mine.id, flick);
      if (err) {
        anims.current.delete(mine.id);
        setError(err);
        setTick((x) => x + 1);
      }
    },
    [mine, start],
  );

  // Dragging your die: follow the pointer, then let go with its speed.
  const drag = useRef<{ x0: number; y0: number; samples: { x: number; y: number; t: number }[] }>(
    null,
  );
  const toTray = (e: ReactPointerEvent) => {
    const r = trayRef.current!.getBoundingClientRect();
    const s = scale.current;
    const half = DIE / 2;
    return {
      x: Math.min(TRAY_W - half, Math.max(half, (e.clientX - r.left) / s)),
      y: Math.min(TRAY_H - half, Math.max(half, (e.clientY - r.top) / s)),
    };
  };
  function down(e: ReactPointerEvent<HTMLButtonElement>) {
    if (!mine) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = toTray(e);
    drag.current = { x0: p.x, y0: p.y, samples: [{ ...p, t: performance.now() }] };
  }
  function move(e: ReactPointerEvent<HTMLButtonElement>) {
    if (!mine || !drag.current) return;
    const p = toTray(e);
    const now = performance.now();
    const s = drag.current.samples;
    s.push({ ...p, t: now });
    while (s.length > 2 && now - s[0]!.t > 120) s.shift();
    place(mine.id, p.x, p.y, 0);
  }
  function up(e: ReactPointerEvent<HTMLButtonElement>) {
    const d = drag.current;
    drag.current = null;
    if (!mine || !d) return;
    const p = toTray(e);
    const moved = Math.hypot(p.x - d.x0, p.y - d.y0);
    const rest = restOf(unthrown.indexOf(mine), unthrown.length);
    if (moved < 8) {
      void throwMine(randomFlick(rest.x, rest.y)); // a tap
      return;
    }
    const first = d.samples[0]!;
    const dt = Math.max(16, performance.now() - first.t) / 1000;
    const vx = (p.x - first.x) / dt;
    const vy = (p.y - first.y) / dt;
    // Dragged, then stopped before letting go: a gentle roll from there.
    void throwMine(Math.hypot(vx, vy) < 150 ? randomFlick(p.x, p.y, 0.6) : { ...p, vx, vy });
  }

  // Shake to throw, on phones. iPhones ask for permission first, from a tap.
  const [motion, setMotion] = useState<'off' | 'ask' | 'on'>(() =>
    typeof DeviceMotionEvent === 'undefined' || !coarse()
      ? 'off'
      : 'requestPermission' in DeviceMotionEvent
        ? 'ask'
        : 'on',
  );
  useEffect(() => {
    if (motion !== 'on' || !mine) return;
    let hits = 0;
    let lastHit = 0;
    const onMotion = (e: DeviceMotionEvent) => {
      const a = e.acceleration?.x != null ? e.acceleration : e.accelerationIncludingGravity;
      if (!a) return;
      const g = a === e.acceleration ? 0 : 9.81;
      const m = Math.abs(Math.hypot(a.x ?? 0, a.y ?? 0, a.z ?? 0) - g);
      if (m < 14) return;
      const now = performance.now();
      hits = now - lastHit < 450 ? hits + 1 : 1;
      lastHit = now;
      if (hits >= 3) {
        hits = 0;
        const rest = restOf(unthrown.indexOf(mine), unthrown.length);
        void throwMine(randomFlick(rest.x, rest.y, Math.min(1.4, 0.7 + m / 40)));
      }
    };
    window.addEventListener('devicemotion', onMotion);
    return () => window.removeEventListener('devicemotion', onMotion);
  }, [motion, mine, throwMine, unthrown]);

  async function askMotion() {
    const req = (DeviceMotionEvent as unknown as { requestPermission: () => Promise<string> })
      .requestPermission;
    try {
      setMotion((await req()) === 'granted' ? 'on' : 'off');
    } catch {
      setMotion('off');
    }
  }

  // The countdown until dice are thrown for whoever hasn't.
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!live) return;
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, [live]);

  if (!shown) return null;
  const first = wave[0];
  const known = first ? (REASONS[first.reason] ?? { title: first.reason, goal: '' }) : null;
  const why =
    known && first?.reason === 'simultaneous King'
      ? { ...known, goal: crownTie(wave.map((d) => n(d.playerId))) }
      : known;
  const waitingOn = unthrown.filter((d) => d.playerId !== me);
  const secs = live ? Math.max(0, Math.ceil((live.endsAt - now) / 1000)) : 0;
  // The herald's word on the latest die to land on a 1 or a 6.
  const remark =
    wave
      .filter((d) => landed[d.id])
      .map((d) => diceRemark(values.current.get(d.id) ?? 0, d.id))
      .filter(Boolean)
      .at(-1) ?? ' ';

  return (
    <div className="dice-layer">
      <section className="dice-panel" aria-label="Dice">
        <header className="dice-head">
          <h2>{why?.title}</h2>
          {reroll && <p className="dice-again">It’s a tie, so they roll again.</p>}
          {why?.goal && <p>{why.goal}</p>}
        </header>
        <div className="dice-tray" ref={trayRef} style={{ aspectRatio: `${TRAY_W} / ${TRAY_H}` }}>
          {wave.map((d) => {
            const isMine = d.id === mine?.id;
            const flying = anims.current.has(d.id);
            const rest = restOf(Math.max(0, unthrown.indexOf(d)), unthrown.length);
            const s = scale.current;
            const face = faces[d.id] ?? 1;
            const style = {
              width: DIE * s,
              height: DIE * s,
              ...(!flying && {
                transform: `translate(${(rest.x - DIE / 2) * s}px, ${(rest.y - DIE / 2) * s}px)`,
              }),
            };
            const label = `${d.playerId === me ? 'Your' : `${n(d.playerId)}’s`} die`;
            const ref = (el: HTMLElement | null) => {
              if (el) dieEls.current.set(d.id, el);
              else dieEls.current.delete(d.id);
            };
            return isMine ? (
              <button
                key={d.id}
                ref={ref}
                className="tray-die is-mine"
                style={style}
                aria-label="Your die: drag and let go to throw it, or press Enter"
                onPointerDown={down}
                onPointerMove={move}
                onPointerUp={up}
                onPointerCancel={() => (drag.current = null)}
                onClick={(e) => {
                  // Keyboard presses (no pointer) throw; pointer throws happen on release.
                  if (e.detail === 0) void throwMine(randomFlick(rest.x, rest.y));
                }}
              >
                <Pips face={face} />
              </button>
            ) : (
              <div
                key={d.id}
                ref={ref}
                className={`tray-die${landed[d.id] ? ' is-landed' : ''}${flying ? '' : ' is-waiting'}`}
                style={style}
                role="img"
                aria-label={landed[d.id] ? `${label}: ${values.current.get(d.id)}` : label}
              >
                {flying || d.flick ? (
                  <Pips face={face} />
                ) : (
                  <span className="tray-name">{n(d.playerId).slice(0, 1)}</span>
                )}
              </div>
            );
          })}
        </div>
        <ul className="dice-who">
          {wave.map((d) => (
            <li key={d.id} className={landed[d.id] ? 'is-done' : undefined}>
              <strong>{d.playerId === me ? 'You' : n(d.playerId)}</strong>{' '}
              {landed[d.id]
                ? `rolled ${values.current.get(d.id)}`
                : anims.current.has(d.id)
                  ? 'threw…'
                  : 'to throw'}
            </li>
          ))}
        </ul>
        <p className="dice-hint" aria-live="polite">
          {mine
            ? `Drag your die and let go to throw it. Or tap it${motion === 'on' ? ', or shake your phone' : ''}.`
            : waitingOn.length > 0
              ? `Waiting for ${waitingOn.map((d) => n(d.playerId)).join(', ')}…`
              : remark}
          {live && mine && ` If you don’t, it’s thrown for you in ${secs}s.`}
        </p>
        {mine && motion === 'ask' && (
          <button className="btn-outline dice-motion" onClick={askMotion}>
            Shake to roll
          </button>
        )}
        {error && <p className="error">{error}</p>}
        <p className="sr-only" aria-live="assertive">
          {said}
        </p>
      </section>
    </div>
  );
}

function Pips({ face }: { face: number }) {
  return (
    <span className="pips" aria-hidden="true">
      {Array.from({ length: 9 }, (_, i) => (
        <span key={i} className={PIPS[face]?.includes(i) ? 'pip is-on' : 'pip'} />
      ))}
    </span>
  );
}
