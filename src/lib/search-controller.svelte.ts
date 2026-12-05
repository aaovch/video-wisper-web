import { beforeNavigate, afterNavigate, goto } from '$app/navigation';
import { page } from '$app/state';
import { tick, untrack } from 'svelte';
import { readSearchState, writeSearchState } from './search-url-state';
import { hasSearchQuery } from './search-tokenizer.js';
import { preloadSearchIndex, searchScoped, whenSearchComplete } from './search-client';
import type { SearchHit, SearchScope, SearchResultKind } from './search-types';
import type { SearchFilterSelections } from './search-filters';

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
		hits: [] as SearchHit[], scope: undefined as SearchScope | undefined,
		total: 0,
		loading: false, pending: false, transcriptsFailed: false, error: false, matchKind: 'empty' as SearchResultKind,
		correctedQuery: undefined as string | undefined, fallback: false, scopeLabel: '',
	});
	let retryNonce = $state(0);
	let debounceNextSearch = false;
	let retryTranscriptLoad = false;
	let restoreScroll = $state<number | null>(null);
	const scrollKey = () => `search-scroll:${page.url.pathname}${page.url.search}${page.url.hash}`;

	beforeNavigate(({ shallow, type }) => {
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
		// Keep the last result's geometry while the next request is in flight.
		// Views make retained rows inert until they belong to the current query.
		if (!hasSearchQuery(query)) { state.hits = []; state.total = 0; }
		if (!retryingTranscripts) {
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
				if (response.pending) {
					await whenSearchComplete();
					if (!cancelled) await run();
				}
			} catch {
				if (!cancelled) { state.hits = []; state.total = 0; state.error = true; state.loading = false; state.pending = false; state.transcriptsFailed = false; }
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
		if (url.href !== page.url.href) void goto(url, { replace: true, reset: false });
	};
	return {
		state,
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
