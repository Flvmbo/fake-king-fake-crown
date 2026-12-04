// What bots say in chat, now and then, when something big happens to them.

import type { GameEvent, PlayerId } from '@fkfc/engine';

const LINES = {
  crowned: [
    'Nothing personal.',
    'Kneel. Or don’t. I’ll remember either way.',
    'The crown fits. Shocking, I know.',
    'I’d say I earned this, but we both know better.',
    'Long live me.',
  ],
  deposed: [
    'I’ll remember this.',
    'Enjoy it while it lasts.',
    'Treason. How original.',
    'Keep it warm for me.',
    'Sleep lightly, Your Majesty.',
  ],
  declined: [
    'Your loss. Literally.',
    'Noted. In ink.',
    'Bold of you, considering.',
    'I’ll remember this.',
    'Fine. I have other friends. Richer ones.',
  ],
} as const;

/** At most one line per bot in this long. */
export const BANTER_GAP_MS = 60_000;

/** A line for a bot to say about these events, if any concern it: [bot, line]. */
export function banterFor(
  events: readonly GameEvent[],
  isBot: (id: PlayerId) => boolean,
  rand: () => number = Math.random,
): [PlayerId, string][] {
  const out: [PlayerId, string][] = [];
  const say = (id: PlayerId, lines: readonly string[]) => {
    if (isBot(id) && !out.some(([who]) => who === id))
      out.push([id, lines[Math.floor(rand() * lines.length)]!]);
  };
  for (const e of events) {
    if (e.type === 'kingChanged') {
      say(e.newKing, LINES.crowned);
      say(e.oldKing, LINES.deposed);
    }
    if (e.type === 'tradeEnded' && e.reason === 'declined') say(e.offer.from, LINES.declined);
  }
  return out;
}
