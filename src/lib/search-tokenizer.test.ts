import { expect, it } from 'vitest';
import { hasSearchQuery, searchWords, processSearchTerm } from './search-tokenizer.js';

it('keeps every number while excluding single-letter words and punctuation', () => {
	expect(searchWords('В тренировке 0, 1, 9 и 2026!')).toEqual(['тренировке', '0', '1', '9', '2026']);
	for (const number of ['0', '1', '9', '2026']) {
		expect(processSearchTerm(number)).toBe(number);
		expect(hasSearchQuery(number)).toBe(true);
	}
	expect(processSearchTerm('в')).toBeNull();
	expect(hasSearchQuery('!')).toBe(false);
});

it('removes question and possessive pronouns before stemming without losing the subject', () => {
	const terms = (text: string) => searchWords(text).map(processSearchTerm).filter(Boolean);
	expect(terms('Чем заменить моё упражнение 3?')).toEqual(terms('заменить упражнение 3'));
	expect(terms('мой моя мои моего моей моему моим моими моих мою')).toEqual([]);
	expect(terms('замах батман острие')).toHaveLength(3);
});
