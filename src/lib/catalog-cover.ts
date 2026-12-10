import { collectionPosterCandidates } from './catalog-card.js';
import type { Collection } from './data/collections';
import { getReportSummary } from './data/report-meta';
import { getVideoPosterUrl } from './utils';

const covers = import.meta.glob<string>(['./assets/catalog-covers/*.jpg', '!./assets/catalog-covers/sobraniya-*.jpg'], {
	eager: true, query: '?url', import: 'default'
});

export function catalogCover(slug: string) {
	const asset = slug === 'metodichka' ? 'hema-theory' : slug;
	return covers[`./assets/catalog-covers/${asset}.jpg`];
}

export function collectionPosters(collection: Collection, base: string) {
	return collectionPosterCandidates(collection, catalogCover, slug => {
		const report = getReportSummary(slug);
		return report ? getVideoPosterUrl(report.video, base) : undefined;
	});
}
