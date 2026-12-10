// A display preference. Actual access is always checked against the visitor's grants.
const cookieName = 'hema_catalog_access';

export const catalogModes = [
	{ value: 'full', ru: 'Доступные мне', en: 'Available to me' },
	{ value: 'locked', ru: 'Нужен ключ', en: 'Key required' },
	{ value: 'all', ru: 'Все записи', en: 'All recordings' }
];

/** @param {URLSearchParams} params @param {string} [cookies] @param {string} [entryMode] */
export function catalogAccess(params, cookies = typeof document === 'undefined' ? '' : document.cookie, entryMode) {
	const saved = cookies.split(/;\s*/).find(part => part.startsWith(cookieName + '='))?.slice(cookieName.length + 1);
	for (const mode of [params.get('access'), entryMode, saved]) {
		if (mode === 'full' || mode === 'locked' || mode === 'all') return mode;
	}
	return 'full';
}

/** @typedef {'full' | 'locked' | 'all'} CatalogMode */

/** @param {CatalogMode} mode @param {boolean} accessible */
export function matchesCatalogAccess(mode, accessible) {
	return mode === 'all' || accessible === (mode === 'full');
}

/** @param {URLSearchParams} params @param {CatalogMode} mode */
export function collectionAccessQuery(params, mode) {
	return params.has('access') || catalogAccess(new URLSearchParams()) !== mode ? '?access=' + mode : '';
}

/** @param {string} mode */
export function catalogAccessCookie(mode) {
	return `${cookieName}=${mode}; Path=/; Max-Age=31536000; SameSite=Lax`;
}

/** @param {URLSearchParams} params @param {string} mode */
export function accessHref(params, mode) {
	const next = new URLSearchParams(params);
	next.set('access', mode);
	return '?' + next.toString();
}
