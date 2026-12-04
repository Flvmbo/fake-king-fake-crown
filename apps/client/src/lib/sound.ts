// Small synthesised cues, so a player whose phone is face down on the table knows when the
// game wants them. No audio files: each cue is a few oscillator notes. On by default, but
// silent until a first tap unlocks audio (browsers require it). The choice is kept per device.

export type Cue = 'turn' | 'ask' | 'offer' | 'dice' | 'clack' | 'land' | 'crown' | 'bell' | 'end';

const KEY = 'fkfc.sound';
let ctx: AudioContext | null = null;

export function soundOn(): boolean {
  return localStorage.getItem(KEY) !== 'off';
}

export function setSoundOn(on: boolean): void {
  localStorage.setItem(KEY, on ? 'on' : 'off');
  if (on) unlock();
}

function unlock(): void {
  if (!ctx) {
    const AC =
      window.AudioContext ??
      (window as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
  }
  if (ctx.state === 'suspended') void ctx.resume();
}

// Browsers only start audio from a user gesture: unlock on the first tap or key press.
for (const ev of ['pointerdown', 'keydown'] as const) {
  window.addEventListener(ev, () => soundOn() && unlock(), { once: true, capture: true });
}

/** [frequency Hz, start s, length s] */
type Note = [number, number, number];

const CUES: Record<Cue, { notes: Note[]; type: OscillatorType; gain: number }> = {
  // Two rising notes: your move.
  turn: {
    notes: [
      [660, 0, 0.12],
      [990, 0.12, 0.22],
    ],
    type: 'triangle',
    gain: 0.25,
  },
  // A question: up, then up again.
  ask: {
    notes: [
      [523, 0, 0.1],
      [784, 0.1, 0.1],
      [1047, 0.2, 0.18],
    ],
    type: 'triangle',
    gain: 0.22,
  },
  // A coin: short and bright.
  offer: {
    notes: [
      [1319, 0, 0.06],
      [1760, 0.06, 0.2],
    ],
    type: 'square',
    gain: 0.08,
  },
  // A rattle of short clicks.
  dice: {
    notes: [
      [180, 0, 0.03],
      [220, 0.06, 0.03],
      [160, 0.13, 0.03],
      [240, 0.19, 0.04],
    ],
    type: 'square',
    gain: 0.12,
  },
  // A die hitting the tray's wall.
  clack: { notes: [[260, 0, 0.025]], type: 'square', gain: 0.1 },
  // A die coming to rest.
  land: {
    notes: [
      [140, 0, 0.05],
      [110, 0.05, 0.09],
    ],
    type: 'triangle',
    gain: 0.3,
  },
  // A fanfare for a new King.
  crown: {
    notes: [
      [523, 0, 0.12],
      [659, 0.12, 0.12],
      [784, 0.24, 0.12],
      [1047, 0.36, 0.4],
    ],
    type: 'sawtooth',
    gain: 0.09,
  },
  // Negotiation opens: a low bell.
  bell: {
    notes: [
      [392, 0, 0.6],
      [784, 0, 0.4],
    ],
    type: 'sine',
    gain: 0.25,
  },
  end: {
    notes: [
      [784, 0, 0.18],
      [659, 0.18, 0.18],
      [523, 0.36, 0.18],
      [1047, 0.54, 0.6],
    ],
    type: 'triangle',
    gain: 0.22,
  },
};

export function play(cue: Cue): void {
  if (!soundOn() || !ctx || ctx.state !== 'running') return;
  const { notes, type, gain } = CUES[cue];
  const t0 = ctx.currentTime + 0.01;
  for (const [freq, start, len] of notes) {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    g.gain.setValueAtTime(0, t0 + start);
    g.gain.linearRampToValueAtTime(gain, t0 + start + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + start + len);
    osc.connect(g).connect(ctx.destination);
    osc.start(t0 + start);
    osc.stop(t0 + start + len + 0.02);
  }
}

/** A short buzz on phones that support it, for the cues that mean "you". */
export function buzz(): void {
  if (soundOn()) navigator.vibrate?.(60);
}
