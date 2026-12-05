import type { SearchTransitionScope, SearchTransitionTarget } from '#lib/analytics.ts';
import type { SearchHit } from '#lib/search-types.ts';
import { communityArchive } from '#lib/site.ts';

export function searchResultTarget(hit: SearchHit, locked: boolean): SearchTransitionTarget {
	return !locked && hit.chapterIndex != null ? 'chapter' : 'report';
}

function sendSearchEvent(path: string, event: { scope: SearchTransitionScope; target?: SearchTransitionTarget; outcome?: 'shown' | 'empty' | 'error'; id?: string }) {
	if (!communityArchive) return;
	void fetch(path, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify(event),
		referrerPolicy: 'no-referrer',
		keepalive: true
	}).catch(() => {});
}

export function trackSearchTransition(scope: SearchTransitionScope, target: SearchTransitionTarget, id?: string) {
	sendSearchEvent('/api/search-transitions', { scope, target, id });
}

export function trackSearchView(scope: SearchTransitionScope, id: string) {
	sendSearchEvent('/api/search-views', { scope, outcome: 'shown', id });
}

export function trackSearchFailure(scope: SearchTransitionScope, outcome: 'empty' | 'error') {
	sendSearchEvent('/api/search-views', { scope, outcome });
}
