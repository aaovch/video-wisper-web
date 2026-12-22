import { describe, expect, it } from 'vitest';
import { filterSubject, recordingSubject, searchSubject, subjectIcon } from './archive-artwork.ts';
import { cardMetadata } from './catalog-card.js';

describe('archive drawings', () => {
	it.each([
		['Длинный меч', 'Longsword', 'longsword'], ['Катана', 'Katana', 'katana'],
		['Сабля', 'Sabre', 'sabre'], ['Рапира', 'Rapier', 'rapier'],
		['Меч и баклер', 'Sword and Buckler', 'buckler']
	])('uses the same drawing for %s and %s', (ru, en, id) => {
		expect(subjectIcon(ru)).toBe(id);
		expect(subjectIcon(en)).toBe(id);
		expect(subjectIcon(filterSubject('authors', ru, ru))).toBeUndefined();
	});

	it('keeps all weapons after author and location credits', () => {
		const collection = { title: 'Лекции', facets: { authors: ['Анна', 'Пётр'], places: ['Алматы'],
			weapons: ['Длинный меч', 'Катана'] } } as Parameters<typeof cardMetadata>[0];
		expect(cardMetadata(collection).weapons).toEqual(['Длинный меч', 'Катана']);
	});

	it('does not guess a weapon from mixed topics or arbitrary text', () => {
		expect(subjectIcon('Длинный меч и рапира')).toBeUndefined();
		expect(subjectIcon('../../katana')).toBeUndefined();
		expect(subjectIcon('Лагерь 2026 — Меч Пети')).toBe('longsword');
		expect(subjectIcon('Лагерь 2026 — Сабля Саши')).toBe('sabre');
		expect(subjectIcon('Длинные фразы на длинном мече. Развитие баланса и переключений')).toBe('longsword');
		expect(subjectIcon(filterSubject('sections', '2', 'Сабля Саши'))).toBe('sabre');
	});

	it('uses only a single explicit recording discipline and excludes private associations', () => {
		const a = { itemFacets: { lesson: { weapons: ['Катана'] } } };
		const b = { itemFacets: { lesson: { weapons: ['Сабля', 'Рапира'] } } };
		expect(recordingSubject('lesson', a)).toBe('Катана');
		expect(recordingSubject('lesson', b)).toBeUndefined();
		expect(recordingSubject('missing', a)).toBeUndefined();
		expect(searchSubject('lesson', [a, b])).toBeUndefined();
		for (const flag of ['private', 'catalogHidden', 'isolated']) {
			expect(recordingSubject('lesson', { ...a, [flag]: true })).toBeUndefined();
			expect(searchSubject('lesson', [a, { ...b, [flag]: true }])).toBe('Катана');
		}
	});
});
