// The court herald: a dry aside after the moments worth remarking on. Every line is picked
// from the event's id, so the whole table reads the same remark (and screen readers get it).

import type { EventView } from '@fkfc/engine';

type Line = string | null;

/** One of `lines`, the same for everyone who sees this event. Nulls mean "say nothing". */
function pick(lines: readonly Line[], id: number): Line {
  return lines[Math.abs(id * 2654435761) % lines.length] ?? null;
}

const CROWNED = [
  'Long live the new King. Probably not for long.',
  'The crown changes heads. The court changes sides.',
  'The old King is now just a noble with opinions.',
  'Loyalty, as ever, follows the gold.',
  'The court bows. Mostly to hide the knives.',
];
const DEALT = [
  'Heavy is the head. Heavier is the target on it.',
  'The court swears its loyalty. Nobody means it.',
  'Enjoy it, Your Majesty. Everyone else is planning not to let you.',
];
const FACE_DOWN = [
  'Something is hidden. Something is always hidden.',
  null,
  'Face down, like the last honest courtier.',
  null,
  'A secret goes down. Nobody trusts it.',
  null,
];
const DEAL = [
  'Both parties believe they won.',
  'Hands are shaken. Fingers should be counted.',
  null,
  'Witnessed by the court. Honoured by nobody.',
  null,
];
const DECLINED = ['The court pretends not to have noticed.', null, 'Rejected. Publicly.', null];
const RICH = [
  'Rich enough to be interesting now.',
  'Fortune smiles. So do the assassins.',
  'The court remembers it always liked them.',
];
const POOR = [
  'That will leave a mark. On the ledger, for now.',
  'Poorer, wiser, and still not King.',
  'The court sends its condolences. And an invoice.',
];
const TAKEN = ['Theft, but make it royal.', null, 'Finders keepers.', null, null];
const ROUND: Record<number, Line> = {
  2: 'The pleasantries are over.',
  3: 'Alliances are starting to expire.',
  4: 'The final round. Last chance for treachery.',
};
const ROLLED_ONE = [
  'A one. The gods have spoken, and they are laughing.',
  'A one. Even the dice have picked a side.',
];
const ROLLED_SIX = ['A six. Suspiciously convenient.', 'A six. The dice favour the shameless.'];

/** The herald's aside for an event, or null when it has nothing to add. */
export function quip(e: EventView, id: number): string | null {
  switch (e.type) {
    case 'gameStarted':
      return pick(DEALT, id);
    case 'kingChanged':
      return pick(CROWNED, id);
    case 'gameEnded':
      return 'Long live the King. Until the next game.';
    case 'roundStarted':
      return ROUND[e.round] ?? null;
    case 'cardPlacedFaceDown':
      return pick(FACE_DOWN, id);
    case 'tradeCompleted':
      return pick(DEAL, id);
    case 'tradeEnded':
      return e.reason === 'declined' ? pick(DECLINED, id) : null;
    case 'cardTaken':
      return e.to !== null ? pick(TAKEN, id) : null;
    case 'goldChanged': {
      const diff = e.to - e.from;
      if (Math.abs(diff) < 300) return null;
      return pick(diff > 0 ? RICH : POOR, id);
    }
    case 'diceRolled':
      return diceRemark(e.value, id);
    default:
      return null;
  }
}

/** What the herald says about a die that lands on 1 or 6. */
export function diceRemark(value: number, id: number): string | null {
  if (value === 1) return pick(ROLLED_ONE, id);
  if (value === 6) return pick(ROLLED_SIX, id);
  return null;
}

/** The line under the room's name tag while the table fills up. */
export function waitingLine(missing: number): string {
  if (missing <= 0) return 'Everyone’s here. Deal the cards.';
  return missing === 1 ? 'Waiting for 1 more traitor' : `Waiting for ${missing} more traitors`;
}

export interface Gossip {
  reign?: { who: string; turns: number };
  windfall?: { who: string; by: number; round: string };
  fall?: { who: string; by: number; round: string };
  crownChanges: number;
}

/** Two or three lines of court gossip about the game just finished. */
export function gossip(g: Gossip): string[] {
  const out: string[] = [];
  out.push(
    g.crownChanges === 0
      ? 'The crown never changed hands. A disappointing court.'
      : g.crownChanges === 1
        ? 'The crown changed heads once. A disappointingly loyal court.'
        : `The crown changed heads ${g.crownChanges} times. Loyalty remains theoretical.`,
  );
  if (g.reign && g.reign.turns > 1)
    out.push(
      `${g.reign.who} sat on the throne for ${g.reign.turns} turns and called it a mandate.`,
    );
  if (g.windfall)
    out.push(
      `${g.windfall.who} pocketed ${g.windfall.by} in round ${g.windfall.round}. Nobody asked where it came from.`,
    );
  if (g.fall && out.length < 3)
    out.push(`${g.fall.who} lost ${g.fall.by} in round ${g.fall.round}. Thoughts and prayers.`);
  return out.slice(0, 3);
}
