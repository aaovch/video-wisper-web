/** Shared by the initial HTML and the interactive catalog. Never interpolate a URL parameter into an asset path. */
const captions = {
	hares: 'Два зайца фехтуют на полях свитка',
	fencers: 'Фехтовальщики с мечами на полях свитка',
	buckler: 'Поединок с мечами и баклерами на полях свитка'
};

export function catalogArtwork(choice: string | null, records: boolean) {
	const id = choice === 'hares' || choice === 'buckler' || choice === 'fencers'
		? choice : records ? 'fencers' : 'hares';
	// The wide hares and the portrait-format duels have separable figures.
	// Both sides use the same asset, including before hydration.
	const wide = id === 'hares';
	const src = '/artwork/' + id + (wide ? '-small.webp' : '-phone.webp');
	return {
		id, src, alt: captions[id],
		width: wide ? 1500 : 1080,
		height: wide ? 300 : 720,
		srcset: wide ? src + ' 1500w, /artwork/hares.webp 2500w' : src + ' 1080w',
		sizes: wide ? '(max-width: 599px) 90vw, (min-width: 1400px) 930px, 67vw' : '42vw'
	};
}

// Use editorial labels and identifiers, never a substring of a talk title or a search query.
const icons = new Map([
	['Длинный меч', 'longsword'], ['Longsword', 'longsword'],
	['dlinnyy-mech-basic-noname', 'longsword'],
	['mezotsikl-1-dlinnyy-mech-noname', 'longsword'],
	['uchebnyy-kurs-po-dlinnomu-mechu', 'longsword'],
	['Катана', 'katana'], ['Katana', 'katana'],
	['Меч и баклер', 'buckler'], ['Sword and Buckler', 'buckler'],
	['mech-i-bakler-noname', 'buckler'],
	['Рапира', 'rapier'], ['Rapier', 'rapier'],
	['Сабля', 'sabre'], ['Sabre', 'sabre'],
	['obshchaya-fizicheskaya-podgotovka', 'fitness'],
	['silovaya-konditsionnaya', 'fitness'],
	['collection-7f41a6a2a7d7c111', 'fitness'],
	['Александр Дмитриев — физическая подготовка', 'fitness'],
	['Общая физическая подготовка', 'fitness'], ['ОФП', 'fitness'],
	['collection-83181f13d4db907a', 'scroll'],
	['История фехтования', 'scroll'], ['История', 'scroll'],
	['Сабля, группа «А»', 'sabre'], ['Сабля, общая группа', 'sabre'],
	['Сабля Саши', 'sabre'], ['Меч Пети', 'longsword'],
	['Лагерь 2026 — Меч Пети', 'longsword'], ['Лагерь 2026 — Сабля Саши', 'sabre'],
	['Длинные фразы на длинном мече. Развитие баланса и переключений', 'longsword'],
	['Павел Бурлак — длинный меч', 'longsword'],
	['Павел Бурлак — рапира', 'rapier'], ['Павел Бурлак — сабля', 'sabre'],
	['overview', 'book']
]);

export function subjectIcon(name?: string) {
	return name ? icons.get(name) : undefined;
}

export function filterSubject(group: string, value: string, label: string) {
	if (group === 'collections') return value;
	if (group === 'weapons' || group === 'sections') return label;
}

type SubjectCollection = Pick<import('./data/collections').Collection, 'itemFacets' | 'private' | 'catalogHidden' | 'isolated'>;

export function recordingSubject(slug: string, collection?: SubjectCollection) {
	if (!collection || collection.private || collection.catalogHidden || collection.isolated) return;
	// A collection can contain several disciplines and non-fencing lectures.
	const weapons = collection.itemFacets?.[slug]?.weapons;
	if (weapons?.length === 1 && subjectIcon(weapons[0])) return weapons[0];
}

/** Global results can belong to more than one collection. Only show an unambiguous subject. */
export function searchSubject(slug: string, collections: readonly SubjectCollection[]) {
	const labels = new Set<string>();
	for (const c of collections) {
		if (c.private || c.catalogHidden || c.isolated) continue;
		for (const weapon of c.itemFacets?.[slug]?.weapons ?? []) labels.add(weapon);
	}
	if (labels.size === 1) return [...labels][0];
}
