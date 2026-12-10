import type { Collection, CollectionSection } from './collections';

/** Keep author courses together and collect standalone recordings in one list.
 * This is presentation only: membership and every access rule remain unchanged.
 */
export function collectionPresentation(collection: Collection): Collection {
	if (collection.presentation !== 'author' || !collection.sections?.some(s => s.kind === 'course')) return collection;
	const sections = collection.sections.map((s, i) => ({ ...s, anchor: s.anchor ?? s.id ?? `section-${i + 1}` }));
	const courses = sections.filter(s => s.kind === 'course');
	const courseItems = new Set(courses.flatMap(s => s.items));
	const standalone = collection.items.filter(slug => !courseItems.has(slug));
	const firstStandalone = sections.find(s => s.kind !== 'course');
	const seminars: CollectionSection = {
		id: firstStandalone?.id,
		title: firstStandalone?.title ?? (collection.language === 'en' ? 'Seminars' : 'Семинары'),
		displayTitle: collection.language === 'en' ? 'Standalone seminars' : 'Самостоятельные семинары',
		anchor: firstStandalone?.anchor ?? 'seminars', numbered: false, items: standalone,
		itemTitles: Object.assign({}, ...sections.filter(s => s.kind !== 'course').map(s => s.itemTitles))
	};
	return { ...collection, sections: [...courses, ...(standalone.length ? [seminars] : [])] };
}
