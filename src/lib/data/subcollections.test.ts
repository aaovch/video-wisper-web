import { expect, it } from 'vitest';
import { collectionSubcollections, filterSubcollections } from './subcollections';
import { collectionPresentation } from './collection-presentation';
import type { Collection } from './collections';

const parent: Collection = {
	slug: 'author', title: 'Author', subtitle: '', items: ['a', 'b', 'c'],
	sections: [
		{ id: 'practice', title: 'Practice', items: ['b', 'a'], kind: 'course' },
		{ title: 'Seminars', items: ['c'], anchor: 'seminars', numbered: false }
	]
};

it('gives every child a parent and identity without changing membership or order', () => {
	const children = collectionSubcollections(parent);
	expect(children.map(c => [c.id, c.parentSlug, c.kind, c.items])).toEqual([
		['practice', 'author', 'course', ['b', 'a']], ['seminars', 'author', 'collection', ['c']]
	]);
	expect(parent.sections?.[1].kind).toBeUndefined();
	expect(collectionSubcollections({ ...parent, sections: [...parent.sections!].reverse() }).map(c => c.id)).toEqual(['seminars', 'practice']);
});

it('keeps the original sequence for filtered numbering and drops empty children', () => {
	const result = filterSubcollections(collectionSubcollections(parent), new Set(['a']));
	expect(result).toHaveLength(1);
	expect(result[0].items).toEqual(['a']);
	expect(result[0].allItems).toEqual(['b', 'a']);
	expect(result[0].id).toBe('practice');
	expect(parent.sections?.[0].items).toEqual(['b', 'a']);
});

it('preserves legacy links through author grouping and handles flat collections', () => {
	const legacy = { ...parent, presentation: 'author' as const, sections: [
		{ title: 'Seminars', items: ['c'] }, { title: 'Course', kind: 'course' as const, items: ['b', 'a'] }
	] };
	expect(collectionSubcollections(collectionPresentation(legacy)).map(c => c.anchor)).toEqual(['section-2', 'section-1']);
	expect(collectionSubcollections({ ...parent, sections: undefined })).toEqual([]);
});
