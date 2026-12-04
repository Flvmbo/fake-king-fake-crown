import { findPlayer, nobles } from '../state';
import type { Ctx, PlayerId, Resolution } from '../types';

/**
 * What a chosen player must be:
 * - player: anyone; other: anyone but you
 * - noble: any noble; otherNoble: a noble other than you
 */
export type TargetKind = 'player' | 'other' | 'noble' | 'otherNoble';

/** Validates `r.targets` against the kinds the card names, in order. Targets must differ unless `allowSame`. */
export function checkTargets(
  ctx: Ctx,
  r: Resolution,
  kinds: TargetKind[],
  opts: { allowSame?: boolean } = {},
): string | null {
  const targets = r.targets ?? [];
  if (targets.length !== kinds.length) {
    return `Choose ${kinds.length} player${kinds.length === 1 ? '' : 's'}`;
  }
  if (!opts.allowSame && new Set(targets).size !== targets.length)
    return 'Choose different players';
  for (const [i, kind] of kinds.entries()) {
    const p = findPlayer(ctx.state, targets[i] as PlayerId);
    if (!p) return `Unknown player ${targets[i]}`;
    if ((kind === 'other' || kind === 'otherNoble') && p.id === r.by) {
      return 'You cannot choose yourself';
    }
    if ((kind === 'noble' || kind === 'otherNoble') && p.role !== 'noble') {
      return 'Choose a noble';
    }
  }
  return null;
}

export function target(r: Resolution, i = 0): PlayerId {
  const t = r.targets?.[i];
  if (t === undefined) throw new Error(`Missing target ${i}`);
  return t;
}

export function checkOption(r: Resolution): string | null {
  return r.option === 0 || r.option === 1 ? null : 'Choose one of the two options';
}

/** Runs each check in order and returns the first error. */
export function firstError(...checks: (() => string | null)[]): string | null {
  for (const c of checks) {
    const e = c();
    if (e) return e;
  }
  return null;
}

export function nobleIds(ctx: Ctx, except: PlayerId[] = []): PlayerId[] {
  return nobles(ctx.state)
    .map((p) => p.id)
    .filter((id) => !except.includes(id));
}

export function playerIds(ctx: Ctx, except: PlayerId[] = []): PlayerId[] {
  return ctx.state.players.map((p) => p.id).filter((id) => !except.includes(id));
}

/** Same answer options for every addressed player. */
export function same<T>(ids: PlayerId[], value: T): Record<PlayerId, T> {
  return Object.fromEntries(ids.map((id) => [id, value]));
}

export function social(ctx: Ctx, text: string, players: PlayerId[]): void {
  ctx.events.push({ type: 'social', text, players });
}
