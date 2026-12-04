// End-of-game recap: everyone's gold over the game, who held the crown when, and a few
// highlights. Black and white like the rest of the game, so players are told apart by line
// pattern and labels, never by colour.

import type { GameView, TimelinePoint } from '@fkfc/engine';
import { useState } from 'react';
import type { PointerEvent } from 'react';
import { ROUND_WORDS } from '../lib/text';
import { gossip } from '../lib/voice';
import type { Gossip } from '../lib/voice';

const W = 640;
const H = 260;
const PAD = { l: 44, r: 74, t: 12, b: 26 };
/** Dash patterns, in seat order; the winner is always the solid, heavier line. */
const DASHES = ['6 4', '2 4', '10 4 2 4', '1 3', '14 5', '4 2 1 2', '8 3 3 3', '3 6'];

/** The numbers behind the herald's gossip: longest reign, biggest swings, crown changes. */
function gossipFacts(t: TimelinePoint[], name: (id: string) => string): Gossip {
  const reign = new Map<string, number>();
  for (const p of t) if (p.kind === 'turn') reign.set(p.king, (reign.get(p.king) ?? 0) + 1);
  const longest = [...reign].sort((a, b) => b[1] - a[1])[0];
  let up = { id: '', by: 0, round: 0 };
  let down = { id: '', by: 0, round: 0 };
  for (let i = 1; i < t.length; i++) {
    for (const [id, g] of Object.entries(t[i]!.gold)) {
      const d = g - (t[i - 1]!.gold[id] ?? g);
      if (d > up.by) up = { id, by: d, round: t[i]!.round };
      if (-d > down.by) down = { id, by: -d, round: t[i]!.round };
    }
  }
  const round = (r: number) => ROUND_WORDS[r]?.toLowerCase() ?? String(r);
  return {
    ...(longest && { reign: { who: name(longest[0]), turns: longest[1] } }),
    ...(up.by > 0 && { windfall: { who: name(up.id), by: up.by, round: round(up.round) } }),
    ...(down.by > 0 && { fall: { who: name(down.id), by: down.by, round: round(down.round) } }),
    crownChanges: t.filter((p) => p.kind === 'king').length,
  };
}

