import { authorNames } from './author-names.js';
import type { Collection, CollectionFacets } from './data/collections';

export const facetKeys = ['weapons', 'authors', 'clubs', 'places'] as const;
export const facetLabels = {
	ru: { weapons: 'Оружие', authors: 'Автор', clubs: 'Клуб', places: 'Место' },
	en: { weapons: 'Weapon', authors: 'Author', clubs: 'Club', places: 'Place' }
} as const;

const weaponTags: Record<string, string> = {
	'длинный меч': 'Длинный меч', longsword: 'Длинный меч', 'сабля': 'Сабля',
	'рапира': 'Рапира', 'катана': 'Катана', 'меч и баклер': 'Меч и баклер', 'sword and buckler': 'Меч и баклер'
};

/** Fill missing item fields while retaining editorial overrides, including explicit empty lists. */
export function applyRecordingFacets(collections: Collection[], reports: { slug: string; facets?: CollectionFacets; tags?: string[] }[]): Collection[] {
	const bySlug = new Map(reports.map(report => [report.slug, report]));
	return collections.map(collection => {
		const itemFacets = { ...collection.itemFacets };
		for (const slug of collection.items) {
			const report = bySlug.get(slug);
			if (!report) continue;
			const fields = { ...report.facets };
			if (!fields.weapons && !collection.facets?.weapons && !itemFacets[slug]?.weapons) {
				const weapons = (report.tags ?? []).map(tag => weaponTags[tag.trim().toLowerCase()]).filter(value => typeof value === 'string');
				if (weapons.length) fields.weapons = [...new Set(weapons)];
			}
			if (Object.keys(fields).length) itemFacets[slug] = { ...fields, ...itemFacets[slug] };
		}
		return Object.keys(itemFacets).length ? { ...collection, itemFacets } : collection;
	});
}

/** Facets are explicit data; renaming report text cannot change a filter. */
export function collectionReportFacets(collection: Collection, slug: string): CollectionFacets {
	if (!collection.items.includes(slug)) return {};
	const facets = { ...collection.facets, ...collection.itemFacets?.[slug] };
	if (facets.authors) facets.authors = authorNames(facets.authors);
	return facets;
}

export function matchesSelectedFacets(facets: CollectionFacets, selections: Record<string, string[]>): boolean {
	return facetKeys.every(key => !selections[key]?.length || selections[key].some(value => facets[key]?.includes(value)));
}

export function collectionReportsMatchingFacets(collection: Collection, selections: Record<string, string[]>): string[] {
	return collection.items.filter(slug => matchesSelectedFacets(collectionReportFacets(collection, slug), selections));
}

export function buildReportFacetMap(collection: Collection | undefined, slugs: readonly string[]) {
	return new Map(slugs.map(slug => {
		const facets = collection ? collectionReportFacets(collection, slug) : {};
		return [slug, {
			authors: new Set(facets.authors ?? []),
			clubs: new Set(facets.clubs ?? []),
			places: new Set(facets.places ?? []),
			weapons: new Set(facets.weapons ?? [])
		}];
	}));
}
