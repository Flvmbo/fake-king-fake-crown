// The negotiation phase: the clock, offers to and from you, making an offer, and the Royal Bomb.

import { cardIdOf } from '@fkfc/engine';
import type { GameView, TradeOffer } from '@fkfc/engine';
import { useState } from 'react';
import { clock, useNames, useSecondsLeft } from '../lib/hooks';
import { cardImage, cardName, dealText } from '../lib/text';
import { actions, useGame } from '../store';
import { cardAlt } from './Hand';
import { Sheet } from './Sheet';

const CAP = 400;

function capLeft(game: GameView, id: string): number {
  return CAP - (game.negotiation?.received[id] ?? 0);
}

export function Negotiation({ game }: { game: GameView }) {
  const n = useNames();
  const timers = useGame((s) => s.timers);
  const host = useGame((s) => s.room?.hostId === s.session?.playerId);
  const left = useSecondsLeft(timers.negotiationEndsAt);
  const [making, setMaking] = useState(false);
  const [answering, setAnswering] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmBomb, setConfirmBomb] = useState(false);
  if (game.phase !== 'negotiation') return null;

  const me = game.me;
  const offers = game.negotiation?.offers ?? [];
  const toMe = offers.filter((o) => o.to === me);
  const fromMe = offers.filter((o) => o.from === me);
  const bomb = game.myHand.find((c) => cardIdOf(c) === 'royal-bomb');
  const open = toMe.find((o) => o.id === answering);

  async function run(p: Promise<string | null>) {
    setError(await p);
  }

  function accept(o: TradeOffer) {
    if (o.ask.card || o.ask.discard) setAnswering(o.id);
    else run(actions.act({ type: 'answerTrade', offerId: o.id, accept: true }));
  }

  return (
    <section className="negotiation" aria-label="Negotiation phase">
      <header className="negotiation-head">
        <h2>Make your deals</h2>
        {left !== null && <p className="negotiation-clock">{clock(left)}</p>}
      </header>
      <p>
        Talk it out: gold, cards, support for a Betrayal. Promises aren’t binding, but an offer made
        here is carried out the moment it’s accepted.
      </p>
      {me && (
        <p className="hint">You can receive {capLeft(game, me)} more gold in deals this round.</p>
      )}

      {toMe.length > 0 && (
        <div className="deals">
          <h3>Offers to you</h3>
          <ul>
            {toMe.map((o) => (
              <li key={o.id} className="deal is-incoming">
                <DealCards offer={o} />
                <p>{dealText(o, n, me)}</p>
                <div className="deal-actions">
                  <button className="btn" onClick={() => accept(o)}>
                    {o.ask.card || o.ask.discard ? 'Accept…' : 'Accept'}
                  </button>
                  <button
                    className="btn-outline"
                    onClick={() =>
                      run(actions.act({ type: 'answerTrade', offerId: o.id, accept: false }))
                    }
                  >
                    Decline
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {fromMe.length > 0 && (
        <div className="deals">
          <h3>Your offers</h3>
          <ul>
            {fromMe.map((o) => (
              <li key={o.id} className="deal">
                <DealCards offer={o} />
                <p>{dealText(o, n, me)}</p>
                <div className="deal-actions">
                  <button
                    className="btn-outline"
                    onClick={() => run(actions.act({ type: 'cancelTrade', offerId: o.id }))}
                  >
                    Withdraw
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {me && (
        <button className="btn" onClick={() => setMaking(true)}>
          Make an offer
        </button>
      )}

      {bomb &&
        (confirmBomb ? (
          <div className="confirm">
            <p>Discard the Royal Bomb? You draw a card to replace it.</p>
            <div className="deal-actions">
              <button
                className="btn"
                onClick={() => {
                  setConfirmBomb(false);
                  run(actions.act({ type: 'discardBomb', card: bomb }));
                }}
              >
                Discard it
              </button>
              <button className="btn-outline" onClick={() => setConfirmBomb(false)}>
                Keep it
              </button>
            </div>
          </div>
        ) : (
          <button className="btn-outline" onClick={() => setConfirmBomb(true)}>
            Discard the Royal Bomb
          </button>
        ))}

      {host && (
        <button
          className="btn-quiet"
          onClick={async () => setError(await actions.endNegotiation())}
        >
          {game.round >= 4 ? 'End the game now' : `Start round ${game.round + 1} now`}
        </button>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      {making && <OfferSheet game={game} onClose={() => setMaking(false)} />}
      {open && <AnswerSheet game={game} offer={open} onClose={() => setAnswering(null)} />}
    </section>
  );
}

/** The cards named in an offer, small. Only the two players ever see an offer. */
function DealCards({ offer }: { offer: TradeOffer }) {
  const cards = [offer.give.card, offer.give.discard].filter((c): c is string => c !== null);
  if (cards.length === 0) return null;
  return (
    <div className="deal-cards">
      {cards.map((c) => (
        <button
          key={c}
          className="deal-card"
          onClick={() => actions.peek(c)}
          aria-label={`Show ${cardAlt(c)}`}
        >
          <img src={cardImage(c)} alt="" />
        </button>
      ))}
    </div>
  );
}

function GoldStepper(props: {
  label: string;
  value: number;
  max: number;
  onChange: (v: number) => void;
}) {
  const { label, value, max, onChange } = props;
  return (
    <div className="stepper">
      <span>{label}</span>
      <button
        className="btn-icon"
        aria-label={`100 less: ${label.toLowerCase()}`}
        disabled={value <= 0}
        onClick={() => onChange(Math.max(0, value - 100))}
      >
        −
      </button>
      <output>{value}</output>
      <button
        className="btn-icon"
        aria-label={`100 more: ${label.toLowerCase()}`}
        disabled={value + 100 > max}
        onClick={() => onChange(value + 100)}
      >
        +
      </button>
    </div>
  );
}

/** Pick one card from your hand, or none. */
function CardPicker(props: {
  cards: string[];
  value: string | null;
  disabled?: string | null;
  onChange: (c: string | null) => void;
  label: string;
}) {
  const { cards, value, disabled, onChange, label } = props;
  return (
    <ul className="picker" aria-label={label}>
      {cards.map((c) => (
        <li key={c}>
          <button
            className={`picker-card${value === c ? ' is-on' : ''}`}
            aria-pressed={value === c}
            aria-label={cardAlt(c)}
            disabled={c === disabled}
            onClick={() => onChange(value === c ? null : c)}
          >
            <img src={cardImage(c)} alt="" draggable={false} />
            <span>{cardName(c)}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function OfferSheet({ game, onClose }: { game: GameView; onClose: () => void }) {
  const n = useNames();
  const me = game.players.find((p) => p.id === game.me);
  const [to, setTo] = useState<string | null>(null);
  const [giveGold, setGiveGold] = useState(0);
  const [giveCard, setGiveCard] = useState<string | null>(null);
  const [giveDiscard, setGiveDiscard] = useState<string | null>(null);
  const [askGold, setAskGold] = useState(0);
  const [askCardChosen, setAskCard] = useState(false);
  const [askDiscard, setAskDiscard] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!me) return null;

  const them = game.players.find((p) => p.id === to);
  const cardsAllowed = me.role === 'noble' && them?.role !== 'king';
  const giftingBomb = giveCard !== null && cardIdOf(giveCard) === 'royal-bomb';
  // Cards go 1 for 1, except that the Royal Bomb can simply be given away.
  const askCard = giveCard !== null && !giftingBomb ? true : askCardChosen;
  const maxGive = them ? Math.min(me.gold, capLeft(game, them.id)) : 0;
  const maxAsk = them ? Math.min(them.gold, capLeft(game, me.id)) : 0;
  const offer: TradeOffer = {
    id: 0,
    from: me.id,
    to: to ?? '',
    give: { gold: giveGold, card: cardsAllowed ? giveCard : null, discard: giveDiscard },
    ask: { gold: askGold, card: cardsAllowed && askCard, discard: askDiscard },
  };
  const empty =
    giveGold === 0 &&
    !offer.give.card &&
    !giveDiscard &&
    askGold === 0 &&
    !offer.ask.card &&
    !askDiscard;

  async function send() {
    setBusy(true);
    const err = await actions.act({
      type: 'offerTrade',
      to: offer.to,
      give: offer.give,
      ask: { gold: offer.ask.gold, card: offer.ask.card, discard: offer.ask.discard },
    });
    setBusy(false);
    if (err) setError(err);
    else onClose();
  }

  function pickPlayer(id: string) {
    setTo(id);
    setGiveGold(0);
    setAskGold(0);
    setError(null);
  }

  return (
    <Sheet title="Make an offer" onClose={onClose}>
      <div className="offer">
        <fieldset className="step">
          <legend>Who to?</legend>
          <div className="chips">
            {game.players
              .filter((p) => p.id !== me.id)
              .map((p) => (
                <button
                  key={p.id}
                  className={`chip${to === p.id ? ' is-on' : ''}`}
                  aria-pressed={to === p.id}
                  onClick={() => pickPlayer(p.id)}
                >
                  {p.name}
                  {p.role === 'king' && <small> King</small>}
                </button>
              ))}
          </div>
        </fieldset>

        {them && (
          <>
            <fieldset className="step offer-side">
              <legend>You give</legend>
              <GoldStepper label="Gold" value={giveGold} max={maxGive} onChange={setGiveGold} />
              {maxGive < me.gold && (
                <p className="hint">
                  {them.name} can only receive {capLeft(game, them.id)} more gold this round.
                </p>
              )}
              {cardsAllowed ? (
                <>
                  <h4>A card from your hand</h4>
                  <CardPicker
                    label="Card to give"
                    cards={game.myHand}
                    value={giveCard}
                    disabled={giveDiscard}
                    onChange={setGiveCard}
                  />
                </>
              ) : (
                <p className="hint">Only nobles swap cards: the King holds a different deck.</p>
              )}
              <h4>A card you discard</h4>
              <CardPicker
                label="Card to discard"
                cards={game.myHand}
                value={giveDiscard}
                disabled={giveCard}
                onChange={setGiveDiscard}
              />
            </fieldset>

            <fieldset className="step offer-side">
              <legend>You ask for</legend>
              <GoldStepper label="Gold" value={askGold} max={maxAsk} onChange={setAskGold} />
              <div className="chips">
                {cardsAllowed && (
                  <button
                    className={`chip${askCard ? ' is-on' : ''}`}
                    aria-pressed={askCard}
                    disabled={giveCard !== null && !giftingBomb}
                    onClick={() => setAskCard(!askCardChosen)}
                  >
                    A card from their hand
                  </button>
                )}
                <button
                  className={`chip${askDiscard ? ' is-on' : ''}`}
                  aria-pressed={askDiscard}
                  onClick={() => setAskDiscard(!askDiscard)}
                >
                  They discard a card
                </button>
              </div>
              <p className="hint">
                {cardsAllowed && giveCard !== null && !giftingBomb
                  ? 'Cards are swapped 1 for 1. They choose which card to give you.'
                  : 'They choose which cards when they accept.'}
              </p>
            </fieldset>

            {!empty && <p className="offer-summary">{dealText(offer, n, me.id)}</p>}
          </>
        )}

        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button className="btn" disabled={!them || empty || busy} onClick={send}>
          {them ? `Send to ${them.name}` : 'Send offer'}
        </button>
      </div>
    </Sheet>
  );
}

function AnswerSheet({
  game,
  offer,
  onClose,
}: {
  game: GameView;
  offer: TradeOffer;
  onClose: () => void;
}) {
  const n = useNames();
  const [card, setCard] = useState<string | null>(null);
  const [drop, setDrop] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const ready = (!offer.ask.card || card !== null) && (!offer.ask.discard || drop !== null);

  async function accept() {
    setBusy(true);
    const err = await actions.act({
      type: 'answerTrade',
      offerId: offer.id,
      accept: true,
      ...(card && { card }),
      ...(drop && { discard: drop }),
    });
    setBusy(false);
    if (err) setError(err);
    else onClose();
  }

  return (
    <Sheet title={`${n(offer.from)}’s offer`} onClose={onClose}>
      <div className="offer">
        <DealCards offer={offer} />
        <p className="offer-summary">{dealText(offer, n, game.me)}</p>
        {offer.ask.card && (
          <fieldset className="step">
            <legend>Which card do you give {n(offer.from)}?</legend>
            <CardPicker
              label="Card to give"
              cards={game.myHand}
              value={card}
              disabled={drop}
              onChange={setCard}
            />
          </fieldset>
        )}
        {offer.ask.discard && (
          <fieldset className="step">
            <legend>Which card do you discard?</legend>
            <CardPicker
              label="Card to discard"
              cards={game.myHand}
              value={drop}
              disabled={card}
              onChange={setDrop}
            />
          </fieldset>
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button className="btn" disabled={!ready || busy} onClick={accept}>
          Accept the deal
        </button>
      </div>
    </Sheet>
  );
}
