import { expect, it } from 'vitest';
import { collectionPresentation } from './collection-presentation';
import type { Collection } from './collections';

const author: Collection = {
	slug: 'author', title: 'Author', subtitle: '', presentation: 'author',
	items: ['seminar', 'part-1', 'part-2', 'submitted'],
	access: { passes: [{ id: 'seminar-key', title: 'Seminar', password: 'fixture', items: ['seminar'] }] },
	sections: [
		{ title: 'Seminars', items: ['seminar'] },
		{ title: 'Course', kind: 'course', items: ['part-1', 'part-2'] },
		{ title: 'Added', items: ['submitted'] }
	]
};

it('groups courses and later additions without changing membership or access', () => {
	const result = collectionPresentation(author);
	expect(result.sections?.map(s => s.items)).toEqual([['part-1', 'part-2'], ['seminar', 'submitted']]);
	expect(result.sections?.map(s => s.anchor)).toEqual(['section-2', 'section-1']);
	expect(result.items).toBe(author.items);
	expect(result.access).toBe(author.access);
	expect(author.sections).toHaveLength(3);
});

it('keeps explicit anchors, lesson titles and source order', () => {
	const section = { title: 'Course', kind: 'course' as const, anchor: 'course', items: ['part-2', 'part-1'], itemTitles: { 'part-1': 'Balance' } };
	const result = collectionPresentation({ ...author, sections: [section] });
	expect(result.sections?.[0]).toEqual(section);
});

it('leaves other collections and authors without courses untouched', () => {
	const ordinary = { ...author, presentation: undefined };
	expect(collectionPresentation(ordinary)).toBe(ordinary);
	const withoutCourses = { ...author, sections: [author.sections![0]] };
	expect(collectionPresentation(withoutCourses)).toBe(withoutCourses);
});