export function Recap({ game }: { game: GameView }) {
  const t = game.timeline;
  const [hover, setHover] = useState<number | null>(null);
  if (t.length < 2) return null;
  const name = (id: string) =>
    id === game.me ? 'You' : (game.players.find((p) => p.id === id)?.name ?? '?');
  const players = [...game.players].sort((a, b) => a.seat - b.seat);
  const x = (i: number) => PAD.l + (i / (t.length - 1)) * (W - PAD.l - PAD.r);
  const y = (g: number) => PAD.t + (1 - g / 2000) * (H - PAD.t - PAD.b);
  const label = players.length <= 4;

  // Round boundaries along the x axis.
  const roundStarts = t
    .map((p, i) => ({ round: p.round, i }))
    .filter((p, i, all) => i === 0 || p.round !== all[i - 1]!.round);

  // Crown segments: consecutive points with the same King.
  const reigns: { king: string; from: number; to: number }[] = [];
  t.forEach((p, i) => {
    const last = reigns.at(-1);
    if (last && last.king === p.king) last.to = i;
    else reigns.push({ king: p.king, from: i, to: i });
  });

  function move(e: PointerEvent<SVGSVGElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    const i = Math.round(((px - PAD.l) / (W - PAD.l - PAD.r)) * (t.length - 1));
    setHover(Math.max(0, Math.min(t.length - 1, i)));
  }

  const hp = hover !== null ? t[hover] : null;
  // End labels, nudged apart so they don't overlap.
  const ends = players
    .map((p) => ({ id: p.id, y: y(t.at(-1)!.gold[p.id] ?? 0) }))
    .sort((a, b) => a.y - b.y);
  for (let i = 1; i < ends.length; i++) ends[i]!.y = Math.max(ends[i]!.y, ends[i - 1]!.y + 13);

  return (
    <section className="recap" aria-label="How the game went">
      <ul className="gossip">
        {gossip(gossipFacts(t, name)).map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      <details className="recap-more">
        <summary>See how the gold moved</summary>
        <h3>Gold over the game</h3>
        <div className="recap-chart">
          <svg
            viewBox={`0 0 ${W} ${H}`}
            role="img"
            aria-label={`Line chart of each player's gold over the game, from 0 to 2000. ${players
              .map((p) => `${name(p.id)} finished with ${p.gold}`)
              .join('. ')}.`}
            onPointerMove={move}
            onPointerDown={move}
            onPointerLeave={() => setHover(null)}
          >
            {[0, 500, 1000, 1500, 2000].map((g) => (
              <g key={g}>
                <line x1={PAD.l} x2={W - PAD.r} y1={y(g)} y2={y(g)} className="recap-grid" />
                <text x={PAD.l - 8} y={y(g) + 4} className="recap-axis" textAnchor="end">
                  {g}
                </text>
              </g>
            ))}
            {roundStarts.map((r) => (
              <g key={r.round}>
                <line x1={x(r.i)} x2={x(r.i)} y1={PAD.t} y2={H - PAD.b} className="recap-grid" />
                <text x={x(r.i) + 4} y={H - 8} className="recap-axis">
                  Round {ROUND_WORDS[r.round]?.toLowerCase()}
                </text>
              </g>
            ))}
            {players.map((p, k) => {
              const winner = p.id === game.winner;
              const d = t
                .map(
                  (pt, i) =>
                    `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(pt.gold[p.id] ?? 0).toFixed(1)}`,
                )
                .join('');
              return (
                <path
                  key={p.id}
                  d={d}
                  className={`recap-line${winner ? ' is-winner' : ''}`}
                  strokeDasharray={winner ? undefined : DASHES[k % DASHES.length]}
                />
              );
            })}
            {label &&
              ends.map((e) => (
                <text key={e.id} x={W - PAD.r + 6} y={e.y + 4} className="recap-label">
                  {name(e.id)}
                </text>
              ))}
            {hp && hover !== null && (
              <g>
                <line
                  x1={x(hover)}
                  x2={x(hover)}
                  y1={PAD.t}
                  y2={H - PAD.b}
                  className="recap-cross"
                />
                {players.map((p) => (
                  <circle
                    key={p.id}
                    cx={x(hover)}
                    cy={y(hp.gold[p.id] ?? 0)}
                    r="4.5"
                    className="recap-dot"
                  />
                ))}
              </g>
            )}
          </svg>
          {hp && hover !== null && (
            <div
              className="recap-tip"
              style={{ left: `${Math.min(80, Math.max(20, (x(hover) / W) * 100))}%` }}
              role="status"
            >
              <strong>
                Round {ROUND_WORDS[hp.round]?.toLowerCase()}
                {hp.kind === 'turn' && hp.playerId ? `, ${name(hp.playerId)}’s turn` : ''}
                {hp.kind === 'king' && hp.playerId ? `, ${name(hp.playerId)} crowned` : ''}
              </strong>
              {[...players]
                .sort((a, b) => (hp.gold[b.id] ?? 0) - (hp.gold[a.id] ?? 0))
                .map((p) => (
                  <span key={p.id}>
                    {name(p.id)}
                    {hp.king === p.id ? ' (King)' : ''}: {hp.gold[p.id]}
                  </span>
                ))}
            </div>
          )}
        </div>
        <ul className="recap-legend" aria-label="Legend">
          {players.map((p, k) => (
            <li key={p.id}>
              <svg viewBox="0 0 30 6" aria-hidden="true">
                <line
                  x1="0"
                  x2="30"
                  y1="3"
                  y2="3"
                  className={`recap-line${p.id === game.winner ? ' is-winner' : ''}`}
                  strokeDasharray={p.id === game.winner ? undefined : DASHES[k % DASHES.length]}
                />
              </svg>
              {name(p.id)}
            </li>
          ))}
        </ul>

        <h3>Who held the crown</h3>
        <ol className="reigns" aria-label="Kings in order">
          {reigns.map((r, i) => (
            <li
              key={i}
              style={{ flexGrow: r.to - r.from + 1 }}
              className={i % 2 ? 'is-alt' : undefined}
              title={name(r.king)}
            >
              <span>{name(r.king)}</span>
            </li>
          ))}
        </ol>

        <details className="recap-table">
          <summary>Show the gold as a table</summary>
          <table>
            <thead>
              <tr>
                <th scope="col">Moment</th>
                {players.map((p) => (
                  <th key={p.id} scope="col">
                    {name(p.id)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {t.map((pt, i) => (
                <tr key={i}>
                  <th scope="row">
                    R{pt.round}{' '}
                    {pt.kind === 'turn'
                      ? `${name(pt.playerId ?? '')}’s turn`
                      : pt.kind === 'king'
                        ? `${name(pt.playerId ?? '')} crowned`
                        : pt.kind}
                  </th>
                  {players.map((p) => (
                    <td key={p.id}>
                      {pt.gold[p.id]}
                      {pt.king === p.id ? ' ♛' : ''}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      </details>
    </section>
  );
}
