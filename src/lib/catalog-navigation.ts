// Only carry list controls across routes, never unrelated URL parameters.
const catalogKeys = ['access', 'catalog', 'q', 'sort', 'view', 'results',
		'filter.authors', 'filter.weapons', 'filter.places', 'filter.clubs', 'filter.collections'];
const collectionKeys = [...catalogKeys, 'filter.sections', 'filter.zones', 'collectionSort', 'catalogOrigin'];

export function catalogState(params: Pick<URLSearchParams, 'get' | 'entries'>) {
	return new URLSearchParams([...params.entries()].filter(([key]) => catalogKeys.includes(key)));
}

export function catalogOrigin(params: Pick<URLSearchParams, 'get' | 'entries'>) {
	const collection = new URLSearchParams(params.get('collectionList') ?? params.get('collectionSearch') ?? '');
	const saved = params.get('catalogOrigin') ?? collection.get('catalogOrigin') ??
		params.get('recordList') ?? params.get('archiveSearch');
	return catalogState(saved == null ? collection : new URLSearchParams(saved));
}

export function collectionState(params: Pick<URLSearchParams, 'get' | 'entries'>, access: string) {
	const saved = new URLSearchParams([...params.entries()].filter(([key]) => collectionKeys.includes(key)));
	saved.set('access', access);
	return saved.toString();
}

export function reportQuery(collection: string, collectionState: string) {
	const params = new URLSearchParams({ from: collection });
	if (collectionState) params.set('collectionList', collectionState);
	return params.toString();
}
