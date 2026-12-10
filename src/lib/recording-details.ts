import type { Collection } from './data/collections';
import { collectionPresentation } from './data/collection-presentation';
import { collectionSubcollections } from './data/subcollections';
import { attribution, publicParents } from './recording-card.js';
export { recordingCredits, creditLine } from './recording-card.js';

export function recordingDetails(slug: string, collections: readonly Collection[], preferred?: string) {
	const parents = publicParents(slug, collections);
	const ordered = [...parents].sort((a, b) => Number(b.slug === preferred) - Number(a.slug === preferred));
	return {
		...attribution(slug, ordered),
		subcollections: ordered.flatMap(c => collectionSubcollections(collectionPresentation(c))
			.filter(s => s.items.includes(slug))
			.map(s => ({ title: s.displayTitle ?? s.title, collectionTitle: c.title,
				href: `/collections/${encodeURIComponent(c.slug)}/#${encodeURIComponent(s.anchor)}` })))
	};
}
