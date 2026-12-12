// A display preference. Actual access is always checked against the visitor's grants.
const cookieName = 'hema_catalog_access';

export const catalogModes = [
	{ value: 'full', ru: 'Доступные мне', en: 'Available to me' },
	{ value: 'locked', ru: 'Требуют ключа', en: 'Key required' },
	{ value: 'all', ru: 'Любой доступ', en: 'Any access' }
];

/** @param {Pick<URLSearchParams, 'get'>} params @param {string} [cookies] @param {string} [entryMode] */
export function catalogAccess(params, cookies = typeof document === 'undefined' ? '' : document.cookie, entryMode) {
	const saved = cookies.split(/;\s*/).find(part => part.startsWith(cookieName + '='))?.slice(cookieName.length + 1);
	for (const mode of [params.get('access'), entryMode, saved]) {
		if (mode === 'full' || mode === 'locked' || mode === 'all') return mode;
	}
	// Locked recordings still show their summaries, so a new visitor sees the whole catalog.
	return 'all';
}

/** @typedef {'full' | 'locked' | 'all'} CatalogMode */

/** @param {CatalogMode} mode @param {boolean} accessible */
export function matchesCatalogAccess(mode, accessible) {
	return mode === 'all' || accessible === (mode === 'full');
}

/** @param {Pick<URLSearchParams, 'has'>} params @param {CatalogMode} mode */
export function collectionAccessQuery(params, mode) {
	return params.has('access') || catalogAccess(new URLSearchParams()) !== mode ? '?access=' + mode : '';
}

/** @param {string} mode */
export function catalogAccessCookie(mode) {
	return `${cookieName}=${mode}; Path=/; Max-Age=31536000; SameSite=Lax`;
}

/** @param {Pick<URLSearchParams, 'toString'>} params @param {string} mode */
export function accessHref(params, mode) {
	const next = new URLSearchParams(params.toString());
	next.set('access', mode);
	return '?' + next.toString();
}
