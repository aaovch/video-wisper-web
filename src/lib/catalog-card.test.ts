import { describe, expect, it } from 'vitest';
import { cardFacets } from './catalog-card.js';

const collection = (title: string, authors: string[]) =>
	({ title, facets: { authors, weapons: ['Длинный меч', 'Сабля'] } }) as unknown as Parameters<typeof cardFacets>[0];

describe('cardFacets', () => {
	it('drops an author who is already named in the title, whatever the ё spelling', () => {
		expect(cardFacets(collection('Пётр Васильев', ['Петр Васильев']))).toEqual(['Длинный меч', 'Сабля']);
	});

	it('shows other authors in their normalised spelling', () => {
		expect(cardFacets(collection('Лагерь NoName', ['Петр Васильев']))).toEqual(['Пётр Васильев', 'Длинный меч', 'Сабля']);
	});
});
