// The dice tray's physics: a die flicked across a walled tray, sliding, spinning, bouncing
// and tumbling until it stops. Deterministic: the same throw (and die id) gives the same
// path on every screen, so everyone watches the same throw. The number it lands on comes
// from the server; only the faces shown along the way are made up here.

import { TRAY_H, TRAY_W } from '@fkfc/engine';
import type { Flick } from '@fkfc/engine';

/** Size of a die, in tray units. */
export const DIE = 46;

export interface Frame {
  x: number;
  y: number;
  /** Rotation, degrees. */
  a: number;
  /** How many times the die has tumbled onto a new face so far. */
  step: number;
  /** It hit a wall in this frame (for a click of sound). */
  hit: boolean;
}

export interface Throw {
  frames: Frame[];
  /** Faces shown before the last tumble; the last tumble lands on the server's number. */
  faces: number[];
  /** Total tumbles. */
  tumbles: number;
}

const DT = 1 / 60;
const FRICTION = 420; // units/s², sliding on felt
const DRAG = 0.9; // per second
const BOUNCE = 0.6; // speed kept off a wall
const TUMBLE = 38; // units travelled per new face, while it's moving fast
const MAX_FRAMES = 60 * 4;

function rng(seed: number): () => number {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function simulate(flick: Flick, seed: number): Throw {
  const rand = rng(seed * 7919 + Math.round(flick.vx) * 31 + Math.round(flick.vy));
  const r = DIE / 2;
  let { x, y, vx, vy } = flick;
  let a = rand() * 90;
  // Spin follows the flick: faster throws spin more, the side depends on the direction.
  let spin = (Math.hypot(vx, vy) * (0.7 + rand() * 0.5) * (vx >= 0 ? 1 : -1)) / 1.5;
  let travelled = 0;
  let step = 0;
  const frames: Frame[] = [{ x, y, a, step, hit: false }];

  for (let i = 0; i < MAX_FRAMES; i++) {
    const speed = Math.hypot(vx, vy);
    if (speed < 10 && Math.abs(spin) < 20) break;
    // Slide.
    const slow = Math.max(0, 1 - (FRICTION * DT) / Math.max(speed, 1e-6)) * (1 - DRAG * DT);
    vx *= slow;
    vy *= slow;
    x += vx * DT;
    y += vy * DT;
    a += spin * DT;
    spin *= 1 - 2.4 * DT;
    // Walls: bounce, losing speed, and pick up some spin from the glancing blow.
    let hit = false;
    if (x < r || x > TRAY_W - r) {
      x = x < r ? r : TRAY_W - r;
      vx = -vx * BOUNCE;
      spin += vy * 0.4 * (x < r ? -1 : 1);
      hit = true;
    }
    if (y < r || y > TRAY_H - r) {
      y = y < r ? r : TRAY_H - r;
      vy = -vy * BOUNCE;
      spin += vx * 0.4 * (y < r ? 1 : -1);
      hit = true;
    }
    if (speed > 70) {
      travelled += speed * DT;
      if (travelled >= TUMBLE) {
        travelled -= TUMBLE;
        step++;
      }
    }
    frames.push({ x, y, a, step, hit });
  }
  // At least one tumble, so the number is always seen landing.
  const tumbles = Math.max(1, step);
  if (step === 0) frames[frames.length - 1]!.step = 1;

  const faces: number[] = [];
  let prev = 0;
  for (let i = 0; i < tumbles; i++) {
    let f = 1 + Math.floor(rand() * 6);
    if (f === prev) f = (f % 6) + 1;
    faces.push(f);
    prev = f;
  }
  return { frames, faces, tumbles };
}

/** The face showing at a frame. Until the server's number is known, the last tumble waits. */
export function faceAt(t: Throw, frame: Frame, value: number | null): number {
  if (frame.step < t.tumbles) {
    const f = t.faces[frame.step]!;
    // The face just before landing must not already be the number.
    if (value !== null && frame.step === t.tumbles - 1 && f === value) return (f % 6) + 1;
    return f;
  }
  return value ?? t.faces[t.tumbles - 1]!;
}

/** A throw for a tap, a key press or a shake: from where the die rests, up and across. */
export function randomFlick(x: number, y: number, power = 1): Flick {
  const angle = -Math.PI / 2 + (Math.random() - 0.5) * 1.6;
  const speed = (700 + Math.random() * 500) * power;
  return { x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed };
}

/** Pip positions on a 3x3 grid (0..8, row by row) for each face. */
export const PIPS: Record<number, number[]> = {
  1: [4],
  2: [2, 6],
  3: [2, 4, 6],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};
