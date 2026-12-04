import type { GameView } from '@fkfc/engine';
import { useState } from 'react';
import { useNames, useSecondsLeft } from '../lib/hooks';
import { CHOICE_WORDS, cardImage, cardName } from '../lib/text';
import { actions, useGame } from '../store';
import { CardChip } from './CardPeek';

/** The card being resolved, and the question it's waiting on. Docked above your hand. */
export function PromptPanel({ game }: { game: GameView }) {
  const n = useNames();
  const timers = useGame((s) => s.timers);
  const seenHands = useGame((s) => s.seenHands);
  const left = useSecondsLeft(timers.promptEndsAt);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const pending = game.pending;
  if (!pending) return null;

  const p = pending.prompt;
  const me = game.me;
  const you = (id: string) => (id === me ? 'you' : n(id));
  const targets = pending.params.targets ?? [];
  const waiting = p.addressed.filter((id) => !p.answered.includes(id));
  const supports = p.answers
    ? Object.values(p.answers).filter((a) => a === 'support').length
    : null;
  const seen = seenHands[targets[0] ?? ''] ?? [];
  const mine = p.myChoices !== null;

  async function answer(value: string) {
    setBusy(true);
    setError(await actions.act({ type: 'answerPrompt', answer: value }));
    setBusy(false);
  }

  function plain(choice: string): string {
    if (game.players.some((pl) => pl.id === choice)) return choice === me ? 'you' : n(choice);
    if (/^\d+$/.test(choice))
      return seen[Number(choice)] ? cardName(seen[Number(choice)]!) : `card ${Number(choice) + 1}`;
    return `“${CHOICE_WORDS[choice] ?? choice}”`;
  }

  function label(choice: string) {
    if (game.players.some((pl) => pl.id === choice)) return choice === me ? 'You' : n(choice);
    if (/^\d+$/.test(choice)) {
      const card = seen[Number(choice)];
      return card ? (
        <>
          <img src={cardImage(card)} alt="" />
          <span>{cardName(card)}</span>
        </>
      ) : (
        `Card ${Number(choice) + 1}`
      );
    }
    return CHOICE_WORDS[choice] ?? choice;
  }

  return (
    <section
      className={`prompt${mine ? ' is-yours' : ''}`}
      aria-live="polite"
      aria-label="Card in play"
    >
      <p className="prompt-context">
        {pending.by === me ? 'You' : n(pending.by)} played <CardChip card={pending.card} />
        {targets.length > 0 && <> on {[...new Set(targets)].map(you).join(' and ')}</>}
      </p>
      <h2 className="prompt-text">{p.text}</h2>

      {mine ? (
        <div
          className={`prompt-choices${p.myChoices!.some((c) => /^\d+$/.test(c)) ? ' cards' : ''}`}
        >
          {p.myChoices!.map((c) => (
            <button key={c} className="btn-choice" disabled={busy} onClick={() => answer(c)}>
              {label(c)}
            </button>
          ))}
        </div>
      ) : (
        <p className="prompt-waiting">
          {p.myAnswer && <>You answered {plain(p.myAnswer)}. </>}
          {waiting.length > 0 ? <>Waiting for {waiting.map(you).join(', ')}.</> : 'Resolving…'}
        </p>
      )}

      {p.kind === 'support' && p.needed !== null && supports !== null && (
        <p className="prompt-meta">
          {supports} of {p.needed} supporter{p.needed === 1 ? '' : 's'}
        </p>
      )}
      {p.secret && <p className="prompt-meta">Secret: only the result is shown.</p>}
      {left !== null && (
        <div className="prompt-timer" role="timer" aria-label={`${left} seconds to answer`}>
          <span>{left}s</span>
        </div>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
