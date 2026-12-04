import { CARD_BY_ID, cardIdOf, playInputs } from '@fkfc/engine';
import type { GameView, PlayerView, TargetKind } from '@fkfc/engine';
import { useState } from 'react';
import { cardImage } from '../lib/text';
import { actions } from '../store';
import { cardAlt } from './Hand';
import { Sheet } from './Sheet';

function eligible(p: PlayerView, kind: TargetKind, me: string | null): boolean {
  if ((kind === 'other' || kind === 'otherNoble') && p.id === me) return false;
  if ((kind === 'noble' || kind === 'otherNoble') && p.role !== 'noble') return false;
  return true;
}

/** Look at a card from your hand and, on your turn, choose how to play it. */
export function PlaySheet({
  game,
  card,
  onClose,
}: {
  game: GameView;
  card: string;
  onClose: () => void;
}) {
  const cardId = cardIdOf(card);
  const def = CARD_BY_ID.get(cardId);
  const me = game.me;
  const iAmKing = game.players.find((p) => p.id === me)?.role === 'king';
  const canAct =
    game.phase === 'playing' &&
    game.activePlayer === me &&
    !game.pending &&
    game.playsRemaining > 0;

  const [option, setOption] = useState<0 | 1 | undefined>(undefined);
  const [targets, setTargets] = useState<(string | undefined)[]>([]);
  const [amount, setAmount] = useState<number | undefined>(undefined);
  const [slot, setSlot] = useState<number | undefined>(undefined);
  const [bluffTarget, setBluffTarget] = useState<string | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const base = playInputs(cardId);
  const inputs = playInputs(cardId, option);
  const chosen = inputs.targets.map((_, i) => targets[i]);
  const complete =
    (!base.hasOptions || option !== undefined) &&
    chosen.every((t) => t !== undefined) &&
    (!inputs.amounts || amount !== undefined) &&
    (!inputs.slot || slot !== undefined);
  const faceDownNeedsNoble = iAmKing; // the King places face-down cards in front of a noble
  const canBluff = cardId !== 'royal-bomb';

  async function submit(faceDown: boolean) {
    setBusy(true);
    const err = await actions.act(
      faceDown
        ? { type: 'playCard', card, faceDown: true, ...(bluffTarget && { targets: [bluffTarget] }) }
        : {
            type: 'playCard',
            card,
            ...(option !== undefined && { option }),
            ...(chosen.length > 0 && { targets: chosen as string[] }),
            ...(amount !== undefined && { amount }),
            ...(slot !== undefined && { slot }),
          },
    );
    setBusy(false);
    if (err) setError(err);
    else onClose();
  }

  function pickTarget(i: number, id: string) {
    const next = [...targets];
    next[i] = id;
    setTargets(next);
    setSlot(undefined);
    setError(null);
  }

  const targetPlayer = game.players.find((p) => p.id === chosen[0]);

  return (
    <Sheet title={def?.name ?? 'Card'} onClose={onClose}>
      <div className="play">
        <img className="play-card" src={cardImage(card)} alt={cardAlt(card)} />
        <div className="play-steps">
          {!canAct && <p className="hint">{waitingReason(game)}</p>}

          {canAct && !base.faceDownOnly && (
            <>
              {base.hasOptions && def && (
                <fieldset className="step">
                  <legend>Choose one</legend>
                  <div className="options">
                    {def.text.map((text, i) => (
                      <button
                        key={i}
                        className={`option${option === i ? ' is-on' : ''}`}
                        aria-pressed={option === i}
                        onClick={() => {
                          setOption(i as 0 | 1);
                          setTargets([]);
                          setSlot(undefined);
                          setError(null);
                        }}
                      >
                        {text}
                      </button>
                    ))}
                  </div>
                </fieldset>
              )}

              {inputs.targets.map((t, i) => (
                <fieldset className="step" key={`${option}-${i}`}>
                  <legend>{t.label}</legend>
                  <div className="chips">
                    {game.players
                      .filter((p) => eligible(p, t.kind, me))
                      .filter(
                        (p) =>
                          inputs.allowSameTarget || !chosen.some((c, j) => j !== i && c === p.id),
                      )
                      .map((p) => (
                        <button
                          key={p.id}
                          className={`chip${chosen[i] === p.id ? ' is-on' : ''}`}
                          aria-pressed={chosen[i] === p.id}
                          onClick={() => pickTarget(i, p.id)}
                        >
                          {p.id === me ? 'You' : p.name}
                          {p.role === 'king' && <small> King</small>}
                        </button>
                      ))}
                  </div>
                </fieldset>
              ))}

              {inputs.amounts && (
                <fieldset className="step">
                  <legend>How much?</legend>
                  <div className="chips">
                    {inputs.amounts.map((a) => (
                      <button
                        key={a}
                        className={`chip${amount === a ? ' is-on' : ''}`}
                        aria-pressed={amount === a}
                        onClick={() => setAmount(a)}
                      >
                        {a}
                      </button>
                    ))}
                  </div>
                </fieldset>
              )}

              {inputs.slot && targetPlayer && (
                <fieldset className="step">
                  <legend>Which face-down card?</legend>
                  {targetPlayer.faceDown.length === 0 ? (
                    <p className="hint">{targetPlayer.name} has no face-down cards.</p>
                  ) : (
                    <div className="chips">
                      {targetPlayer.faceDown.map((_, i) => (
                        <button
                          key={i}
                          className={`chip${slot === i ? ' is-on' : ''}`}
                          aria-pressed={slot === i}
                          onClick={() => setSlot(i)}
                        >
                          Card {i + 1}
                        </button>
                      ))}
                    </div>
                  )}
                </fieldset>
              )}

              <button className="btn" disabled={!complete || busy} onClick={() => submit(false)}>
                Play {def?.name}
              </button>
            </>
          )}

          {canAct && canBluff && (
            <fieldset className="step facedown-step">
              <legend>{base.faceDownOnly ? 'Place it face down' : 'Or place it face down'}</legend>
              <p className="hint">
                {cardId === 'knight'
                  ? 'Your Knight protects you from one Betrayal.'
                  : cardId === 'k-knight'
                    ? 'It protects that noble from one Betrayal. They can’t look at it.'
                    : cardId === 'king-maker'
                      ? 'King Maker can only be used when someone plays Betray the King. Placing it face down passes it off as a Knight.'
                      : 'Pass it off as a Knight. It counts as a play, and only you know what it really is.'}
              </p>
              {faceDownNeedsNoble && (
                <div className="chips">
                  {game.players
                    .filter((p) => p.role === 'noble')
                    .map((p) => (
                      <button
                        key={p.id}
                        className={`chip${bluffTarget === p.id ? ' is-on' : ''}`}
                        aria-pressed={bluffTarget === p.id}
                        onClick={() => setBluffTarget(p.id)}
                      >
                        In front of {p.name}
                      </button>
                    ))}
                </div>
              )}
              <button
                className={base.faceDownOnly ? 'btn' : 'btn-outline'}
                disabled={busy || (faceDownNeedsNoble && !bluffTarget)}
                onClick={() => submit(true)}
              >
                Place face down
              </button>
            </fieldset>
          )}

          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
        </div>
      </div>
    </Sheet>
  );
}

function waitingReason(game: GameView): string {
  if (game.phase === 'negotiation')
    return 'Cards are played in the playing phase. Right now it’s time to negotiate.';
  if (game.phase === 'ended') return 'The game is over.';
  if (game.pending) return 'Wait for the card on the table to finish.';
  return 'You can play this on your turn.';
}
