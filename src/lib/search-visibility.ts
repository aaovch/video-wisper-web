import { canAccessReport, collections, isPrivateReport } from '#lib/data/collections.ts';
import { getAllReportSummaries, getReportSummary } from '#lib/data/report-meta.ts';
import { hiddenTopicReportSlugs } from '#lib/catalog-visibility.js';

const hiddenTopics = hiddenTopicReportSlugs(collections);

export type SearchArea = 'main' | 'archive' | 'all';

/** Reports that belong to an area, including password-protected catalog entries. */
export function catalogReportSlugs(area: SearchArea = 'main'): string[] {
	return getAllReportSummaries()
		.map((report) => report.slug)
		.filter((slug) => {
			if (hiddenTopics.has(slug)) return false;
			const memberships = collections.filter((collection) => collection.items.includes(slug));
			const archived = memberships.some((collection) => collection.archived);
			if (area === 'main' && archived) return false;
			if (area === 'archive' && !archived) return false;
			return true;
		});
}

/** Whether a report still requires one of its client-side access targets. */
export function isReportLocked(slug: string, unlockedTargetSlugs: readonly string[]): boolean {
	return !canAccessReport(slug, unlockedTargetSlugs);
}

/** Reports whose content can be shown for the current set of unlocked access targets. */
export function searchableReportSlugs(unlockedCollectionSlugs: readonly string[], area: SearchArea = 'main'): string[] {
	return catalogReportSlugs(area)
		.filter((slug) => canAccessReport(slug, unlockedCollectionSlugs));
}

/** Server search includes public synopses; private meetings require their own grant. */
export function discoverableReportSlugs(unlocked: readonly string[], area: SearchArea = 'main'): string[] {
	return catalogReportSlugs(area).filter(slug => !isPrivateReport(slug, collections) || canAccessReport(slug, unlocked));
}

/** Public previews of recordings the current reader still needs a key for. */
export function lockedReportSlugs(unlocked: readonly string[], area: SearchArea = 'main'): string[] {
	return catalogReportSlugs(area).filter(slug => !isPrivateReport(slug, collections) && !canAccessReport(slug, unlocked));
}

export function visibleSubset(slugs: readonly string[], visibleSlugs: readonly string[]): string[] {
	const visible = new Set(visibleSlugs);
	return [...new Set(slugs)].filter((slug) => visible.has(slug));
}

export const normalizeName = (name: string) => name.normalize('NFC').toLocaleLowerCase('ru').replaceAll('ё', 'е').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** Only public synopsis titles may supplement a search limited to watchable videos. */
export function exactSynopsisMatches(query: string, candidates: readonly string[], unlocked: readonly string[]) {
	const title = normalizeName(query);
	if (!title) return [];
	return [...new Set(candidates)].flatMap(slug => {
		const report = getReportSummary(slug);
		if (!report || normalizeName(report.title) !== title || isPrivateReport(slug, collections) || canAccessReport(slug, unlocked)) return [];
		return [{ slug, title: report.title }];
	});
}
