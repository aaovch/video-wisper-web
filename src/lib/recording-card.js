import { authorNames } from './author-names.js';
import { collectionShareCover } from './site-metadata.js';

/** @param {import('./types').ReportSummary} report
 * @param {import('./data/collections').Collection} collection
 * @param {(slug: string) => string | undefined} lookup
 * @param {string[] | undefined} authorNames
 * @param {string | null} videoPoster
 */
export function recordingCard(report, collection, lookup, authorNames, videoPoster) {
	const authors = [...new Set((authorNames ?? [])
		.map(author => author === 'Petr Vasiliev' ? 'Пётр Васильев' : author))];
	const suffix = authors.find(author => report.title.endsWith(' — ' + author));
	const fallback = collectionShareCover(collection, lookup);
	return {
		title: suffix ? report.title.slice(0, -(suffix.length + 3)) : report.title,
		byline: authors.join(', ') || collection.title,
		description: report.subtitle?.trim() || report.overview_theses?.[0] || '',
		poster: lookup(report.slug) || videoPoster || fallback,
		fallback
	};
}

/** @param {string} slug @param {readonly import('./data/collections').Collection[]} collections */
export function publicParents(slug, collections) {
	return collections.filter(c => !c.private && !c.catalogHidden && !c.isolated && c.items.includes(slug));
}

/** @param {string} slug @param {readonly import('./data/collections').Collection[]} parents */
export function attribution(slug, parents) {
	const explicitAuthors = parents.flatMap(c => c.itemFacets?.[slug]?.authors ?? []);
	const hasAuthorCredit = parents.some(c => c.itemFacets?.[slug]?.authors !== undefined);
	const authors = hasAuthorCredit ? explicitAuthors : parents.flatMap(c =>
		c.facets?.authors?.length === 1 ? c.facets.authors : []);
	const places = [...new Set(parents.flatMap(c => c.itemFacets?.[slug]?.places ?? []))];
	return { authors: authorNames(authors), places };
}

/** @param {string} slug @param {readonly import('./data/collections').Collection[]} collections */
export function recordingCredits(slug, collections) {
	return attribution(slug, publicParents(slug, collections));
}

/** @param {ReturnType<typeof recordingCredits>} credits @param {string[]} headings */
export function creditLine(credits, headings = []) {
	const { authors, places } = credits;
	const namedInHeading = authors.length === 1 && headings.some(title =>
		title === authors[0] || title.startsWith(authors[0] + ' — '));
	return [namedInHeading ? '' : authors.join(', '), places.join(', ')].filter(Boolean).join(' · ');
}

