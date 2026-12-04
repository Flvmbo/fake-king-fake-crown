// Card catalogue for One King One Crown, transcribed from the official print-and-play
// (CC BY-NC-SA 4.0). `id` matches the image file in assets/cards/<id>.svg.
// Rules behaviour lives in the engine (M2); this file is data only.

export type Deck = 'noble' | 'king';

export interface CardDef {
  id: string;
  name: string;
  deck: Deck;
  qty: number;
  /** Card text. Two entries = a dotted-line card: the player picks exactly one option. */
  text: [string] | [string, string];
}

export const CARDS: readonly CardDef[] = [
  // ---- Noble deck (74) ----
  {
    id: 'actors',
    name: 'Actors',
    deck: 'noble',
    qty: 3,
    text: [
      'Everyone must thank the king for their glorious rule however horrible and cruel it might have been.',
      'Everyone must laugh at the player of your choice.',
    ],
  },
  {
    id: 'allies',
    name: 'Allies',
    deck: 'noble',
    qty: 3,
    text: [
      'Pick a noble. They choose if you gain 100 gold or lose 200 to the bank. Other players can convince them to take the second option.',
    ],
  },
  {
    id: 'bad-blood',
    name: 'Bad Blood',
    deck: 'noble',
    qty: 3,
    text: [
      'Pick two nobles. You gain 200 gold from the bank at the beginning of every round until one of them gives the other 200 gold. They can make this payment out of turn.',
    ],
  },
  {
    id: 'beggars-blessing',
    name: "Beggar's Blessing",
    deck: 'noble',
    qty: 3,
    text: ['All nobles with 300 gold or lower gain 200.'],
  },
  {
    id: 'betrayal',
    name: 'Betrayal',
    deck: 'noble',
    qty: 4,
    text: [
      "Take all gold from another noble. Requires vocal support from another noble after it's played or it has no effect. Not playable in the first round.",
    ],
  },
  {
    id: 'betray-the-king',
    name: 'Betray the King',
    deck: 'noble',
    qty: 2,
    text: [
      "The King rolls: 1–3, you switch places and gold. 4–6, they remain king and gain 200 gold from the bank. After it's played, you must gain vocal support from TWO players or it has no effect. Not playable in the first round.",
    ],
  },
  {
    id: 'council-meeting',
    name: 'Council Meeting',
    deck: 'noble',
    qty: 3,
    text: [
      'If all players vote yes, you take 100 gold from the king. If one votes no, you lose 100 to the bank.',
      'Draw two cards, but you must praise the king.',
    ],
  },
  {
    id: 'divine-right',
    name: 'Divine Right',
    deck: 'noble',
    qty: 1,
    text: [
      'If you roll 5+: You gain 1200 gold. Play only if you have 300 gold or less. Can only be played or discarded in the last 2 rounds.',
    ],
  },
  {
    id: 'grudge',
    name: 'Grudge',
    deck: 'noble',
    qty: 2,
    text: [
      'Pick a player. They have to agree to you taking 200 gold from the noble of your choice. If they disagree, you lose 100 gold to the bank.',
    ],
  },
  {
    id: 'helping-hand',
    name: 'Helping Hand',
    deck: 'noble',
    qty: 3,
    text: [
      'Draw 2 extra cards and play an extra card. So, if this is your first card, you get to play 3 more now.',
    ],
  },
  {
    id: 'hindsight',
    name: 'Hindsight',
    deck: 'noble',
    qty: 2,
    text: [
      'Back a specific noble to play the “Betrayal” card before the end of the next round. If correct, gain 300 gold from the bank. If not, lose 100. Keep this in front of you until then.',
    ],
  },
  {
    id: 'icarus',
    name: 'Icarus',
    deck: 'noble',
    qty: 2,
    text: [
      'If you roll a 4-6, all nobles must pay you 100 gold. If you fail, you must pay each noble 100 gold. You can only play this card if you can afford it.',
    ],
  },
  {
    id: 'indebted',
    name: 'Indebted',
    deck: 'noble',
    qty: 2,
    text: [
      'If you roll a 3-6, a noble has to pay you 100 gold at the beginning of every round until another player frees them by paying you 200. This payment can be made at any time. Any debts are gone if you become king.',
    ],
  },
  {
    id: 'isolation',
    name: 'Isolation',
    deck: 'noble',
    qty: 3,
    text: [
      'No one can look at your cards until the end of your next turn.',
      'No one can take gold from you until the end of your next turn. This does not apply to the Betrayal card.',
    ],
  },
  {
    id: 'king-maker',
    name: 'King Maker',
    deck: 'noble',
    qty: 2,
    text: [
      'Play this card out of turn when you or someone plays “Betray the King”. Choose a side: support (+1 to the King’s roll) or oppose (–1 to the King’s roll). If your side fails, pay 300 gold to the bank.',
    ],
  },
  {
    id: 'knight',
    name: 'Knight',
    deck: 'noble',
    qty: 2,
    text: [
      'Place this card FACE DOWN in front of you to protect you from one betrayal. Placing a knight down counts as a card played.',
    ],
  },
  {
    id: 'loyalty',
    name: 'Loyalty',
    deck: 'noble',
    qty: 3,
    text: [
      'Pick a player. They choose whether to pay you 100 gold or force the king pay you.',
      'Force a player to pay the king 100 gold and pledge their loyalty to them.',
    ],
  },
  {
    id: 'meat-for-meat',
    name: 'Meat for Meat',
    deck: 'noble',
    qty: 4,
    text: ['You and another noble roll. If you roll higher, you collect 200 from them.'],
  },
  {
    id: 'peoples-champion',
    name: "People's Champion",
    deck: 'noble',
    qty: 1,
    text: [
      'Nominate a noble as King. If all other nobles agree, they roll against the current King to take the throne. Can only be played or discarded in the last round.',
    ],
  },
  {
    id: 'royal-bomb',
    name: 'Royal Bomb',
    deck: 'noble',
    qty: 1,
    text: [
      'You and everyone else (excluding the king) lose 800 gold. This card cannot be stolen and can only be discarded or given away by you during the “Negotiation Phase”. If you become king, the card is discarded. Use this card to pressure and negotiate.',
    ],
  },
  {
    id: 'scout',
    name: 'Scout',
    deck: 'noble',
    qty: 2,
    text: [
      'Back a noble to become king by the end of the next round. If you’re correct, earn 300 gold from the bank. If you’re wrong, lose 100. Keep this card in front of you until then.',
    ],
  },
  {
    id: 'shadow-deal',
    name: 'Shadow Deal',
    deck: 'noble',
    qty: 5,
    text: [
      'Give another player 100 or 200 gold (you pick) from the bank. You can give it to the king.',
    ],
  },
  {
    id: 'sub-rosa',
    name: 'Sub Rosa',
    deck: 'noble',
    qty: 5,
    text: [
      'Look at any player’s hand or one face down knight card (pick one). If you roll a 4 or higher you can take a card from their hand.',
    ],
  },
  {
    id: 'subsidies',
    name: 'Subsidies',
    deck: 'noble',
    qty: 3,
    text: [
      'All nobles get gold for as much gold as they have: No gold – Receive 300. 100-300 – Receive 200. 400-500 – Receive 100.',
    ],
  },
  {
    id: 'suppress-rebellion',
    name: 'Suppress Rebellion',
    deck: 'noble',
    qty: 2,
    text: [
      'If the king pathetically rolls a 1-3, the bank must give you 200 gold and every other noble 100 gold.',
    ],
  },
  {
    id: 'tithe',
    name: 'Tithe',
    deck: 'noble',
    qty: 2,
    text: ['Pick a player. They must pick a noble to give you 100 gold.'],
  },
  {
    id: 'unprotected',
    name: 'Unprotected',
    deck: 'noble',
    qty: 2,
    text: ['If you roll a 5-6, all face down knights in play are removed except yours.'],
  },
  {
    id: 'wrath',
    name: 'Wrath',
    deck: 'noble',
    qty: 4,
    text: [
      'You lose 100 gold, but a noble of your choice loses 300.',
      'Make a player lose 100 to the bank.',
    ],
  },

  // ---- King deck (25) ----
  {
    id: 'k-anchor',
    name: 'Anchor',
    deck: 'king',
    qty: 2,
    text: ['Player loses 200 gold to the bank or lets the player of your choice lose 100 to you.'],
  },
  {
    id: 'k-bend-the-knee',
    name: 'Bend the Knee',
    deck: 'king',
    qty: 2,
    text: [
      "Force a player to thank you for everything you've done for them. If they refuse, they pay the bank 300 gold. If they cannot afford to, they must thank you.",
    ],
  },
  {
    id: 'k-black-plague',
    name: 'Black Plague',
    deck: 'king',
    qty: 1,
    text: [
      'All nobles pair up and each roll a die. If either noble in a pair rolls a 1, both nobles in that pair lose 200 gold. If there is an odd number of nobles, roll with a lone one, but only they can lose gold.',
    ],
  },
  {
    id: 'k-debt-collector',
    name: 'Debt Collector',
    deck: 'king',
    qty: 2,
    text: ['Pick a player. This player picks someone to lose 200 gold to the bank.'],
  },
  {
    id: 'k-eye-for-an-eye',
    name: 'Eye for an Eye',
    deck: 'king',
    qty: 1,
    text: ['You lose 100 gold to the bank but a player of your choice loses 300.'],
  },
  {
    id: 'k-helping-hand',
    name: 'Helping Hand',
    deck: 'king',
    qty: 1,
    text: [
      "First draw two, then play an extra card. So, if this is your first card, you play 4 more now (or 3, if you're only playing with 3 nobles).",
    ],
  },
  {
    id: 'k-kings-eye',
    name: "King's Eye",
    deck: 'king',
    qty: 2,
    text: [
      'Protect a player of your choice until your next turn. If a noble looks at their cards or takes gold from them, they must pay the bank 100 gold.',
    ],
  },
  {
    id: 'k-knight',
    name: 'Knight',
    deck: 'king',
    qty: 1,
    text: [
      'Place this card face down in front of a player to protect them from one Betrayal card. They can’t look at it.',
    ],
  },
  {
    id: 'k-loyal-dog',
    name: 'Loyal Dog',
    deck: 'king',
    qty: 3,
    text: [
      'Give a player 100 to 300 gold (you pick) from the bank but they must say “Thank you my king, I pledge my loyalty to you my king.”',
    ],
  },
  {
    id: 'k-mad-king',
    name: 'Mad King',
    deck: 'king',
    qty: 1,
    text: [
      'Force everyone to roll dice. Whoever rolls a 1 loses 300 to the bank. You must roll as well. If you roll a 1 you lose 500.',
    ],
  },
  {
    id: 'k-royal-parrot',
    name: 'Royal Parrot',
    deck: 'king',
    qty: 2,
    text: [
      'As the royal parrot, a player of your choice has to pay the bank 100 gold then repeat a sentence you give them in a high-pitched voice. 300 to the bank if they refuse.',
    ],
  },
  {
    id: 'k-scapegoat',
    name: 'Scapegoat',
    deck: 'king',
    qty: 1,
    text: [
      'Each noble must vote on another noble to lose 300 gold to the bank, starting from the noble to your left. A tie is decided by a dice roll.',
    ],
  },
  {
    id: 'k-shifting-tides',
    name: 'Shifting Tides',
    deck: 'king',
    qty: 1,
    text: [
      'Pick two nobles. They can only take gold from each other until your next turn. This does not include Betrayal cards.',
    ],
  },
  {
    id: 'k-snakes',
    name: 'Snakes',
    deck: 'king',
    qty: 1,
    text: [
      'Pick a player and announce it. All nobles must vote by raising their hand. If even one noble raises their hand, the chosen player loses 300 gold to the bank.',
    ],
  },
  {
    id: 'k-sub-rosa',
    name: 'Sub Rosa',
    deck: 'king',
    qty: 2,
    text: ['Look at another player’s hand. If you roll 4 or higher, you can also discard a card.'],
  },
  {
    id: 'k-we-ride-together',
    name: 'We Ride Together',
    deck: 'king',
    qty: 2,
    text: [
      'Pick two players. Whoever rolls lower between them has to lose 200 gold to the bank. Players can agree to lose 100 gold each instead only AFTER they both roll. Roll again if they tie.',
    ],
  },
];

export const CARD_BY_ID: ReadonlyMap<string, CardDef> = new Map(CARDS.map((c) => [c.id, c]));

/** One entry per physical card, e.g. ['actors', 'actors', 'actors', ...]. */
export function deckList(deck: Deck): string[] {
  return CARDS.filter((c) => c.deck === deck).flatMap((c) => Array<string>(c.qty).fill(c.id));
}
