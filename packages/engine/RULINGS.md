# Rule interpretations

Where the card text or the game guide leaves something open, the engine makes the call
below. Each one should be checked against the official FAQ ("Royal Advisor" on
onecrown.store) and changed if it differs.

## Turns and the King

- **When a new King is checked for.** The check runs once a card has fully resolved, not after
  each gold change inside it. That is how two nobles can overtake the King "at the same time".
  It also runs after any-time payments (Bad Blood, Indebted) and the start/end-of-round payouts.
- **Several nobles overtake the King at once.** The richest of them becomes King. Dice only come
  out when nobles are tied for the most: they roll, the lowest loses 100 (tied lowest rolls
  roll again), and the check runs again.
- **Turn cut short by a King change.** If the player taking their turn becomes King, or is
  demoted, the turn ends. Play moves to the next seat, the remaining plays and draws are lost,
  and both swapped players are topped up to 8 cards.
- **Royal Bomb on becoming King.** It is discarded before the hands are swapped, so the old King
  doesn't inherit it. The old King's hand is refilled to 8.

## Choices and prompts

- **Choices made when a card is played.** The card's player picks targets, the option and any
  amount when playing it. Only other players' decisions open a prompt.
- **Timeouts.** When the server times out a prompt, the unanswered players get the default,
  which is usually the answer worst for them, so stalling doesn't pay (Refuse, Disagree, No,
  Pass). Where the outcome doesn't touch them, the default is the milder option (Allies:
  "gain").
- **Social demands** (thank the King, laugh, pledge loyalty, praise) appear as a message to the
  players. Where the card attaches a penalty to refusing (Bend the Knee, Royal Parrot), the
  target confirms Comply or Refuse in the app.

## Cards

- **Helping Hand:** draw 2 and get **+2 plays**, which matches the card's own example. Only
  **one Helping Hand per turn**, so that a nearly empty deck can't hand them back endlessly.
- **Betrayal:** support must come from a noble other than the player and the target. A real
  Knight in front of the target blocks it and is discarded. A bluff doesn't block. Isolation
  and Shifting Tides don't apply; King's Eye still charges its 100.
- **Betray the King:** support must come from two players other than the player and the King.
  "Switch places and gold" means seats, hands, roles and gold totals are all swapped.
- **King Maker:** asked of every noble after Betray the King gets its support, so the question
  itself doesn't reveal who holds one. Only holders are offered Support or Oppose. It can't be
  played on your own turn, except face down as a bluff. The hand is refilled after it is played.
- **People's Champion:** the voters are the nobles other than the player and the nominee. If the
  nominee wins the roll-off, gold is swapped too, or the richer old King would take the crown
  straight back.
- **Council Meeting (vote):** only the other nobles vote, since the King would always vote
  against losing gold.
- **Grudge:** the player who must agree and the noble who loses 200 may be the same person.
- **Anchor:** the King names both players when playing it: the one who chooses, and the one
  who would lose 100 to the King. They may be the same.
- **Debt Collector:** the target may name anyone, including themselves or the King.
- **Black Plague:** nobles pair up in seat order. With an odd number, the King rolls with the
  last noble, and a 1 on either die costs only the noble.
- **Scapegoat:** votes are collected at once rather than one by one. Ties are settled by a
  roll, lowest loses, and tied lowest rolls roll again.
- **Sub Rosa (noble):** taking a card is optional. A card taken from the King's hand is
  discarded, since nobles can't hold King cards. The Royal Bomb can't be taken. When looking
  at a face-down card, a card can still be taken from the hand on a 4+, picked blind.
- **Sub Rosa (King):** discarding is optional and the Royal Bomb can't be discarded. The victim
  refills to 8.
- **Isolation (hand)** stops both Sub Rosas from looking at the hand. **Isolation (gold)** stops
  any card from moving gold from that player to another player, except Betrayal. Losses to the
  bank still apply. Both last until the end of the owner's next turn.
- **King's Eye** lasts until the start of the turn of whoever played it. A noble pays the bank
  100 for looking at the protected player's hand or face-down cards, and again for taking their
  gold.
- **Shifting Tides** lasts until the start of the turn of whoever played it. While it lasts, its
  two nobles can only take gold from each other (Betrayal excepted). Others can still take from
  them.
- **Unprotected** removes every face-down card (real or bluff) except those in front of you.
- **Indebted:** freeing the debtor costs 200, paid to the creditor by a third player (not the
  debtor, not the creditor). Payments start at the next round.
- **Bad Blood:** the two nobles must be other nobles. Only one of those two can settle it.
- **Hindsight** pays out when the backed noble plays Betrayal, whether or not the Betrayal
  succeeds. **Scout** pays out the moment the backed noble becomes King. Bets still open at
  the end of the game are settled then.
- **Royal Bomb** can't be placed face down as a bluff. In the negotiation phase its holder may
  discard it without a deal, or give it to another noble without taking a card back (the one
  exception to 1-for-1 exchanges). Either way the holder's hand is refilled.
- **Divine Right and People's Champion** can only be discarded in a deal from round 3 and in
  round 4 respectively. The limit covers discards the holder chooses, not a King's Sub Rosa
  discarding from their hand.

## Negotiation

- **Offers.** A deal is an offer from one player to another: gold, a card and a discard on the
  offering side, and gold, a card and a discard asked for. The offerer names their own cards;
  the other player chooses which card to hand over or discard when accepting, since the offerer
  can't see their hand. Accepting carries the deal out at once. Deals the players make out
  loud, outside the app, are still not binding.
- **Privacy.** Offers are seen only by the two players. A completed deal is announced to
  everyone, with the gold, any discards and how many cards changed hands, but not which cards.
- **400 cap.** The cap counts gold received through deals in the phase, before the 2000 limit
  is applied. Gold received from Bad Blood or Indebted payments doesn't count.
- **Cards** are exchanged only between nobles, since the King holds the other deck. A 1-for-1
  exchange leaves both hands the same size; discarded cards are replaced at once.
- **Discards** need something in return from the other player: gold, a card or their discard.
- **One open offer** per player to each other player; a new one replaces it. Offers that can no
  longer be carried out (a card moved on, gold spent, the cap reached, a new King) are
  withdrawn automatically. Open offers end with the phase.
- **A new King mid-negotiation.** A deal can lift a noble above the King. The change happens
  straight away, with the usual swap of seats and hands.

## Dice

- Every roll uses the server's seeded random numbers. When players throw their own dice (the
  room setting, on by default), the number is already decided and kept secret on the server;
  the throw only reveals it. A throw can't change the result, so throwing early, late or not at
  all gives nobody an advantage.
- Dice that depend on earlier dice (re-rolls of a tie) appear only once the earlier dice have
  landed, so nobody learns of a tie early.
- While dice are being thrown, the game waits: no card can be played and every timer pauses.
  A die not thrown within 15 seconds is thrown for its player.
