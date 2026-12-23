import { beforeNavigate, afterNavigate, goto } from '$app/navigation';
import { page } from '$app/state';
import { tick, untrack } from 'svelte';
import { readSearchState, writeSearchState } from './search-url-state';
import { hasSearchQuery } from './search-tokenizer.js';
import { preloadSearchIndex, searchScoped, whenSearchComplete } from './search-client';
import type { SearchHit, SearchScope, SearchResultKind } from './search-types';
import type { SearchFilterSelections } from './search-filters';
import type { SearchTransitionScope, SearchTransitionTarget } from './analytics';
import { trackSearchFailure, trackSearchTransition, trackSearchView } from './search-analytics';

/** Shared URL, request and dialog state for catalog, collection and report search. */
export function createSearchController(options: {
	defaults: SearchFilterSelections;
	normalizeSelections?: (values: SearchFilterSelections) => SearchFilterSelections;
	scopes: () => SearchScope[];
	limit: number;
	preserveHashScroll?: () => boolean;
}) {
	const state = $state({
		query: '', selections: structuredClone(options.defaults), expanded: false,
		// Keep the displayed rows, query highlights and expansion in the same response.
		resultQuery: '', resultExpanded: false, hits: [] as SearchHit[], scope: undefined as SearchScope | undefined,
		total: 0,
		loading: false, pending: false, transcriptsFailed: false, error: false, hasResponse: false, matchKind: 'empty' as SearchResultKind,
		correctedQuery: undefined as string | undefined, fallback: false, scopeLabel: '',
	});
	let retryNonce = $state(0);
	let debounceNextSearch = false;
	let retryTranscriptLoad = false;
	let restoreScroll = $state<number | null>(null);
	const scrollKey = () => `search-scroll:${page.url.pathname}${page.url.search}${page.url.hash}`;

	beforeNavigate(({ type, shallow }) => {
		if (shallow && type === 'goto') return;
		try { sessionStorage.setItem(scrollKey(), String(window.scrollY)); } catch { /* optional storage */ }
	});
	afterNavigate(({ type, from, shallow }) => {
		if (shallow && type === 'goto') return;
		const previous = from?.url ?? (type === 'enter' && document.referrer ? new URL(document.referrer) : null);
		const returningToArchive = previous?.origin === page.url.origin &&
			!page.url.searchParams.has('archiveSearch')
			&& previous.searchParams.get('archiveSearch') === page.url.search.slice(1);
		if ((type !== 'popstate' && !returningToArchive) || options.preserveHashScroll?.()) return;
		try {
			const stored = sessionStorage.getItem(scrollKey());
			const value = stored === null ? NaN : Number(stored);
			restoreScroll = Number.isFinite(value) ? value : null;
		} catch { restoreScroll = null; }
	});
	$effect(() => {
		const url = new URL(page.url.href);
		untrack(() => {
			const next = readSearchState(url, options.defaults);
			if (options.normalizeSelections) next.selections = options.normalizeSelections(next.selections);
			state.query = next.query;
			if (JSON.stringify(next.selections) !== JSON.stringify(state.selections)) state.selections = next.selections;
			state.expanded = next.expanded;
		});
	});
	$effect(() => {
		const query = state.query.trim();
		const scopes = options.scopes();
		const includeAll = state.expanded;
		retryNonce;
		const delay = debounceNextSearch ? 180 : 0;
		debounceNextSearch = false;
		let cancelled = false;
		const retryingTranscripts = retryTranscriptLoad && hasSearchQuery(query);
		retryTranscriptLoad = false;
		state.pending = retryingTranscripts;
		state.transcriptsFailed = false;
		state.error = false;
		state.hasResponse = false;
		// Keep the last result's geometry while the next request is in flight.
		// Views make retained rows inert until they belong to the current query.
		if (!hasSearchQuery(query)) {
			state.resultQuery = '';
			state.resultExpanded = false;
			state.hits = [];
			state.total = 0;
			state.correctedQuery = undefined;
			state.matchKind = 'empty';
			state.fallback = false;
			state.scopeLabel = '';
			state.scope = undefined;
		}
		state.loading = !retryingTranscripts && hasSearchQuery(query);
		if (!hasSearchQuery(query)) return;
		async function run(retryFailed = false) {
			try {
				if (retryFailed) {
					await whenSearchComplete(true);
					if (cancelled) return;
				}
				// Svelte state proxies cannot cross a worker's structured-clone boundary.
				const response = await searchScoped(query, $state.snapshot(scopes), options.limit, includeAll);
				if (cancelled) return;
				state.resultQuery = query;
				state.resultExpanded = includeAll;
				state.hits = response.hits;
				state.total = response.total;
				state.scope = response.resultScope;
				state.matchKind = response.matchKind;
				state.correctedQuery = response.correctedQuery;
				state.fallback = response.fallback;
				state.scopeLabel = response.resultScope.label;
				state.loading = false;
				state.pending = Boolean(response.pending);
				state.transcriptsFailed = Boolean(response.transcriptsFailed);
				state.hasResponse = true;
				if (response.pending) {
					await whenSearchComplete();
					if (!cancelled) await run();
				}
			} catch {
				if (cancelled) return;
				Object.assign(state, {
					resultQuery: query, resultExpanded: false, hits: [], total: 0, scope: undefined, scopeLabel: '', fallback: false,
					correctedQuery: undefined, matchKind: 'empty', error: true, loading: false,
					pending: false, transcriptsFailed: false, hasResponse: true
				});
			}
		}
		const timer = setTimeout(() => void run(retryingTranscripts), delay);
		return () => { cancelled = true; clearTimeout(timer); };
	});
	$effect(() => {
		if (state.loading || restoreScroll === null) return;
		const y = restoreScroll;
		restoreScroll = null;
		void tick().then(() => window.scrollTo({ top: y, behavior: 'instant' }));
	});
	const save = () => {
		const url = writeSearchState(page.url, state.query, state.selections, state.expanded);
		if (url.href !== page.url.href) void goto(url, { replace: true, state: page.state, reset: false });
	};
	function observeSearch(scope: () => SearchTransitionScope, isVisible: () => boolean, hasHits: () => boolean) {
		type Attempt = { key: string; id?: string; empty?: boolean; failed?: boolean };
		let current: Attempt | undefined;
		function attemptFor(area: SearchTransitionScope) {
			// Keep the query and filters in this tab. Only the random ID is sent.
			const key = JSON.stringify([area, page.url.pathname, state.query.trim(), state.selections, options.scopes()[0]?.zones, retryNonce]);
			if (!current || current.key !== key) current = { key };
			return current;
		}
		function markShown(area: SearchTransitionScope, attempt: Attempt) {
			if (!attempt.id) {
				attempt.id = crypto.randomUUID();
				trackSearchView(area, attempt.id);
			}
			return attempt.id;
		}
		$effect(() => {
			if (!hasSearchQuery(state.query)) { current = undefined; return; }
			if (state.loading || !state.hasResponse || !isVisible()) return;
			const area = scope();
			const attempt = attemptFor(area);
			const shown = !state.error && hasHits();
			const failed = state.error || state.transcriptsFailed;
			const empty = !shown && !failed && !state.pending;
			function sendWhenVisible() {
				if (document.hidden) return;
				if (shown) markShown(area, attempt);
				if (failed && !attempt.failed) {
					attempt.failed = true;
					trackSearchFailure(area, 'error');
				}
				if (empty && !attempt.empty) {
					attempt.empty = true;
					trackSearchFailure(area, 'empty');
				}
			}
			sendWhenVisible();
			if (!document.hidden) return;
			document.addEventListener('visibilitychange', sendWhenVisible);
			return () => document.removeEventListener('visibilitychange', sendWhenVisible);
		});
		return (target: SearchTransitionTarget) => {
			const area = scope();
			const id = !document.hidden && state.hasResponse && !state.loading && !state.error && isVisible() && hasHits()
				? markShown(area, attemptFor(area)) : undefined;
			trackSearchTransition(area, target, id);
		};
	}
	return {
		state,
		observeSearch,
		toggleExpanded: () => { state.expanded = !state.expanded; save(); },
		edit: () => { debounceNextSearch = true; state.expanded = false; save(); },
		clear: () => { state.query = ''; state.expanded = false; save(); },
		toggleFilter: (id: string, value: string, keepList = false) => {
			const current = state.selections[id] ?? [];
			state.selections = { ...state.selections, [id]: current.includes(value) ? current.filter(v => v !== value) : [...current, value] };
			if (!keepList) state.expanded = false;
			save();
		},
		setGroup: (id: string, values: string[]) => {
			if (JSON.stringify(state.selections[id]) === JSON.stringify(values)) return;
			state.selections = { ...state.selections, [id]: [...values] };
			state.expanded = false;
			save();
		},
		clearFilters: () => { state.selections = structuredClone(options.defaults); state.expanded = false; save(); },
		retry: () => { retryNonce += 1; },
		retryTranscripts: () => { retryTranscriptLoad = true; retryNonce += 1; },
		preload: preloadSearchIndex,
	};
}
