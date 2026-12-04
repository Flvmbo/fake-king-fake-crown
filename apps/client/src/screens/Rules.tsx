import { CARDS } from '@fkfc/engine';
import { useMemo, useState } from 'react';
import { cardImage } from '../lib/text';
import { actions, useGame } from '../store';

type DeckFilter = 'all' | 'noble' | 'king';

/** How to play, and every card in both decks. Reachable from home and from the table. */
export function Rules() {
  const [deck, setDeck] = useState<DeckFilter>('all');
  const [query, setQuery] = useState('');
  const cards = useMemo(() => {
    const q = query.trim().toLowerCase();
    return CARDS.filter((c) => deck === 'all' || c.deck === deck).filter(
      (c) => !q || c.name.toLowerCase().includes(q) || c.text.join(' ').toLowerCase().includes(q),
    );
  }, [deck, query]);

  return (
    <main className="rules">
      <header className="rules-head">
        <h1>How to play</h1>
        <button className="btn-quiet" onClick={() => actions.showRules(false)}>
          Back
        </button>
      </header>
      <NeedsYou />

      <nav className="rules-toc" aria-label="On this page">
        <a href="#goal">The goal</a>
        <a href="#round">A round</a>
        <a href="#negotiation">Negotiation</a>
        <a href="#crown">Changing the King</a>
        <a href="#more">Good to know</a>
        <a href="#cards">Every card</a>
      </nav>

      <section id="goal" className="rules-text">
        <h2>The goal</h2>
        <p>Be the King when the fourth round ends.</p>
        <p>
          One player starts as King with 1000 gold; everyone else is a noble with 600. Gold runs
          from 0 to 2000 in steps of 100. Everyone holds 8 cards: the King from the King deck,
          nobles from the noble deck.
        </p>
      </section>

      <section id="round" className="rules-text">
        <h2>A round</h2>
        <p>
          Each round has a playing phase, then a negotiation phase. Turns start with the King and go
          round the table: clockwise in rounds one and three, counter-clockwise in two and four.
        </p>
        <p>
          On your turn, play your cards one at a time, then draw the same number. The King plays 3,
          or 2 when there are only 3 nobles; a noble plays 2.
        </p>
        <p>
          Instead of playing a card, you can place it face down. A real Knight face down protects
          you from one Betrayal. Anything else is a bluff, and only you know which it is. Cards with
          a dotted line give you two options: pick one.
        </p>
      </section>

      <section id="negotiation" className="rules-text">
        <h2>Negotiation</h2>
        <p>
          Two minutes to trade gold, swap cards 1 for 1, and line up support for a Betrayal. Out
          loud, deals aren’t binding. Offers made in the app are carried out the moment they’re
          accepted.
        </p>
        <ul>
          <li>Nobody can receive more than 400 gold in deals in one negotiation phase.</li>
          <li>Only nobles swap cards: the King holds a different deck.</li>
          <li>A card can only be discarded as part of a deal, and you draw a replacement.</li>
          <li>
            The Royal Bomb can only be got rid of now: discard it, or give it to another noble.
          </li>
        </ul>
      </section>

      <section id="crown" className="rules-text">
        <h2>Changing the King</h2>
        <p>
          The moment a noble has more gold than the King, they become King. A tie isn’t enough. The
          new and old King swap seats and swap hands as they are.
        </p>
        <ul>
          <li>
            If several nobles overtake the King at once, the richest is crowned. Nobles tied for the
            most roll: the lowest loses 100.
          </li>
          <li>The new King’s debts are cleared, and a Royal Bomb in their hand is discarded.</li>
          <li>If it happens during someone’s turn, play moves on to the next player.</li>
        </ul>
      </section>

      <section id="more" className="rules-text">
        <h2>Good to know</h2>
        <ul>
          <li>
            You always hold at least 8 cards. Anything you lose outside a normal play is replaced
            straight away.
          </li>
          <li>
            Some cards ask players to say something: thank the King, laugh, pledge loyalty. Say it
            out loud, then confirm in the app.
          </li>
          <li>
            Questions have a time limit, set by the host. If you don’t answer in time, the answer
            least helpful to you is picked for you.
          </li>
        </ul>
      </section>

      <section id="cards" className="rules-cards">
        <h2>Every card</h2>
        <div className="rules-filter">
          <label className="field">
            <span>Search</span>
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Name or effect, e.g. Knight"
            />
          </label>
          <div className="chips" role="group" aria-label="Deck">
            {(['all', 'noble', 'king'] as const).map((d) => (
              <button
                key={d}
                className={`chip${deck === d ? ' is-on' : ''}`}
                aria-pressed={deck === d}
                onClick={() => setDeck(d)}
              >
                {d === 'all' ? 'Both decks' : d === 'noble' ? 'Noble deck' : 'King deck'}
              </button>
            ))}
          </div>
        </div>
        <p className="hint" aria-live="polite">
          {cards.length === 0
            ? 'No card matches that. Try part of a name.'
            : `${cards.length} ${cards.length === 1 ? 'card' : 'cards'}`}
        </p>
        <ul className="card-list">
          {cards.map((c) => (
            <li key={c.id}>
              <img src={cardImage(c.id)} alt="" loading="lazy" />
              <div>
                <h3>
                  {c.name} <span>×{c.qty}</span>
                </h3>
                <p className="card-deck">{c.deck === 'king' ? 'King deck' : 'Noble deck'}</p>
                {c.text.map((t, i) => (
                  <p key={i}>
                    {i > 0 && <strong className="card-or">Or: </strong>}
                    {t}
                  </p>
                ))}
              </div>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}

/** While reading the rules mid-game, say when the table is waiting on you. */
function NeedsYou() {
  const game = useGame((s) => s.game);
  if (!game || game.phase === 'ended') return null;
  const me = game.me;
  let why: string | null = null;
  if (game.pending?.prompt.myChoices) why = 'You’re being asked something.';
  else if (game.phase === 'playing' && game.activePlayer === me && !game.pending)
    why = 'It’s your turn.';
  else if (game.negotiation?.offers.some((o) => o.to === me)) why = 'You have an offer waiting.';
  if (!why) return null;
  return (
    <div className="needs-you" role="status">
      <p>{why}</p>
      <button className="btn" onClick={() => actions.showRules(false)}>
        Back to the table
      </button>
    </div>
  );
}
