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
