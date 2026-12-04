import { useState } from 'react';
import type { FormEvent } from 'react';
import { Credits } from '../components/Credits';
import { actions, useGame } from '../store';

const NAME_KEY = 'fkfc.name';

export function Home() {
  const connection = useGame((s) => s.connection);
  const [name, setName] = useState(() => localStorage.getItem(NAME_KEY) ?? '');
  const [code, setCode] = useState(() => new URLSearchParams(location.search).get('room') ?? '');
  const [busy, setBusy] = useState(false);
  const offline = connection !== 'online';

  async function go(e: FormEvent, mode: 'create' | 'join') {
    e.preventDefault();
    if (!name.trim()) return;
    localStorage.setItem(NAME_KEY, name.trim());
    setBusy(true);
    if (mode === 'create') await actions.create(name);
    else await actions.join(code, name);
    setBusy(false);
  }

  return (
    <main className="home">
      <header className="home-title">
        <h1>
          Fake king
          <br />
          fake crown
        </h1>
        <p>Everyone wants the crown. Nobody deserves it.</p>
        <p className="home-small">Four to eight players, one phone each.</p>
      </header>

      <div className="home-forms">
        <label className="field">
          <span>Your name</span>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={20}
            autoComplete="nickname"
            placeholder="What the court calls you"
          />
        </label>

        <form onSubmit={(e) => go(e, 'create')}>
          <button className="btn home-start" disabled={busy || offline || !name.trim()}>
            Start a game
          </button>
        </form>

        <form className="home-choice" onSubmit={(e) => go(e, 'join')}>
          <h2>Got a room code?</h2>
          <label className="field">
            <span className="sr-only">Room code</span>
            <input
              className="code-input"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, ''))}
              maxLength={5}
              autoCapitalize="characters"
              placeholder="ABCDE"
            />
          </label>
          <button className="btn" disabled={busy || offline || !name.trim() || code.length !== 5}>
            Join the game
          </button>
          <button
            type="button"
            className="btn-quiet"
            disabled={busy || offline || !name.trim() || code.length !== 5}
            onClick={async () => {
              localStorage.setItem(NAME_KEY, name.trim());
              setBusy(true);
              await actions.watch(code, name.trim());
              setBusy(false);
            }}
          >
            Just watch this game
          </button>
        </form>

        {offline && (
          <p className="hint">
            {connection === 'connecting'
              ? 'Connecting to the game server…'
              : 'Can’t reach the game server. Is it running?'}
          </p>
        )}
      </div>

      <Credits />
    </main>
  );
}
