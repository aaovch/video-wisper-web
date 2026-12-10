import { leadRecording } from './site-metadata.js';

/** @param {import('./data/collections').Collection} collection
 * @param {(slug:string) => string | undefined} cover
 * @param {(slug:string) => string | null | undefined} recordingPoster */
export function collectionPosterCandidates(collection, cover, recordingPoster) {
	if (collection.private) return [];
	const candidates = [cover(collection.slug)];
	for (const slug of new Set([leadRecording(collection), ...collection.items])) {
		const poster = recordingPoster(slug);
		if (poster !== undefined) candidates.push(cover(slug), poster ?? '');
	}
	return [...new Set(candidates.filter(url => typeof url === 'string').filter(Boolean))];
}

/** @param {string} slug
 * @param {readonly import('./data/collections').Collection[]} catalog
 * @param {string | null} from
 * @param {(collection: import('./data/collections').Collection) => string | undefined} coverFor */
export function reportShareArtwork(slug, catalog, from, coverFor) {
	const parents = catalog.filter(c => !c.private && c.items.includes(slug));
	const requested = parents.find(c => c.slug === from);
	const visible = parents.filter(c => !c.catalogHidden && c !== requested);
	for (const collection of requested ? [requested, ...visible] : visible) {
		const cover = coverFor(collection);
		if (cover) return { cover, title: collection.title };
	}
}

export const archiveSearchHint = 'Найти запись, главу или фразу';

/** @param {import('./data/collections').Collection} collection */
export function cardDescription(collection) {
	return collection.cardSubtitle?.trim() || collection.subtitle?.trim() || (!collection.private && collection.description?.trim()) || '';
}
export const catalogDate = new Intl.DateTimeFormat('ru-RU', {
	day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Qyzylorda'
});

/** @param {import('./data/collections').Collection} collection @param {boolean} restricted */
export function cardFacets(collection, restricted = false) {
	const titleWords = new Set(collection.title.toLocaleLowerCase('ru').split(/[^\p{L}]+/u));
	const facets = [
		...(collection.facets?.authors ?? []).filter(author =>
			author.split(/\s+/).some(word => !titleWords.has(word.toLocaleLowerCase('ru')))),
		...(collection.facets?.places ?? []),
		...(collection.facets?.weapons ?? [])
	];
	return restricted ? facets : facets.slice(0, 3);
}

/** @param {string | undefined} date */
export function recentAddition(date) {
	return date ? 'Добавлена запись ' + catalogDate.format(new Date(date)) : 'Дата неизвестна';
}
