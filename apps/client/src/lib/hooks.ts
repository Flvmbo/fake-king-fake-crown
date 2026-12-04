import { useEffect, useState } from 'react';
import { useGame } from '../store';
import { namesFrom } from './text';
import type { Names } from './text';

/** Seconds left until `endsAt` (epoch ms), ticking; null when there is no deadline. */
export function useSecondsLeft(endsAt: number | null): number | null {
  const [, tick] = useState(0);
  useEffect(() => {
    if (endsAt === null) return;
    const t = setInterval(() => tick((x) => x + 1), 250);
    return () => clearInterval(t);
  }, [endsAt]);
  // Read the clock on every render, so a new deadline is right from its first frame.
  return endsAt === null ? null : Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
}

export function useNames(): Names {
  const game = useGame((s) => s.game);
  return namesFrom(game);
}

export function clock(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
