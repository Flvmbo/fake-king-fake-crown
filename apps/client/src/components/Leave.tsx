import { useEffect, useRef, useState } from 'react';
import { actions, useGame } from '../store';
import { Sheet } from './Sheet';

const HOLD_MS = 1500;

/** The top bar's way out of a running game: a sheet that asks, then a button to hold down. */
export function LeaveGame() {
  const [open, setOpen] = useState(false);
  const watching = useGame((s) => s.watching);
  return (
    <>
      <button
        className="topbar-tool"
        onClick={() => (watching ? actions.leave() : setOpen(true))}
        aria-label={watching ? 'Stop watching' : 'Leave the game'}
        title={watching ? 'Stop watching' : 'Leave the game'}
      >
        <Door />
      </button>
      {open && (
        <Sheet title="Leave the game?" onClose={() => setOpen(false)}>
          <p className="leave-text">
            A bot takes your seat and plays out your hand. You can’t come back to this game.
          </p>
          <div className="leave-actions">
            <HoldButton onDone={() => void actions.leave()}>Hold to leave</HoldButton>
            <button className="btn-quiet" onClick={() => setOpen(false)}>
              Stay
            </button>
          </div>
        </Sheet>
      )}
    </>
  );
}

/** Fires once it has been held down for HOLD_MS; letting go early cancels. */
function HoldButton({ onDone, children }: { onDone: () => void; children: string }) {
  const [progress, setProgress] = useState(0);
  const start = useRef<number | null>(null);
  const frame = useRef(0);
  const done = useRef(false);

  const stop = () => {
    cancelAnimationFrame(frame.current);
    start.current = null;
    if (!done.current) setProgress(0);
  };
  const begin = () => {
    if (start.current !== null || done.current) return;
    start.current = performance.now();
    const tick = (now: number) => {
      if (start.current === null) return;
      const p = Math.min(1, (now - start.current) / HOLD_MS);
      setProgress(p);
      if (p < 1) frame.current = requestAnimationFrame(tick);
      else {
        done.current = true;
        start.current = null;
        onDone();
      }
    };
    frame.current = requestAnimationFrame(tick);
  };
  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  const holding = progress > 0 && progress < 1;
  return (
    <button
      className="btn-outline hold"
      style={{ '--hold': progress } as React.CSSProperties}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        begin();
      }}
      onPointerUp={stop}
      onPointerCancel={stop}
      onKeyDown={(e) => {
        if (e.key !== ' ' && e.key !== 'Enter') return;
        e.preventDefault();
        if (!e.repeat) begin();
      }}
      onKeyUp={(e) => {
        if (e.key === ' ' || e.key === 'Enter') stop();
      }}
      onContextMenu={(e) => e.preventDefault()}
      aria-describedby="hold-hint"
    >
      <span className="hold-label">{holding ? 'Keep holding…' : children}</span>
      <span id="hold-hint" className="sr-only">
        Press and hold for {HOLD_MS / 1000} seconds
      </span>
    </button>
  );
}

function Door() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" width="22" height="22">
      <path d="M5 3h10v18H5z" fill="none" stroke="currentColor" strokeWidth="2.4" />
      <path
        d="M14 12h7M18 8.5l3.5 3.5-3.5 3.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
