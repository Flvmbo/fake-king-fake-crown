// Table talk for groups not on a voice call: quick reactions (they float over your seat)
// and a short chat. Spectators can join in; their messages are marked.

import { REACTIONS } from '@fkfc/engine';
import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { actions, useGame } from '../store';

export function Reactions() {
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="reactions" role="group" aria-label="React">
      {REACTIONS.map((r) => (
        <button
          key={r}
          className="reaction"
          onClick={async () => setError(await actions.say({ reaction: r }))}
          aria-label={`React ${r}`}
        >
          {r}
        </button>
      ))}
      {error && <span className="hint">{error}</span>}
    </div>
  );
}

export function Chat() {
  const chat = useGame((s) => s.chat);
  const me = useGame((s) => s.session?.playerId ?? null);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const end = useRef<HTMLLIElement>(null);
  const messages = chat.filter((m) => m.text);
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'nearest' });
  }, [messages.length]);

  async function send(e: FormEvent) {
    e.preventDefault();
    if (!text.trim()) return;
    const err = await actions.say({ text });
    setError(err);
    if (!err) setText('');
  }

  return (
    <section className="chat" aria-label="Table talk">
      <h2>Table talk</h2>
      <Reactions />
      <ol className="chat-list">
        {messages.length === 0 && <li className="hint">Nothing said yet.</li>}
        {messages.map((m) => (
          <li key={m.id} className={m.from === me && me ? 'is-mine' : undefined}>
            <strong>
              {m.from === me && me ? 'You' : m.name}
              {m.from === null && <small> watching</small>}
            </strong>{' '}
            {m.text}
          </li>
        ))}
        <li ref={end} aria-hidden="true" />
      </ol>
      <form className="chat-form" onSubmit={send}>
        <label className="sr-only" htmlFor="chat-input">
          Message
        </label>
        <input
          id="chat-input"
          value={text}
          maxLength={200}
          onChange={(e) => setText(e.target.value)}
          placeholder="Say something to the table"
          autoComplete="off"
        />
        <button className="btn" disabled={!text.trim()}>
          Send
        </button>
      </form>
      {error && <p className="error">{error}</p>}
    </section>
  );
}
