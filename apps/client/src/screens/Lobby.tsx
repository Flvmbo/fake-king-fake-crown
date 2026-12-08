import { MAX_PLAYERS, MIN_PLAYERS } from '@fkfc/engine';
import type { RoomSettings } from '@fkfc/engine';
import { useState } from 'react';
import { actions, useGame } from '../store';
import { waitingLine } from '../lib/voice';

export function Lobby() {
  const room = useGame((s) => s.room);
  const me = useGame((s) => s.session?.playerId);
  const watching = useGame((s) => s.watching);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  if (!room)
    return (
      <main className="lobby">
        <p className="hint">Opening the room…</p>
      </main>
    );

  const host = room.hostId === me;
  const missing = Math.max(0, MIN_PLAYERS - room.seats.length);
  const link = `${location.origin}/?room=${room.code}`;

  async function run(p: Promise<string | null>) {
    setError(await p);
  }

  async function copy() {
    await navigator.clipboard?.writeText(link);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  function setting(key: keyof RoomSettings, value: number | boolean | string) {
    void run(actions.settings({ [key]: value }));
  }

  function move(i: number, by: -1 | 1) {
    const ids = room!.seats.map((s) => s.playerId);
    const [id] = ids.splice(i, 1);
    ids.splice(i + by, 0, id!);
    void run(actions.reorder(ids));
  }

  return (
    <main className="lobby">
      <section className="lobby-code">
        <p>Room code</p>
        <h1 aria-label={`Room code ${room.code.split('').join(' ')}`}>{room.code}</h1>
        <button className="btn-quiet" onClick={copy}>
          {copied ? 'Link copied' : 'Copy invite link'}
        </button>
      </section>

      <section className="lobby-seats">
        <h2>
          At the table{' '}
          <span className="count">
            {room.seats.length} of {MAX_PLAYERS}
          </span>
        </h2>
        {host && room.seats.length > 1 && (
          <p className="hint">
            Put everyone in the order they sit, going clockwise, so turns go round the real table.
          </p>
        )}
        <ol>
          {room.seats.map((s, i) => (
            <li key={s.playerId} className={s.connected || s.bot ? '' : 'away'}>
              {host && (
                <span className="lobby-move">
                  <button
                    className="btn-icon"
                    aria-label={`Move ${s.name} up`}
                    disabled={i === 0}
                    onClick={() => move(i, -1)}
                  >
                    ↑
                  </button>
                  <button
                    className="btn-icon"
                    aria-label={`Move ${s.name} down`}
                    disabled={i === room.seats.length - 1}
                    onClick={() => move(i, 1)}
                  >
                    ↓
                  </button>
                </span>
              )}
              <span className="lobby-name">
                {s.name}
                {s.playerId === me && <em> (you)</em>}
              </span>
              {s.playerId === room.hostId && <span className="tag">Host</span>}
              {s.bot && <span className="tag">Bot</span>}
              {!s.connected && !s.bot && <span className="tag">Away</span>}
              {host && s.playerId !== me && (
                <button className="btn-quiet" onClick={() => run(actions.kick(s.playerId))}>
                  Remove
                </button>
              )}
            </li>
          ))}
        </ol>
        {host && room.seats.length < MAX_PLAYERS && (
          <button className="btn-outline" onClick={() => run(actions.addBot())}>
            Add a bot player
          </button>
        )}
        {room.spectators > 0 && (
          <p className="hint">
            {room.spectators} {room.spectators === 1 ? 'person is' : 'people are'} watching.
          </p>
        )}
      </section>

      <section className="lobby-settings">
        <h2>Timers</h2>
        <Stepper
          label="Negotiation phase"
          value={room.settings.negotiationSeconds}
          step={30}
          min={30}
          max={600}
          disabled={!host}
          onChange={(v) => setting('negotiationSeconds', v)}
        />
        <Stepper
          label="Time to answer a card"
          value={room.settings.promptSeconds}
          step={5}
          min={5}
          max={120}
          disabled={!host}
          onChange={(v) => setting('promptSeconds', v)}
        />
        <Stepper
          label="Time for each play"
          value={room.settings.turnSeconds}
          step={15}
          min={0}
          max={180}
          disabled={!host}
          onChange={(v) => setting('turnSeconds', v)}
        />
        <p className="hint">
          {room.settings.turnSeconds === 0
            ? 'No limit on turns.'
            : 'If time runs out, that play is placed face down for the player.'}
        </p>
        <h2>Dice</h2>
        <label className="toggle">
          <input
            type="checkbox"
            checked={room.settings.rollDice}
            disabled={!host}
            onChange={(e) => setting('rollDice', e.target.checked)}
          />
          <span>Players throw their own dice</span>
        </label>
        <p className="hint">
          {room.settings.rollDice
            ? 'Each roller flicks their die across the table, and everyone watches it land.'
            : 'Dice roll by themselves and the result shows straight away.'}
        </p>
        <h2 id="bot-skill">Bot skill</h2>
        <div role="radiogroup" aria-labelledby="bot-skill">
          {(
            [
              ['easy', 'Easy', 'Simple moves. Good for learning the game.'],
              ['cunning', 'Cunning', 'Thinks every move through, makes deals, holds a grudge.'],
            ] as const
          ).map(([value, label, hint]) => (
            <label key={value} className="toggle">
              <input
                type="radio"
                name="bot-skill"
                value={value}
                checked={room.settings.botSkill === value}
                disabled={!host}
                onChange={() => setting('botSkill', value)}
              />
              <span>
                {label} <span className="hint">{hint}</span>
              </span>
            </label>
          ))}
        </div>
      </section>

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      <div className="lobby-actions">
        {host ? (
          <button className="btn" disabled={missing > 0} onClick={() => run(actions.start())}>
            {missing > 0 ? waitingLine(missing) : 'Deal the cards'}
          </button>
        ) : (
          <p className="hint">
            {watching
              ? 'You’re watching. The game appears here when the host deals.'
              : missing > 0
                ? `${waitingLine(missing)}. The host deals once the table is full.`
                : 'The host deals the cards when they’re ready. Look innocent.'}
          </p>
        )}
        <button className="btn-quiet" onClick={() => actions.leave()}>
          {watching ? 'Stop watching' : 'Leave room'}
        </button>
      </div>
    </main>
  );
}

function Stepper(props: {
  label: string;
  value: number;
  step: number;
  min: number;
  max: number;
  disabled: boolean;
  onChange: (v: number) => void;
}) {
  const { label, value, step, min, max, disabled, onChange } = props;
  const show =
    value === 0
      ? 'Off'
      : value >= 60
        ? `${Math.floor(value / 60)}:${String(value % 60).padStart(2, '0')}`
        : `${value}s`;
  return (
    <div className="stepper">
      <span>{label}</span>
      <button
        className="btn-icon"
        aria-label={`Less time for ${label.toLowerCase()}`}
        disabled={disabled || value <= min}
        onClick={() => onChange(Math.max(min, value - step))}
      >
        −
      </button>
      <output>{show}</output>
      <button
        className="btn-icon"
        aria-label={`More time for ${label.toLowerCase()}`}
        disabled={disabled || value >= max}
        onClick={() => onChange(Math.min(max, value + step))}
      >
        +
      </button>
    </div>
  );
}
