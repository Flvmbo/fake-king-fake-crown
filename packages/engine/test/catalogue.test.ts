import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CARDS, deckList } from '../src';

const cardsDir = resolve(__dirname, '../../../assets/cards');
const counts = JSON.parse(readFileSync(resolve(cardsDir, 'counts.json'), 'utf8')) as {
  noble: Record<string, number>;
  king: Record<string, number>;
};

describe('card catalogue', () => {
  it('has 74 noble and 25 king cards', () => {
    expect(deckList('noble')).toHaveLength(74);
    expect(deckList('king')).toHaveLength(25);
  });

  it('matches the quantities counted from the print-and-play PDF', () => {
    const fromPdf = { ...counts.noble, ...counts.king };
    const fromCatalogue = Object.fromEntries(CARDS.map((c) => [c.id, c.qty]));
    expect(fromCatalogue).toEqual(fromPdf);
  });

  it('has an image for every card', () => {
    for (const c of CARDS) expect(existsSync(resolve(cardsDir, `${c.id}.svg`)), c.id).toBe(true);
  });

  it('marks king cards with the k- prefix', () => {
    for (const c of CARDS) expect(c.id.startsWith('k-')).toBe(c.deck === 'king');
  });
});
