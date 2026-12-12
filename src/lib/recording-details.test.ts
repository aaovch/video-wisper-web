import { expect, it } from 'vitest';
import { creditLine, recordingDetails } from './recording-details';
import type { Collection } from './data/collections';
const collection: Collection = { slug: 'club', title: 'Club', subtitle: '', items: ['talk'],
	facets: { authors: ['A', 'B'], places: ['X', 'Y'] },
	itemFacets: { talk: { authors: ['A', 'B'], places: ['X'] } },
	sections: [{ title: 'Course', id: 'course', anchor: 'original-link', items: ['talk'] }] };
it('shows co-teachers and the exact published subcollection anchor', () => {
	expect(recordingDetails('talk', [collection])).toEqual({ authors: ['A', 'B'], places: ['X'],
		subcollections: [{ title: 'Course', collectionTitle: 'Club', href: '/collections/club/#original-link' }] });
});
it('does not attribute aggregate filters or override explicitly unknown fields', () => {
	expect(recordingDetails('talk', [{ ...collection, itemFacets: undefined }]).authors).toEqual([]);
	expect(recordingDetails('talk', [{ ...collection, facets: { places: ['X'] }, itemFacets: { talk: { places: [] } } }]).places).toEqual([]);
});
it('omits private, hidden and unrelated memberships', () => {
	expect(recordingDetails('talk', [{ ...collection, private: true }, { ...collection, catalogHidden: true }, { ...collection, items: [] }]))
		.toEqual({ authors: [], places: [], subcollections: [] });
});
it('keeps the original anchor when author courses are regrouped', () => {
	const author: Collection = { ...collection, presentation: 'author', sections: [
		{ title: 'Seminars', items: ['talk'] }, { title: 'Course', kind: 'course', items: ['lesson'] }] };
	expect(recordingDetails('talk', [author]).subcollections[0].href).toBe('/collections/club/#section-1');
});

it('uses recording-level attribution across collections and omits a place known only to the collection', () => {
	const other = { ...collection, facets: { authors: ['C'], places: ['Y'] }, itemFacets: undefined };
	expect(recordingDetails('talk', [other]).places).toEqual([]);
	expect(recordingDetails('talk', [collection, other]).authors).toEqual(['A', 'B']);
});
it('condenses a named section and preserves a joint session', () => {
	expect(creditLine({authors:['A'], places:['X']}, ['A — course'])).toBe('X');
	expect(creditLine({authors:['A','B'], places:['X']}, ['A — course'])).toBe('A, B · X');
});
