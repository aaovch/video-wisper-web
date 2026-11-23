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

const featuredRecordings: Record<string, string> = {
	'petr-vasilev': 'tsentralnaya-pozitsiya-dlinnyy-mech',
	'silovaya-konditsionnaya': 'silovaya-konditsiya-hema',
	'golden-falcon-astana': 'hema-prednamerennye-ekspromtnye'
};

export function collectionPosters(collection: Collection, base: string) {
	if (collection.private) return [];
	const slugs = new Set([featuredRecordings[collection.slug], ...collection.items].filter(Boolean));
	const candidates = [catalogCover(collection.slug)];
	for (const slug of slugs) {
		const report = getReportSummary(slug);
		if (report) candidates.push(catalogCover(slug), getVideoPosterUrl(report.video, base) ?? '');
	}
	return [...new Set(candidates.filter(Boolean))];
}
