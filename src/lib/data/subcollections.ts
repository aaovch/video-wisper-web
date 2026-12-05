import type { Collection, CollectionSection } from './collections';

/** A child collection has its own identity and ordered recordings, within a parent. */
export interface Subcollection extends CollectionSection {
	id: string;
	parentSlug: string;
	anchor: string;
	kind: 'collection' | 'course';
}

/** `sections` remains the storage/API name, shared with the submission workflow.
 * Legacy anchors are retained so existing links and saved filters keep working.
 * New sections should supply an explicit id (and retain it when reordered).
 */
export function collectionSubcollections(collection: Collection): Subcollection[] {
	return (collection.sections ?? []).map((section, index) => {
		const anchor = section.anchor ?? section.id ?? `section-${index + 1}`;
		return { ...section, id: section.id ?? anchor, parentSlug: collection.slug, anchor, kind: section.kind ?? 'collection' };
	});
}

export function filterSubcollections(subcollections: readonly Subcollection[], visible: ReadonlySet<string>) {
	return subcollections.map(subcollection => ({
		...subcollection,
		allItems: subcollection.items,
		items: subcollection.items.filter(slug => visible.has(slug))
	})).filter(subcollection => subcollection.items.length > 0);
}
