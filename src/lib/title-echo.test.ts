import { describe, expect, it } from 'vitest';
import { withoutTitleEcho } from './title-echo.ts';

describe('withoutTitleEcho', () => {
	it('drops the title words a chapter summary repeats', () => {
		expect(withoutTitleEcho(
			'Батман 2 и батман мулинетом — большая зона перекрытия, уйти тяжелее.',
			'Батман 2 и батман мулинетом — широкие'
		)).toBe('Большая зона перекрытия, уйти тяжелее.');
	});

	it('keeps snippets that share fewer than three leading words', () => {
		const snippet = 'Батман в защите отработан на футворке, потому что там больше ошибок.';
		expect(withoutTitleEcho(snippet, 'Батман в нападении')).toBe(snippet);
	});

	it('keeps the snippet when too little would remain', () => {
		const snippet = 'Тайминг батмана на шаге: коротко.';
		expect(withoutTitleEcho(snippet, 'Тайминг батмана на шаге')).toBe(snippet);
	});

	it('ignores case and punctuation while comparing', () => {
		expect(withoutTitleEcho(
			'«Защита отбивом», батман и ответ: один технический приём для обеих ситуаций.',
			'Защита отбивом, батман и ответ'
		)).toBe('Один технический приём для обеих ситуаций.');
	});
});
