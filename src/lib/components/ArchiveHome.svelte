<script lang="ts">
	import WeaponIcon from './WeaponIcon.svelte';
	import { creditLine, recordingCredits } from '#lib/recording-details.ts';
	import { browser } from '$app/env';
	import { Input } from '@ui-sdk/svelte/input';
	import { Button } from '@ui-sdk/svelte/button';
	import { recordingCard } from '#lib/recording-card.js';
	import { catalogCover } from '#lib/catalog-cover.ts';
	import WeaponDrawing from './WeaponDrawing.svelte';
	import ArchiveKeyDialog from '#lib/components/ArchiveKeyDialog.svelte';
	import { loadMonthlyRecordingVisits } from '#lib/analytics.ts';
	import { page } from '$app/state';
	const queryParams = $derived(browser ? page.url.searchParams : new URLSearchParams());
	import { accessibleRecordingCount, canAccessReport, canEnterCollection } from '#lib/data/collections.ts';
	import { collectionLinkQuery } from '#lib/catalog-navigation.ts';
	import { accessHref, catalogAccess, collectionAccessQuery, matchesCatalogAccess } from '#lib/catalog-access.js';
	import LibraryFilters from './LibraryFilters.svelte';
	import ExactSynopsisMatches from './ExactSynopsisMatches.svelte';
	let keyDialog = $state<ArchiveKeyDialog>();
	import { communityArchive } from '#lib/site.ts';
	import { archiveSearchHint, compactSearchHint, catalogDate as addedDate, recentAddition } from '#lib/catalog-card.js';
	import SearchResultItem from '#lib/components/SearchResultItem.svelte';
	import { searchHitKey as uniqueHitKey } from '#lib/search-hit-key.ts';
	import { tick, untrack } from 'svelte';
	import { MediaQuery } from 'svelte/reactivity';
	import { afterNavigate, goto } from '$app/navigation';
	import { createSearchController } from '#lib/search-controller.svelte.ts';
	import { writeSearchState } from '#lib/search-url-state.ts';
	import { hasSearchQuery } from '#lib/search-tokenizer.js';
	import { catalogArtwork, recordingSubject } from '#lib/archive-artwork.ts';
	import { archiveBase } from '#lib/archive-base.ts';
	const base = archiveBase();
	import StatisticsSelect from './StatisticsSelect.svelte';
	import ReportCard from './ReportCard.svelte';
	import LockSimple from 'phosphor-svelte/lib/LockSimple';
	import CaretDown from 'phosphor-svelte/lib/CaretDown';
	import MagnifyingGlass from 'phosphor-svelte/lib/MagnifyingGlass';
	import { facetLabels, facetKeys, collectionReportFacets, collectionReportsMatchingFacets } from '#lib/collection-facets.ts';
	import { authorNames } from '#lib/author-names.js';
	import { groupCatalogCollections } from '#lib/catalog-groups.ts';
	import CollectionCard from '#lib/components/CollectionCard.svelte';
	import SearchFilters from './SearchFilters.svelte';
	import SearchFilterChips from './SearchFilterChips.svelte';
	let filterControls = $state<SearchFilters>();
	import { formatDuration, getVideoPosterUrl, russianPlural } from '#lib/utils.ts';
	import { collections, collectionsForReport, type Collection } from '#lib/data/collections.ts';
	import { lock } from '#lib/lock.svelte.ts';
	import type { SearchHit } from '#lib/search.ts';
	import {
		selectedFilterCount,
		activeSearchFilters,
		type SearchFilterGroup
	} from '#lib/search-filters.ts';
	import { getReportSummary } from '#lib/data/report-meta.ts';
	import {
		catalogReportSlugs,
		discoverableReportSlugs,
		exactSynopsisMatches,
		normalizeName,
		isReportLocked,
		lockedReportSlugs,
		searchableReportSlugs,
		visibleSubset
	} from '#lib/search-visibility.ts';

	let { archived = false }: { archived?: boolean } = $props();
	const mode = $derived(communityArchive ? catalogAccess(queryParams, undefined, page.state.catalogAccess) : 'all');
	const openOnly = $derived(mode === 'full');
	const accessQuery = $derived(communityArchive ? collectionAccessQuery(queryParams, mode) : '');
	function collectionQuery(collection: Collection) {
		return collectionLinkQuery(collection, queryParams, mode, accessQuery, matchingSelections);
	}

	function matchesAccess(slug: string) {
		return matchesCatalogAccess(mode, canAccessReport(slug, lock.unlocked));
	}
	function visibleItems(collection: Collection) {
		return collection.items.filter(matchesAccess);
	}
	const archiveCollections = $derived(collections.filter(c =>
		c.hema && !c.catalogHidden && (communityArchive || Boolean(c.archived) === archived)));
	const catalogCollections = $derived(communityArchive
		? archiveCollections.filter(c => (!openOnly || canEnterCollection(c, lock.unlocked)) && c.items.some(matchesAccess))
		: archiveCollections);
	const searchArea = $derived(communityArchive ? 'all' : archived ? 'archive' : 'main');
	const searchAreaLabel = $derived(communityArchive || archived ? 'в архиве' : 'в каталоге');
	const aliases: Record<string, string> = {
		Longsword: 'Длинный меч', 'Sword and Buckler': 'Меч и баклер', 'Petr Vasiliev': 'Пётр Васильев'
	};
	const facetName = (value: string) => aliases[value] ?? value;
	const views = [
		{ value: '', zone: undefined, label: 'Везде' },
		{ value: 'recordings', zone: 'reports', label: 'Записи целиком' },
		{ value: 'chapters', zone: 'chapters', label: 'Главы' },
		{ value: 'theses', zone: 'theses', label: 'Тезисы' },
		{ value: 'transcript', zone: 'transcript', label: 'Расшифровки' },
		{ value: 'additional', zone: 'additional', label: 'Доп. материалы' }
	] as const;
	const view = $derived(views.find(option => option.value === queryParams.get('view')) ?? views[0]);
	const recordingsOnly = $derived(view.zone === 'reports');
	const controller = createSearchController({
		defaults: { authors: [], clubs: [], places: [], weapons: [], collections: [] },
		normalizeSelections: (values) => ({
			...values, weapons: [...new Set(values.weapons.map(facetName))],
			authors: authorNames(values.authors.map(facetName))
		}),
		scopes: () => [{ kind: 'archive', label: searchAreaLabel, reportSlugs: scopeSlugs, zones: view.zone ? [view.zone] : undefined }],
		limit: 30
	});
	const search = controller.state;
	function switchView(value: string) {
		const url = writeSearchState(page.url, search.query, search.selections, false);
		if (value) url.searchParams.set('view', value);
		else url.searchParams.delete('view');
		void goto(url, { replace: true, state: page.state, reset: false });
	}
	const countLabel = $derived(russianPlural(search.total, recordingsOnly
		? ['запись', 'записи', 'записей']
		: ['совпадение', 'совпадения', 'совпадений']));
	// Bring the new list to the dock without moving the focused input.
	function editQuery(query: string) {
		if (query === search.query) return;
		if (window.scrollY > 0 && inputEl) {
			const dock = inputEl.closest<HTMLElement>('.search-dock');
			const library = inputEl.closest('.catalog-body')?.querySelector<HTMLElement>('.library');
			if (dock && library) {
				const start = library.getBoundingClientRect().top + parseFloat(getComputedStyle(library).paddingTop);
				const { top, bottom } = dock.getBoundingClientRect();
				const first = scrollSearch ? bottom + 12 : top;
				if (start < first) window.scrollBy({ top: start - first, behavior: 'instant' });
			}
		}
		search.query = query;
		controller.edit();
	}
	function applyCorrection() {
		if (!search.correctedQuery) return;
		editQuery(search.correctedQuery);
		inputEl?.focus({ preventScroll: true });
	}
	function clearArchiveFilters() {
		const url = writeSearchState(page.url, search.query, {}, false);
		if (hasSearchQuery(search.query)) url.searchParams.delete('view');
		void goto(url, { replace: true, state: page.state, reset: false });
	}
	function clearSearch() { editQuery(''); inputEl?.focus({ preventScroll: true }); }

	let inputEl = $state<HTMLInputElement | null>(null);
	const narrowRail = new MediaQuery('(max-width: 840px)');
	let filtersOpen = $state(false);
	let mobileFiltersButton = $state<HTMLButtonElement>();
	let resultsTitle = $state<HTMLElement>();
	let resultList = $state<HTMLOListElement>();
	let returnTarget = $state<{ key: string; action: string } | null>(null);

	const focusKey = (url: Pick<URL, 'pathname' | 'search'>) => `archive-result-focus:${url.pathname}${url.search}`;
	let entryToFocus = $state('');
	function rememberEntry(event: MouseEvent, slug: string) {
		if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
		const origin = new URL(page.url.href);
		origin.hash = 'entry-' + slug;
		void goto(origin, { shallow: true, replace: true, state: page.state });
	}
	afterNavigate(({ from, type, shallow }) => {
		if (shallow && type === 'goto') return;
		const previous = from?.url ?? (document.referrer ? new URL(document.referrer) : undefined);
		if (queryParams.get('catalog') === 'records') {
			if (type === 'popstate' && previous?.searchParams.get('recordList') === page.url.search.slice(1)) {
				entryToFocus = 'entry-' + previous.pathname.split('/').filter(Boolean).at(-1);
			} else if (page.url.hash.startsWith('#entry-')) entryToFocus = page.url.hash.slice(1);
		}
		if (previous?.origin !== page.url.origin || !previous.pathname.includes('/reports/')) return;
		if (type !== 'popstate' && previous.searchParams.get('archiveSearch') !== page.url.search.slice(1)) return;
		try {
			returnTarget = JSON.parse(sessionStorage.getItem(focusKey(page.url)) ?? 'null');
		} catch { returnTarget = null; }
	});
	$effect(() => {
		const target = returnTarget;
		if (!target || search.loading || !visibleHits.some(hit => uniqueHitKey(hit) === target.key)) return;
		void tick().then(() => {
			if (returnTarget !== target) return;
			const item = document.getElementById(resultId(target.key));
			const link = item?.querySelector<HTMLAnchorElement>(`a[data-action="${target.action === 'read' ? 'title' : target.action}"]`);
			if (!link) return;
			const group = item?.closest('details');
			if (group) group.open = true;
			returnTarget = null;
			requestAnimationFrame(() => {
				link.focus({ preventScroll: true });
				link.scrollIntoView({ block: 'nearest' });
			});
		});
	});

	const filterGroups = $derived.by<SearchFilterGroup[]>(() => [
		...facetKeys.map(id => ({ id, label: facetLabels.ru[id], options: facetOptions(id) })),
		{
			id: 'collections',
			label: 'Коллекция',
			options: archiveCollections.filter(collection => catalogCollections.includes(collection) || search.selections.collections.includes(collection.slug)).map((collection) => ({
				value: collection.slug,
				label: collection.title,
				count: new Set(visibleItems(collection)).size
			}))
		}
	]);
	const activeFilterCount = $derived(selectedFilterCount(search.selections));
	const activeSearchView = $derived(hasSearchQuery(search.query) && Boolean(view.value));
	const selectedNames = $derived(activeSearchFilters(filterGroups, search.selections).map(filter => filter.label).join(', '));

	const matchingSelections = $derived.by(() => {
		const expand = (values: string[]) => [...values, ...Object.keys(aliases).filter(alias => values.includes(aliases[alias]))];
		return { ...search.selections, weapons: expand(search.selections.weapons), authors: expand(search.selections.authors) };
	});
	const filteredCollections = $derived(
		catalogCollections.filter(
			(collection) =>
				collectionReportsMatchingFacets(collection, matchingSelections).some(matchesAccess) &&
				(search.selections.collections.length === 0 || search.selections.collections.includes(collection.slug))
		)
	);
	const privateRecordingCounts = $derived(new Map(filteredCollections.filter(c => c.private).map(collection => {
		const items = collectionReportsMatchingFacets(collection, matchingSelections);
		return [collection.slug, accessibleRecordingCount(items, lock.unlocked)] as const;
	})));
	const available = $derived.by(() => {
		const open: Collection[] = [];
		const mixed: Collection[] = [];
		const synopses: Collection[] = [];
		for (const collection of filteredCollections) {
			if (collection.private && !privateRecordingCounts.get(collection.slug)) continue;
			const count = accessibleRecordingCount(collection.items, lock.unlocked);
			if (!count) synopses.push(collection);
			else if (count < new Set(collection.items).size) mixed.push(collection);
			else if (!lock.unlocked.length && collection.slug === 'almaty-2026') open.unshift(collection);
			else open.push(collection);
		}
		return [...open, ...mixed, ...synopses];
	});
	const showEntries = $derived(communityArchive && queryParams.get('catalog') === 'records');
	const artChoice = $derived(queryParams.get('art'));
	const banner = $derived(catalogArtwork(artChoice, showEntries));
	// Keep the entry layout stable as the query changes. Direct results skip the artwork.
	const scrollSearch = communityArchive && !hasSearchQuery(untrack(() => queryParams.get('q') ?? ''));
	const showResults = $derived(hasSearchQuery(search.query) && (!scrollSearch || !!search.resultQuery));
	const sortOptions = $derived([
		{ value: 'recent', label: showEntries ? 'Сначала новые' : 'Недавно пополнялись' },
		{ value: 'popular', label: 'Популярные за 30 дней' },
		...(showEntries ? [
			{ value: 'oldest', label: 'Сначала старые' },
			{ value: 'title', label: 'По названию' }
		] : [])
	]);
	const catalogSort = $derived(sortOptions.find(option => option.value === queryParams.get('sort'))?.value ?? 'recent');
	function changeCatalogSort(value: string) {
		const url = new URL(page.url.href);
		if (value === 'recent') url.searchParams.delete('sort');
		else url.searchParams.set('sort', value);
		void goto(url, { state: page.state, reset: false });
	}
	let visits = $state<Map<string, number> | null>(null);
	let statsFailed = $state(false);
	let retry = $state(0);
	$effect(() => {
		if (catalogSort !== 'popular' || !communityArchive) return;
		void retry;
		const request = new AbortController();
		visits = null;
		statsFailed = false;
		async function loadVisits() {
			try {
				const counts = await loadMonthlyRecordingVisits(request.signal);
				if (!request.signal.aborted) visits = counts;
			} catch {
				if (!request.signal.aborted) statsFailed = true;
			}
		}
		void loadVisits();
		return () => request.abort();
	});
	const totals = $derived.by(() => {
		const result = new Map<string, number>();
		if (!visits) return result;
		for (const collection of filteredCollections) {
			for (const slug of new Set(collection.items)) {
				const count = visits.get(slug);
				if (count !== undefined) result.set(collection.slug, (result.get(collection.slug) ?? 0) + count);
			}
		}
		return result;
	});
	const sortedCollections = $derived.by(() => {
		if (catalogSort === 'popular' && !visits) return available;
		const score = (c: Collection) => catalogSort === 'recent'
			? (c.lastAddedAt ? Date.parse(c.lastAddedAt) : -1)
			: totals.get(c.slug) ?? -1;
		return [...available].sort((a, b) => score(b) - score(a));
	});
	function sortNote(collection: Collection) {
		if (catalogSort === 'recent') return recentAddition(collection.lastAddedAt);
		if (catalogSort === 'popular' && visits) {
			const n = totals.get(collection.slug);
			return n === undefined ? 'Нет статистики' : n + ' ' + russianPlural(n, ['просмотр', 'просмотра', 'просмотров']);
		}
	}
	const restricted = $derived(filteredCollections.filter(c => c.private && !privateRecordingCounts.get(c.slug)));
	const lockedRecordings = $derived.by(() => {
		const recordings = new Map<string, string>();
		if (openOnly) return [];
		for (const collection of filteredCollections) {
			if (collection.access?.master) continue;
			const matches = collectionReportsMatchingFacets(collection, matchingSelections);
			for (const slug of matches) {
				if (!isReportLocked(slug, lock.unlocked)) continue;
				const pass = collection.access?.passes?.find(pass => pass.items.length === 1 && pass.items[0] === slug);
				if (pass) recordings.set(slug, pass.title ?? getReportSummary(slug)?.title ?? slug);
			}
		}
		return [...recordings];
	});
	const catalog = $derived(groupCatalogCollections(filteredCollections));
	const filtersActive = $derived(activeFilterCount > 0);
	let seminarsExpanded = $state(false);
	let seminarGridWidth = $state(0);
	const seminarsPerRow = $derived(Math.max(1, Math.floor((seminarGridWidth + 22) / 232)));
	const visibleSeminars = $derived(filtersActive || seminarsExpanded ? lockedRecordings : lockedRecordings.slice(0, seminarsPerRow));
	const visibleArchiveSlugs = $derived(searchableReportSlugs(lock.unlocked, searchArea));
	const discoverableSlugs = $derived(discoverableReportSlugs(lock.unlocked, searchArea));
	const areaReportSlugs = $derived(openOnly ? visibleArchiveSlugs : mode === 'locked' ? lockedReportSlugs(lock.unlocked, searchArea) : communityArchive ? discoverableSlugs : catalogReportSlugs(searchArea));
	function matchesWithAnyAccess() {
		const visible = new Set(discoverableSlugs);
		const matches = new Set<string>();
		for (const collection of archiveCollections) {
			if (search.selections.collections.length && !search.selections.collections.includes(collection.slug)) continue;
			for (const slug of collectionReportsMatchingFacets(collection, matchingSelections)) {
				if (visible.has(slug) && getReportSummary(slug)) matches.add(slug);
			}
		}
		return matches.size;
	}
	const catalogEntries = $derived.by(() => {
		if (!showEntries) return [];
		const discoverable = new Set(areaReportSlugs);
		const owners = new Map<string, Collection>();
		for (const collection of filteredCollections) {
			for (const slug of collectionReportsMatchingFacets(collection, matchingSelections)) {
				if (discoverable.has(slug) && !owners.has(slug)) owners.set(slug, collection);
			}
		}
		return Array.from(owners).flatMap(([slug, collection]) => {
			const report = getReportSummary(slug);
			if (!report) return [];
			const credits = recordingCredits(slug, collections);
			const card = recordingCard(report, collection, catalogCover, credits.authors, getVideoPosterUrl(report.video, base));
			return [{ report, collection, ...card, byline: creditLine(credits) || card.byline, locked: isReportLocked(slug, lock.unlocked), views: catalogSort === 'popular' ? visits?.get(slug) ?? 0 : 0, timestamp: Date.parse(report.addedAt ?? '') || 0 }];
		}).sort((a, b) => {
			if (catalogSort === 'title') return a.title.localeCompare(b.title, 'ru', { numeric: true });
			const byDate = catalogSort === 'oldest'
				? (a.timestamp || Infinity) - (b.timestamp || Infinity)
				: b.timestamp - a.timestamp;
			return b.views - a.views || byDate || a.report.title.localeCompare(b.report.title, 'ru');
		});
	});
	const listCount = $derived(showEntries ? catalogEntries.length : sortedCollections.length + restricted.length);
	// A phone shows about two recordings per screen, so the list grows in steps instead of rendering everything.
	const ENTRY_STEP = 24;
	let entryLimit = $state(ENTRY_STEP);
	const visibleEntries = $derived(catalogEntries.slice(0, entryLimit));
	function showMoreEntries() {
		const firstNew = entryLimit;
		entryLimit += ENTRY_STEP;
		void tick().then(() => document.getElementById('entry-' + catalogEntries[firstNew]?.report.slug)?.focus({ preventScroll: true }));
	}
	$effect(() => {
		const id = entryToFocus;
		const index = catalogEntries.findIndex(({ report }) => 'entry-' + report.slug === id);
		if (!id || index < 0) return;
		// Coming back from a recording keeps its card on the page.
		if (index >= untrack(() => entryLimit)) entryLimit = Math.ceil((index + 1) / ENTRY_STEP) * ENTRY_STEP;
		void tick().then(() => {
			const link = document.getElementById(id);
			if (entryToFocus !== id || !link) return;
			entryToFocus = '';
			link.focus({ preventScroll: true });
			link.scrollIntoView({ block: 'nearest', behavior: 'instant' });
		});
	});
	const scopeSlugs = $derived(
		filtersActive
			? visibleSubset(filteredCollections.flatMap((collection) => collectionReportsMatchingFacets(collection, matchingSelections)), areaReportSlugs)
			: areaReportSlugs
	);
	const uniqueHits = $derived.by(() => {
		const seen = new Set<string>();
		return search.hits
			.filter((hit) => {
				// A locked video has one public synopsis result until a key is entered.
				const key = resultIsLocked(hit) ? `locked:${hit.reportSlug}` : uniqueHitKey(hit);
				if (seen.has(key)) return false;
				seen.add(key);
				return true;
			});
	});
	const visibleHits = $derived(search.resultExpanded ? uniqueHits : uniqueHits.slice(0, 5));
	const trackResult = controller.observeSearch(() => 'archive', () => true, () => visibleHits.length > 0 || synopsisMatches.length > 0);
	const resultGroups = $derived.by(() => {
		const groups: SearchHit[][] = [];
		const lastGroupForReport = new Map<string, SearchHit[]>();
		for (const [index, hit] of visibleHits.entries()) {
			const previous = lastGroupForReport.get(hit.reportSlug);
			if (index >= 3 && previous) {
				previous.push(hit);
			} else {
				const group = [hit];
				groups.push(group);
				lastGroupForReport.set(hit.reportSlug, group);
			}
		}
		return groups;
	});
	const exactQuery = $derived(normalizeName(search.resultQuery));
	const synopsisMatches = $derived.by(() => {
		if (!exactQuery || !openOnly || (view.zone && !recordingsOnly)) return [];
		const matches = exactSynopsisMatches(search.resultQuery, discoverableSlugs, lock.unlocked);
		if (!filtersActive || !matches.length) return matches;
		const selected = search.selections.collections;
		const filtered = new Set(archiveCollections
			.filter(c => (!selected.length || selected.includes(c.slug)) && canEnterCollection(c, lock.unlocked))
			.flatMap(c => collectionReportsMatchingFacets(c, matchingSelections)));
		return matches.filter(match => filtered.has(match.slug));
	});
	let synopsisBlock = $state<HTMLDivElement>();
	const namedCollection = $derived(exactQuery && filteredCollections.find(c => normalizeName(c.title) === exactQuery));
	const namedAuthor = $derived.by(() => {
		if (!exactQuery) return;
		const candidates = facetOptions('authors').filter(option => option.count > 0).map(option => option.value).filter(author => {
			const name = normalizeName(author);
			return name === exactQuery || name.split(' ').at(-1) === exactQuery;
		});
		return candidates.length === 1 ? candidates[0] : undefined;
	});
	function authorCatalogUrl(name: string) {
		const url = writeSearchState(page.url, '', { ...search.selections, authors: [name] }, false);
		url.searchParams.delete('view');
		return url.pathname + url.search;
	}
	function resultId(key: string) { return 'archive-hit-' + encodeURIComponent(key); }

	const resultsHeading = $derived.by(() => {
		if (synopsisMatches.length) return 'Другие совпадения в доступных видео';
		if (search.matchKind === 'prefix') return `Совпадения по началу слова ${searchAreaLabel}`;
		if (search.matchKind === 'correction') return `Возможные совпадения ${searchAreaLabel}`;
		if (search.matchKind === 'semantic') return `Связанные по смыслу ${searchAreaLabel}`;
		return 'Результаты';
	});
	const statusText = $derived(
		search.loading
			? 'Ищем'
			: search.error
				? 'Поиск временно недоступен'
				: hasSearchQuery(search.query)
					? synopsisMatches.length ? 'Есть точное совпадение по названию. Пересказ открыт.' : search.pending ? 'Ищем также в расшифровках' : `${search.total} ${countLabel}`
					: ''
	);

	function handleWindowKeydown(event: KeyboardEvent) {
		// Быстрый фокус в поиск: «/» или Cmd/Ctrl-K, если фокус не в поле ввода.
		const target = event.target as HTMLElement | null;
		const typing = target?.closest('input, textarea, [contenteditable="true"]');
		const shortcut =
			(event.key === '/' && !typing) ||
			((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k');
		if (!shortcut && resultList?.contains(target) && target?.matches('a[data-action]')) {
			if (event.key === 'Escape') {
				event.preventDefault();
				inputEl?.focus();
			} else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
				const titles = [...resultList.querySelectorAll<HTMLAnchorElement>('a[data-action="title"]')].filter(link => link.getClientRects().length);
				const index = titles.findIndex(link => link.closest('li') === target.closest('li'));
				const next = index + (event.key === 'ArrowDown' ? 1 : -1);
				if (index >= 0 && (titles[next] || next < 0)) {
					event.preventDefault();
					(titles[next] ?? inputEl)?.focus();
				}
			}
		}
		if (shortcut) {
			event.preventDefault();
			inputEl?.focus();
			inputEl?.select();
		}
	}

	function onSearchKeydown(event: KeyboardEvent) {
		if (event.isComposing || !hasSearchQuery(search.query)) return;
		if (event.key === 'Enter') {
			event.preventDefault();
			if (synopsisMatches.length) synopsisBlock?.querySelector('a')?.focus();
			else if (resultsTitle) {
				const bounds = resultsTitle.getBoundingClientRect();
				const dockBottom = inputEl?.closest('.search-dock')?.getBoundingClientRect().bottom ?? 0;
				resultsTitle.focus({ preventScroll: bounds.top >= dockBottom && bounds.bottom <= window.innerHeight });
			}
		} else if (event.key === 'ArrowDown' && !search.loading) {
			const link = synopsisBlock?.querySelector('a') ?? resultList?.querySelector<HTMLAnchorElement>('a[data-action="title"]');
			if (link) { event.preventDefault(); link.focus(); }
		}
	}

	function facetOptions(key: (typeof facetKeys)[number]) {
		const matches = new Map<string, Set<string>>();
		for (const value of search.selections[key]) matches.set(value, new Set());
		for (const collection of catalogCollections) {
			for (const slug of visibleItems(collection)) {
				for (const raw of collectionReportFacets(collection, slug)[key] ?? []) {
					const value = facetName(raw);
					const slugs = matches.get(value) ?? new Set<string>();
					slugs.add(slug);
					matches.set(value, slugs);
				}
			}
		}
		return [...matches].sort(([a], [b]) => a.localeCompare(b, 'ru'))
			.map(([value, slugs]) => ({ value, label: value, count: slugs.size }));
	}

	function resultIsLocked(hit: SearchHit): boolean {
		return isReportLocked(hit.reportSlug, lock.unlocked);
	}

	function resultHref(hit: SearchHit, seek = false): string {
		const [pathname, hash] = hit.href.split('#');
		const params = new URLSearchParams({ q: search.query.trim() });
		if (communityArchive) params.set('archiveSearch', page.url.search.slice(1));
		if (seek && hit.start != null) params.set('t', String(hit.start));
		return `${base}${pathname}?${params.toString()}${hash ? `#${hash}` : ''}`;
	}

	function openResult(event: MouseEvent, hit: SearchHit, seek: boolean) {
		if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
		event.preventDefault();
		const action = (event.currentTarget as HTMLElement).dataset.action;
		if (action) {
			try { sessionStorage.setItem(focusKey(page.url), JSON.stringify({ key: uniqueHitKey(hit), action })); } catch { /* optional storage */ }
		}
		void goto(resultHref(hit, seek));
	}

</script>

<svelte:window onkeydown={handleWindowKeydown} />

{#if !communityArchive}
	<section class="search-stage" aria-labelledby="archive-search-title">
		<div class="container search-stage-inner">
			<nav class="catalog-navigation" aria-label="Раздел каталога">
				<a href="{base}/" aria-current={!archived ? 'page' : undefined}>Каталог</a>
				<a href="{base}/archive/" aria-current={archived ? 'page' : undefined}>Архив</a>
				<a href="{base}/stats/">Статистика</a>
			</nav>
			<div class="home-intro" class:illustrated={!archived}>
				<h1 id="archive-search-title">{archived ? 'Поиск по архиву' : 'Поиск по каталогу'}</h1>
				{#if !archived}<WeaponDrawing weapon="sabre-and-longsword" />{/if}
			</div>
		</div>
	</section>
{/if}
{#snippet filterGroupsControl()}
	<SearchFilters bind:this={filterControls} inline={!communityArchive} sidebar={communityArchive} additionalSelectedCount={Number(activeSearchView)} groups={filterGroups} selections={search.selections} onToggle={controller.toggleFilter} onClear={communityArchive ? clearArchiveFilters : controller.clearFilters}>
					{#if hasSearchQuery(search.query)}
						<StatisticsSelect inlineFilter label="Где искать" items={[...views]} bind:value={() => view.value, switchView} />
					{/if}
				</SearchFilters>
{/snippet}
{#snippet illustration(right = false)}
	<picture class={right ? 'scroll-right' : 'catalog-banner'}>
		<img src={banner.src} srcset={banner.srcset} sizes={banner.sizes} width={banner.width} height={banner.height} alt={right ? '' : banner.alt} fetchpriority="high" />
	</picture>
{/snippet}
{#snippet searchDock()}
	<div class="container search-dock" class:community-dock={communityArchive} class:fetching={search.loading} class:pinned={hasSearchQuery(search.query)}>
		<div class="search-field" role="search" onpointerenter={controller.preload}>
			<MagnifyingGlass size={30} weight="thin" aria-hidden="true" />
			<Input type="search" aria-label={communityArchive || archived ? 'Поиск по архиву' : 'Поиск по каталогу'} bind:value={() => search.query, editQuery} onfocus={controller.preload} onkeydown={onSearchKeydown} placeholder={communityArchive ? archiveSearchHint : 'Например: подготовка атаки'} autocomplete="off" spellcheck="false">
				{#snippet render({ props })}
					<input {...props} aria-keyshortcuts="/" bind:this={inputEl} enterkeyhint="search" aria-controls={showResults ? 'archive-search-results' : undefined} />
				{/snippet}
			</Input>
			{#if communityArchive}
				<span class="mobile-search-hint" aria-hidden="true">{scrollSearch ? compactSearchHint : archiveSearchHint}</span>
				{#if !search.query}<kbd aria-hidden="true">/</kbd>{/if}
			{/if}

			{#if !communityArchive}
			<button bind:this={mobileFiltersButton} class="mobile-filters" type="button" aria-expanded={filtersOpen} aria-controls="archive-filter-options" onclick={() => filtersOpen = !filtersOpen}>Фильтры{!filtersOpen && activeFilterCount ? ` (${activeFilterCount})` : ''}</button>
			<div class="inline-filters" id="archive-filter-options" class:opened={filtersOpen}>
				{@render filterGroupsControl()}
			</div>
			{/if}
		</div>
		<p class="sr-only" role="status" aria-live="polite">{statusText}</p>
	</div>
{/snippet}
<div class="catalog-body" class:scroll-layout={scrollSearch} data-scroll={scrollSearch ? banner.id : undefined}>
{#if scrollSearch}
	<div class="scroll-art">
		{@render illustration()}
		{@render illustration(true)}
	</div>
	{@render searchDock()}
{/if}
<div class:library={communityArchive} class="library-shell">
	{#if communityArchive}
		<LibraryFilters value={mode} bind:open={filtersOpen} bind:toggleButton={mobileFiltersButton}>
			{@render filterGroupsControl()}
		</LibraryFilters>
	{/if}
	<div class="library-content">
		{#if !scrollSearch}{@render searchDock()}{/if}
{#if (activeFilterCount || activeSearchView) && (!communityArchive || (narrowRail.current && !filtersOpen))}
	<div class="container selected-filters">
		{#if activeSearchView}
			<button class="clear-filters" aria-label={'Сбросить область поиска: ' + view.label} onclick={() => { switchView(''); inputEl?.focus(); }}>{view.label} ×</button>
		{/if}
		<SearchFilterChips filters={activeSearchFilters(filterGroups, search.selections)} onRemove={controller.toggleFilter} onEmpty={(groupId) => { if (!filtersOpen && mobileFiltersButton?.getClientRects().length) mobileFiltersButton.focus(); else filterControls?.focusGroup(groupId); }} />
		{#if activeFilterCount + Number(activeSearchView) > 1}<Button type="button" onclick={() => { clearArchiveFilters(); inputEl?.focus({ preventScroll: true }); }}>
			{#snippet render({ props })}
				<button {...props} class="clear-filters">Снять все</button>
			{/snippet}
		</Button>{/if}
	</div>
{/if}


{#if showResults}
	<section class="container results" id="archive-search-results" aria-busy={search.loading}>
		<div class="results-layout">
		<div class="results-main" inert={search.loading && !!search.resultQuery}>
		{#if synopsisMatches.length}<div bind:this={synopsisBlock}><ExactSynopsisMatches matches={synopsisMatches} onRead={() => trackResult('report')} /></div>{/if}
		{#if !synopsisMatches.length || search.total > 0}<div class="section-title search-results-heading">
			<h2 bind:this={resultsTitle} tabindex="-1">{resultsHeading}</h2>
			<div class="results-tools">
				{#if search.pending}
					<span class="pending" aria-hidden="true">Ищем также в расшифровках…</span>
				{:else if search.loading && !search.total}
					<span class="label waiting" aria-hidden="true">Ищем…</span>
				{:else if search.total > 0}
					<span class="label">{visibleHits.length < search.total ? `${visibleHits.length} из ${search.total}` : `${search.total} ${countLabel}`}</span>
				{/if}
			</div>
		</div>{/if}
		{#if namedCollection || namedAuthor}
			<nav class="named-results" aria-label="Совпадение по названию или автору">
				{#if namedCollection}<a href="{base}/collections/{namedCollection.slug}/{collectionQuery(namedCollection)}">Коллекция «{namedCollection.title}»</a>{/if}
				{#if namedAuthor}<a href={authorCatalogUrl(namedAuthor)}>Автор · {namedAuthor}</a>{/if}
			</nav>
		{/if}
		{#if search.transcriptsFailed}<p class="search-note" role="status">Не удалось проверить расшифровки. <button class="correction" onclick={controller.retryTranscripts}>Повторить загрузку</button></p>{/if}
		{#if !synopsisMatches.length && search.correctedQuery && !search.error}
			<p class="search-note">Возможно, вы имели в виду <Button onclick={applyCorrection}>
				{#snippet render({ props })}
					<button {...props} class="correction">{search.correctedQuery}</button>
				{/snippet}
			</Button>?</p>
		{/if}
		{#if search.error}
			<div class="search-error" role="alert">
				<p>Поиск временно недоступен.</p>
				<Button type="button" onclick={controller.retry}>
					{#snippet render({ props })}
						<button {...props}>Повторить</button>
					{/snippet}
				</Button>
			</div>
		{:else if search.resultQuery && !search.pending && !search.transcriptsFailed && visibleHits.length === 0 && !synopsisMatches.length}
			<div class="empty" class:archive-reader={communityArchive && !filtersActive && !view.zone}>
				{#if filtersActive || view.zone}
					<p>По запросу «{search.resultQuery}» нет совпадений {view.zone ? 'в разделе «' + view.label + '»' : ''}{filtersActive ? ' с фильтрами «' + selectedNames + '»' : ''}.</p>
					{#if view.zone}<button type="button" onclick={() => switchView('')}>Искать везде</button>{/if}
					{#if filtersActive}<button type="button" onclick={controller.clearFilters}>Сбросить фильтры</button>{/if}
				{:else}
					<p>Ничего не найдено по запросу «{search.resultQuery}». Попробуйте более короткий запрос или другое название.</p>
					<button type="button" onclick={() => { inputEl?.focus(); inputEl?.select(); }}>Изменить запрос</button>
					<button type="button" onclick={clearSearch}>Очистить поиск</button>
				{/if}
			</div>
		{:else}
			{#snippet resultItem(hit: SearchHit, repeated = false)}
				<SearchResultItem id={resultId(uniqueHitKey(hit))} {hit} query={search.resultQuery} scope={search.scope} layout="archive"
					showReportTitle={!repeated} locked={resultIsLocked(hit)} onTrack={trackResult}
					hrefFor={resultHref} onOpen={openResult} />
			{/snippet}
			<ol bind:this={resultList} class="result-list">
				{#each resultGroups as group (uniqueHitKey(group[0]))}
					{@render resultItem(group[0])}
					{#if group.length > 1}
						<li class="other-matches">
							<details>
								<summary>Ещё {group.length - 1} {russianPlural(group.length - 1, ['совпадение', 'совпадения', 'совпадений'])} в этой записи</summary>
								<ol aria-label={'Другие совпадения · ' + group[0].reportTitle}>
									{#each group.slice(1) as hit (uniqueHitKey(hit))}{@render resultItem(hit, true)}{/each}
								</ol>
							</details>
						</li>
					{/if}
				{/each}
			</ol>
			{#if search.total > 5}
				<Button type="button" aria-expanded={search.resultExpanded} onclick={controller.toggleExpanded}>
					{#snippet render({ props })}
						<button {...props} class="show-all" class:expanded={search.resultExpanded}>
					<span>{search.resultExpanded ? `Свернуть до 5 ${recordingsOnly ? 'записей' : 'совпадений'}` : `Показать ещё ${search.total - visibleHits.length}`}</span>
					<CaretDown size={17} weight="bold" aria-hidden="true" />
				</button>
					{/snippet}
				</Button>
			{/if}
		{/if}
		</div>
		</div>
	</section>
{/if}

{#if !communityArchive || !showResults}
<section class="container catalog" inert={communityArchive && hasSearchQuery(search.query)} aria-labelledby="collection-title">
	<div class="section-title">
		{#if communityArchive}
			<h2 class="sr-only" id="collection-title">{showEntries ? (openOnly ? 'Доступные мне записи' : mode === 'locked' ? 'Записи по ключу' : 'Все записи') : 'Коллекции'}</h2>
			<div class="library-count" role="status">{listCount} {showEntries
				? russianPlural(listCount, ['запись', 'записи', 'записей'])
				: russianPlural(listCount, ['коллекция', 'коллекции', 'коллекций'])}</div>
			{#if listCount > 1}<div class="catalog-sort"><StatisticsSelect label={showEntries ? 'Сортировка записей' : 'Сортировка коллекций'} items={sortOptions} bind:value={() => catalogSort, changeCatalogSort} /></div>{/if}
		{:else}
			<h2 id="collection-title">{hasSearchQuery(search.query) ? 'Все коллекции' : archived ? 'Коллекции архива' : 'Коллекции'}</h2>
		{/if}
	</div>

	{#if communityArchive && catalogSort === 'popular' && !visits}
		<p role="status">{#if statsFailed}Статистика недоступна. <button type="button" onclick={() => retry++}>Повторить</button>{:else}Загружаем просмотры…{/if}</p>
	{/if}
	{#if showEntries}
		<ul class="all-entries">
			{#each visibleEntries as { report, collection, title, byline, poster, fallback, description, locked, timestamp }, index (report.slug)}
				{@const recordingHref = `${base}/reports/${report.slug}/?${new URLSearchParams({ from: collection.slug, recordList: page.url.search.slice(1) })}`}
				<li class="record-row">
					<a class="record-link" data-sveltekit-reload id={'entry-' + report.slug} aria-labelledby={'title-' + report.slug} onclick={(event) => rememberEntry(event, report.slug)} href={recordingHref}>
						<span class="record-cover">
							{#if poster}<img src={poster} alt="" width="480" height="270" loading={index === 0 ? 'eager' : 'lazy'} decoding="async" onerror={(event) => {
								if (fallback && event.currentTarget.getAttribute('src') !== fallback) event.currentTarget.setAttribute('src', fallback);
								else event.currentTarget.setAttribute('hidden', '');
							}} />{/if}
							{#if report.duration}<span class="record-duration">{formatDuration(report.duration)}</span>{/if}
						</span>
						<span class="entry-title" id={'title-' + report.slug}><WeaponIcon name={recordingSubject(report.slug, collection)} size="title" tooltip />{title}</span>
						<span class="record-byline">{byline}</span>
						{#if description}<span class="record-description">{description}</span>{/if}
					</a>
					<div class="record-footer">
						{#if timestamp}<time datetime={report.addedAt}>{addedDate.format(timestamp)}</time>{:else}<span>Дата неизвестна</span>{/if}
						{#if locked}
							<a class="synopsis-link" data-sveltekit-reload href={recordingHref + '#public-synopsis'} onclick={(event) => rememberEntry(event, report.slug)} aria-describedby={'title-' + report.slug}>Читать пересказ</a>
							<a class="row-key" data-sveltekit-reload href={recordingHref + '#recording-access'} onclick={(event) => rememberEntry(event, report.slug)} aria-label={'Ввести ключ · ' + report.title}><LockSimple size={16} aria-hidden="true" /> Ввести ключ</a>
						{/if}
					</div>
				</li>
			{:else}
				<li class="empty">{mode === 'locked' && !filtersActive ? 'Сейчас нет записей, для которых вам нужен ключ.' : 'Нет записей с таким сочетанием фильтров.'}
					{#if mode !== 'all'}
						{@const count = matchesWithAnyAccess()}
						{#if count}
							<a class="access-recovery" href={accessHref(writeSearchState(page.url, search.query, search.selections, false).searchParams, 'all')}>Показать {count} {russianPlural(count, ['запись', 'записи', 'записей'])} с любым доступом</a>
						{/if}
					{/if}
				</li>
			{/each}
		</ul>
		{#if catalogEntries.length > visibleEntries.length}
			{@const rest = catalogEntries.length - visibleEntries.length}
			<button type="button" class="show-all entries-more" onclick={showMoreEntries}>
				<span>Показать ещё {Math.min(ENTRY_STEP, rest)} из {rest}</span>
				<CaretDown size={17} weight="bold" aria-hidden="true" />
			</button>
		{/if}
	{:else if filteredCollections.length === 0}
		<p class="empty">{filtersActive ? 'Нет коллекций с таким сочетанием фильтров.' : mode === 'locked' ? 'Сейчас нет коллекций с записями по ключу.' : archived ? 'Архивных коллекций пока нет.' : 'Коллекций пока нет.'}</p>
	{:else if communityArchive}
		<div class="catalog-grid">
			{#each sortedCollections as collection (collection.slug)}
				<CollectionCard {collection} lockedOnly={mode === 'locked'} accessQuery={collectionQuery(collection)} sortNote={sortNote(collection)} />
			{/each}
			{#each restricted as collection (collection.slug)}
				<CollectionCard {collection} lockedOnly={mode === 'locked'} accessQuery={collectionQuery(collection)} onUnlock={() => keyDialog?.open(collection)} />
			{/each}
		</div>
		{#if lockedRecordings.length}
			<div class="restricted">
				<h2 id="individual-seminars">Отдельные семинары и лекции</h2>
					<div class="record-grid" id="seminar-grid" bind:clientWidth={seminarGridWidth}>
						{#each visibleSeminars as [slug, title], index (slug)}
							{@const report = getReportSummary(slug)}
							{@const owners = collectionsForReport(slug)}
							{@const byline = creditLine(recordingCredits(slug, owners))}
							{#if report && owners.length}
								<div class="seminar-card"><ReportCard report={{...report, title}} index={index + 1} collectionSlug={owners[0].slug} {byline} /></div>
							{/if}
						{/each}
					</div>
					{#if !filtersActive && lockedRecordings.length > seminarsPerRow}
						<Button aria-controls="seminar-grid" aria-expanded={seminarsExpanded} onclick={() => seminarsExpanded = !seminarsExpanded}>
							{#snippet render({ props })}
								<button {...props} class="more-seminars">{seminarsExpanded ? 'Свернуть' : 'Показать все'} <span>{lockedRecordings.length}</span></button>
							{/snippet}
						</Button>
					{/if}
			</div>
		{/if}
		<ArchiveKeyDialog bind:this={keyDialog} />
	{:else}
		{#each catalog.groups as group (group.id)}
			<section class="collection-group" aria-labelledby={`catalog-group-${group.id}`}>
				<div class="collection-group__head">
					<div>
						<p class="label">{group.label}</p>
						<h3 id={`catalog-group-${group.id}`}>{group.title}</h3>
					</div>
					{#if group.description}<p>{group.description}</p>{/if}
				</div>
				<div class="catalog-grid">
					{#each group.collections as collection (collection.slug)}
						<CollectionCard {collection} />
					{/each}
				</div>
			</section>
		{/each}
		{#if catalog.standalone.length}
			<div class="catalog-grid">
				{#each catalog.standalone as collection (collection.slug)}
					<CollectionCard {collection} />
				{/each}
			</div>
		{/if}
	{/if}
</section>
{/if}

</div>
</div>
</div>
<style>
	kbd { display: none; }
	@media (min-width: 961px) and (pointer: fine) {
		.search-field:not(:focus-within) kbd {
			display: inline-block;
			padding: 2px 8px;
			border: 1px solid var(--line-strong);
			color: var(--ink-soft);
			font: 14px/1.25 var(--font-ui);
			pointer-events: none;
		}
	}

	.access-recovery { display: block; width: fit-content; padding-block: 8px; color: var(--accent-ink); text-decoration: underline; }
	.seminar-card { min-width: 0; }
	.catalog-sort { max-width: 100%; font: 14px/1.4 var(--font-ui); }
	.catalog-sort :global(.stats-select) {
		gap: 6px;
		padding-inline: 6px;
		border-color: transparent;
		background: transparent;
		color: var(--ink-soft);
		cursor: pointer;
	}
	@media (max-width: 360px) {
		.catalog-sort :global(.stats-select) { padding-inline: 2px; }
	}
	.catalog-sort :global(.stats-select:hover),
	.catalog-sort :global(.stats-select[aria-expanded='true']) { color: var(--accent-ink); background: var(--surface); }
	.catalog-sort :global(.stats-select:focus-visible) { outline: 2px solid var(--accent); outline-offset: 1px; }
	.catalog-sort :global(.stats-select > span[aria-hidden]) {
		width: 6px;
		height: 6px;
		margin: -3px 3px 0;
		border-right: 1px solid currentColor;
		border-bottom: 1px solid currentColor;
		font-size: 0;
		transform: rotate(45deg);
	}
	.catalog > .section-title { flex-wrap: wrap; gap: 4px 12px; align-items: center; }
	@media (max-width: 550px) {
		.catalog > .section-title { flex-direction: column; align-items: flex-start; }
	}

	@media (max-width: 360px) {
		.inline-filters { margin-inline: -9px; }
	}
	.correction { font: inherit; color: var(--accent-ink); text-decoration: underline; background: transparent; border: 0; cursor: pointer; }
	.home-intro.illustrated { display: grid; grid-template-columns: minmax(0, 1fr) clamp(160px, 24vw, 230px); align-items: center; gap: 24px; }
	@media (max-width: 600px) {
		.home-intro.illustrated { grid-template-columns: minmax(0, 1fr) 42%; gap: 8px; }
	}
	.restricted { margin-top: clamp(44px, 6vw, 80px); border-top: 1px solid var(--line-strong); padding-top: 28px; }
	.restricted h2 { margin: 0 0 14px; font: 500 clamp(24px, 2.6vw, 34px)/1.12 var(--font-display); }
	.more-seminars { margin: 18px auto 0; display: flex; align-items: center; gap: 8px; padding: 10px 18px; border: 1px solid currentColor; border-radius: 8px; background: transparent; color: inherit; font: inherit; cursor: pointer; }
	.more-seminars span { opacity: .7; font-size: .85em; }
	.record-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 210px), 1fr)); gap: 22px; }
	.empty button { min-height: 44px; margin: 8px 12px 0 0; padding: 8px 12px; background: transparent; border: 1px solid var(--line-strong); border-radius: var(--radius); color: var(--accent-ink); font: var(--text-control)/1.4 var(--font-ui); cursor: pointer; }
	.empty button:focus-visible { outline: 3px solid var(--focus); outline-offset: 3px; }
	.catalog-navigation { display: flex; gap: 24px; margin-bottom: 24px; }
	.catalog-navigation a { padding: 8px 0; color: var(--ink-soft); }
	.catalog-navigation a[aria-current="page"] { color: var(--accent); border-bottom: 1px solid currentColor; }
	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		padding: 0;
		margin: -1px;
		overflow: hidden;
		clip: rect(0, 0, 0, 0);
		white-space: nowrap;
		border: 0;
	}

	.search-stage {
		margin-top: 8px;
	}

	.search-stage-inner {
		padding-top: clamp(28px, 5vw, 64px);
		padding-bottom: clamp(28px, 4vw, 48px);
		background: var(--paper);
		border-radius: var(--radius);
	}

	h1 {
		font-size: clamp(32px, 5vw, 48px);
		line-height: 1.15;
		margin-bottom: 28px;
	}

	.search-field {
		display: grid;
		grid-template-columns: auto minmax(220px, 1fr) minmax(0, auto);
		align-items: center;
		gap: 16px;
		min-height: 66px;
		padding: 0 20px;
		border: 1px solid var(--ink-faint);
		border-radius: var(--radius);
		background: var(--surface);
		color: var(--ink);
		transition: border-color 0.2s ease, box-shadow 0.2s ease;
	}

	/* A solid ring: the old 10% tint changed the edge by only 1.5:1 against the resting border. */
	.search-field:focus-within {
		border-color: var(--accent);
		box-shadow: 0 0 0 2px var(--accent);
	}

	.search-field input {
		width: 100%;
		border: 0;
		outline: 0;
		background: transparent;
		font: inherit;
		font-size: clamp(18px, 2vw, 24px);
		color: var(--ink);
	}

	.search-field input::placeholder {
		color: var(--ink-faint);
		opacity: 1;
	}
	.inline-filters { min-width: 0; max-width: 440px; padding-block: 6px; }
	.selected-filters { display: flex; align-items: center; flex-wrap: wrap; gap: 8px 16px; margin-top: 10px; }
	.clear-filters { flex: none; min-height: var(--hit); padding: 0 4px; border: 0; background: transparent; color: var(--ink-soft); font: var(--text-label)/1.4 var(--font-ui); cursor: pointer; }
	.clear-filters:hover { color: var(--accent-ink); }
	.clear-filters:focus-visible { outline: 3px solid var(--focus); outline-offset: 3px; }
	@media (max-width: 960px) {
		.search-field { grid-template-columns: auto minmax(0, 1fr); }
		.inline-filters { grid-column: 1 / -1; max-width: none; border-top: 1px solid var(--line); }
		.search-field > input { min-height: 54px; }
	}



	.results,
	.catalog {
		padding-top: clamp(28px, 4vw, 52px);
	}

	.results-layout { display: block; }
	.results-main { min-width: 0; }
	.results[aria-busy='true'] .result-list { min-height: 18rem; }
	.search-note { margin: 0; padding: 13px 0; border-bottom: 1px solid var(--line); color: var(--ink-soft); font-size: 14px; }
	.search-error { display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 18px 0; color: var(--ink-soft); }
	.search-error p { margin: 0; }
	.search-error button { min-height: var(--hit); padding: 6px 12px; border: 1px solid var(--line-strong); border-radius: 999px; background: transparent; color: var(--accent); font: var(--text-control)/1.4 var(--font-ui); cursor: pointer; }
	.search-error button:hover, .search-error button:focus-visible { border-color: var(--accent); }

	.section-title {
		display: flex;
		align-items: baseline;
		gap: 18px;
		padding-bottom: 14px;
		border-bottom: 1px solid var(--line);
	}

	.section-title h2 {
		font-size: 22px;
		line-height: 1.2;
	}

	.results-tools { display: flex; align-items: center; gap: 14px; margin-left: auto; }
	.results-tools > span { flex: 0 0 auto; color: var(--ink-faint); white-space: nowrap; }

	.result-list {
		list-style: none;
		margin: 0;
		padding: 0;
	}

	.show-all {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 9px;
		width: 100%;
		min-height: 52px;
		margin-top: 18px;
		border: 1px solid var(--line-strong);
		border-radius: var(--radius);
		background: transparent;
		color: var(--accent);
		font: inherit;
		font-size: 16px;
		cursor: pointer;
		transition: border-color 0.2s ease, background 0.2s ease;
	}

	.show-all:hover,
	.show-all:focus-visible {
		border-color: var(--accent);
		background: color-mix(in srgb, var(--accent) 5%, transparent);
	}

	.show-all :global(svg) { transition: transform 0.2s ease; }
	.show-all.expanded :global(svg) { transform: rotate(180deg); }

	.archive-reader::before {
		content: '';
		display: block;
		width: 112px;
		aspect-ratio: 16 / 11;
		margin-bottom: 16px;
		background: url('/artwork/reader.webp') center / contain no-repeat;
	}

	.empty {
		margin: 0;
		padding: 24px 0;
		color: var(--ink-soft);
	}

	.catalog-grid {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		column-gap: clamp(32px, 5vw, 72px);
	}

	.collection-group {
		margin-bottom: 52px;
		padding: clamp(22px, 3vw, 34px);
		border: 1px solid var(--line-strong);
		border-radius: var(--radius);
		background: color-mix(in srgb, var(--paper-2) 64%, transparent);
	}

	.collection-group__head {
		display: flex;
		align-items: flex-end;
		justify-content: space-between;
		gap: 32px;
		padding-bottom: 16px;
		border-bottom: 1px solid var(--line-strong);
	}

	.collection-group__head .label {
		margin: 0 0 6px;
	}

	.collection-group__head h3 {
		font-size: clamp(30px, 4vw, 44px);
		line-height: 1.15;
	}

	.collection-group__head > p {
		max-width: 52ch;
		margin: 0;
		color: var(--ink-soft);
		font-size: 15px;
		line-height: 1.5;
	}

	@media (max-width: 760px) {
		.search-stage {
			margin-top: 0;
		}

		.search-stage-inner {
			border-radius: 0;
		}

		h1 {
			margin-bottom: 20px;
		}

		.search-field {
			min-height: 58px;
			gap: 10px;
			padding: 0 14px;
		}

		.search-field input {
			font-size: 17px;
		}

		.catalog-grid {
			grid-template-columns: minmax(0, 1fr);
		}

		.collection-group {
			margin-bottom: 36px;
			padding: 20px 16px;
		}

		.collection-group__head {
			align-items: flex-start;
			flex-direction: column;
			gap: 10px;
		}

	}

	@media (max-width: 960px) {
		.results-tools { gap: 9px; }
	}

	.home-intro h1 { margin: 0; }
	.search-field { border-color: var(--edge); }
	.search-dock { position: relative; z-index: 5; background: var(--paper); }
	.search-dock.pinned { position: sticky; top: var(--masthead-offset, 0px); transition: top .2s ease; }
	.search-stage-inner { padding-bottom: clamp(18px, 2vw, 28px); }
	.search-field { row-gap: 0; grid-template-rows: minmax(54px, auto); }
	@media (max-width: 760px) {
		.results { overflow-anchor: none; }

	}
	.mobile-filters { display: none; }
	.results { padding-top: clamp(16px, 2vw, 28px); }
	.results-main { max-width: 58rem; }
	.search-results-heading { align-items: center; }
	.results-tools > span { white-space: normal; text-align: right; color: var(--ink-soft); line-height: 20px; }
	.search-dock.fetching .search-field { position: relative; }
	.search-dock.fetching .search-field::after {
		content: '';
		position: absolute;
		bottom: 3px;
		inset-inline: 5px;
		height: 2px;
		background: var(--accent);
		animation: search-delay .35s step-end;
	}
	.waiting { animation: search-delay .3s step-end; }
	@keyframes search-delay { from { visibility: hidden; } to { visibility: visible; } }
	.results-tools .pending { font: 13px/20px var(--font-ui); }
	.library:has(.search-dock.pinned), .scroll-layout .library:has(.results) { min-height: 100dvh; }
	.search-results-heading h2:focus-visible { outline: 2px solid var(--focus); outline-offset: 4px; }
	.search-results-heading h2 { scroll-margin-block-start: 6rem; }
	.other-matches { margin: 0; border-bottom: 1px solid var(--line); }
	.other-matches summary, .named-results a { min-height: var(--hit); align-content: center; font: var(--text-control)/1.4 var(--font-ui); color: var(--accent-ink); cursor: pointer; }
	.other-matches ol { list-style: none; margin: 0 0 8px; padding-inline-start: 16px; border-inline-start: 2px solid var(--line); }
	.named-results { display: flex; flex-wrap: wrap; gap: 0 16px; border-bottom: 1px solid var(--line); }
	.named-results a { display: inline-flex; align-items: center; text-decoration: underline; text-underline-offset: 3px; }
	@media (max-width: 600px) {
		.search-dock .search-field { grid-template-columns: auto minmax(0, 1fr) auto; gap: 0 6px; padding-inline: 10px; }
		.search-field > :global(svg) { width: 21px; }
		.search-dock .mobile-filters { display: block; min-height: var(--hit); padding: 0 6px; border: 0; background: transparent; color: var(--accent-ink); font: var(--text-control)/1.4 var(--font-ui); cursor: pointer; }
		.search-dock .inline-filters { display: none; margin: 0; }
		.search-dock .inline-filters.opened { display: block; }
		.search-results-heading { flex-wrap: wrap; gap: 2px 12px; padding-bottom: 8px; }
		.search-results-heading h2 { font-size: 20px; }
		.results-tools { margin-left: 0; flex-basis: 100%; min-height: 20px; }
	}
	.community-dock { padding-top: 12px; }
	.community-dock .search-field { grid-template-columns: auto minmax(0, 1fr) auto; min-height: 54px; }
	.community-dock .mobile-filters { grid-column: 3; grid-row: 1; display: block; min-height: var(--hit); padding: 0 6px; border: 0; background: transparent; color: var(--accent-ink); font: var(--text-control)/1.4 var(--font-ui); cursor: pointer; }
	.community-dock .inline-filters { display: none; grid-column: 1 / -1; max-width: none; border-top: 1px solid var(--line); }
	.community-dock .inline-filters.opened { display: block; }
	.community-dock ~ .catalog { padding-top: 12px; }
	.community-dock.pinned { padding-top: 8px; }
	@media (max-width: 840px) {
		.catalog-body:not(.scroll-layout) .community-dock { padding-top: 8px; }
	}
	.mobile-search-hint { display: none; }
	@media (max-width: 460px) {
		.community-dock .search-field input, .mobile-search-hint { grid-area: 1 / 2; }
		.community-dock .search-field input::placeholder { color: transparent; }
		.search-field input:placeholder-shown + .mobile-search-hint {
			display: block;
			padding-inline: 2px;
			pointer-events: none;
			color: var(--ink-faint);
			font-size: 17px;
			line-height: 1.2;
		}
	}
	@media (max-width: 600px) {
		.community-dock { padding-top: 12px; }
	}

	.library-shell, .library-content { display: contents; }
	.library { display:grid; grid-template-columns: minmax(160px,200px) minmax(0,1fr); gap:32px; width:100%; max-width:var(--maxw); margin:auto; padding:20px var(--page-gutter); }
	.library .library-content { display:block; min-width:0; }
	.library-content > .container:where(.community-dock), .library .library-content > .container { width:100%; padding-inline:0; }
	.library .community-dock { padding-top:0; }
	.library-count { display:flex; align-items:center; min-height:var(--hit); font:600 15px/1.4 var(--font-ui); color:var(--ink); }
	.library .section-title:has(.catalog-sort) { display:flex; flex-direction:row; justify-content:flex-start; align-items:center; flex-wrap:wrap; }
	@media(max-width:840px) {
		.library { display:flex; flex-direction:column; gap:8px; padding-block:12px; }
		.library .library-content { display:contents; }
		.library .community-dock { order:-2; }
	}
</style>
