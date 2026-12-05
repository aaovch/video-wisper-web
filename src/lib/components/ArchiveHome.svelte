<script lang="ts">
	import { Input } from '@ui-sdk/svelte/input';
	import { Button } from '@ui-sdk/svelte/button';
	import WeaponDrawing from './WeaponDrawing.svelte';
	import ArchiveKeyDialog from '#lib/components/ArchiveKeyDialog.svelte';
	import { parseSnapshot, periodStart, periodVisits } from '#lib/analytics.ts';
	import { page } from '$app/state';
	import { accessibleRecordingCount } from '#lib/data/collections.ts';
	let keyDialog = $state<ArchiveKeyDialog>();
	import { communityArchive } from '#lib/site.ts';
	import SearchResultItem from '#lib/components/SearchResultItem.svelte';
	import { searchHitKey as uniqueHitKey } from '#lib/search-hit-key.ts';
	import { onMount, tick } from 'svelte';
	import { afterNavigate, goto } from '$app/navigation';
	import { createSearchController } from '#lib/search-controller.svelte.ts';
	import { writeSearchState } from '#lib/search-url-state.ts';
	import { hasSearchQuery } from '#lib/search-tokenizer.js';
	import { archiveBase } from '#lib/archive-base.ts';
	import StatisticsSelect from './StatisticsSelect.svelte';
	import ReportCard from './ReportCard.svelte';
	import CaretDown from 'phosphor-svelte/lib/CaretDown';
	import MagnifyingGlass from 'phosphor-svelte/lib/MagnifyingGlass';
	import { collectionReportFacets, collectionReportsMatchingFacets } from '#lib/collection-facets.ts';
	import { groupCatalogCollections } from '#lib/catalog-groups.ts';
	import CollectionCard from '#lib/components/CollectionCard.svelte';
	import SearchFilters from './SearchFilters.svelte';
	import SearchFilterChips from './SearchFilterChips.svelte';
	let filterControls = $state<SearchFilters>();
	import { russianPlural } from '#lib/utils.ts';
	import { collections, collectionsForReport, type Collection } from '#lib/data/collections.ts';
	import { lock } from '#lib/lock.svelte.ts';
	import type { SearchHit } from '#lib/search.ts';
	import {
		selectedFilterCount,
		activeSearchFilters,
		type SearchFilterGroup
	} from '#lib/search-filters.ts';
	import { readRecentReports } from '#lib/recent-reports.ts';
	import { getReportSummary } from '#lib/data/report-meta.ts';
	import {
		catalogReportSlugs,
		discoverableReportSlugs,
		isReportLocked,
		searchableReportSlugs,
		visibleSubset
	} from '#lib/search-visibility.ts';
	const base = archiveBase();

	let { archived = false }: { archived?: boolean } = $props();
	const catalogCollections = $derived(
		collections.filter(
			(collection) => collection.hema && !collection.catalogHidden && (communityArchive || Boolean(collection.archived) === archived)
		)
	);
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
	const view = $derived(views.find(option => option.value === page.url.searchParams.get('view')) ?? views[0]);
	const recordingsOnly = $derived(view.zone === 'reports');
	const controller = createSearchController({
		defaults: { authors: [], places: [], weapons: [], collections: [] },
		normalizeSelections: (values) => ({
			...values, weapons: [...new Set(values.weapons.map(facetName))],
			authors: [...new Set(values.authors.map(facetName))]
		}),
		scopes: () => [{ kind: 'archive', label: searchAreaLabel, reportSlugs: scopeSlugs, zones: view.zone ? [view.zone] : undefined }],
		limit: 30
	});
	const search = controller.state;
	function switchView(value: string) {
		const url = writeSearchState(page.url, search.query, search.selections, false);
		if (value) url.searchParams.set('view', value);
		else url.searchParams.delete('view');
		void goto(url, { replace: true, reset: false });
	}
	const countLabel = $derived(russianPlural(search.total, recordingsOnly
		? ['запись', 'записи', 'записей']
		: ['совпадение', 'совпадения', 'совпадений']));
	function applyCorrection() {
		if (!search.correctedQuery) return;
		search.query = search.correctedQuery;
		controller.edit();
		inputEl?.focus();
	}
	function clearArchiveFilters() {
		const url = writeSearchState(page.url, search.query, {}, false);
		url.searchParams.delete('view');
		void goto(url, { replace: true, reset: false });
	}
	function clearSearch() { controller.clear(); inputEl?.focus(); }

	let inputEl = $state<HTMLInputElement | null>(null);
	let filtersOpen = $state(false);
	let historyOpen = $state(false);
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
		if (page.url.searchParams.get('catalog') === 'records') {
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

	// «Недавно открывали» живёт только в localStorage — читаем после маунта, чтобы не ломать гидрацию.
	let recentSlugs = $state<string[]>([]);
	onMount(() => {
		recentSlugs = readRecentReports();
	});

	const filterGroups = $derived.by<SearchFilterGroup[]>(() => [
		{
			id: 'weapons',
			label: 'Оружие',
			options: facetOptions('weapons')
		},
		{
			id: 'authors',
			label: 'Автор',
			options: facetOptions('authors')
		},
		{
			id: 'places',
			label: 'Место',
			options: facetOptions('places')
		},

		{
			id: 'collections',
			label: 'Коллекция',
			options: catalogCollections.map((collection) => ({
				value: collection.slug,
				label: collection.title,
				count: new Set(collection.items).size
			}))
		}
	]);
	const activeFilterCount = $derived(selectedFilterCount(search.selections));
	const selectedNames = $derived(activeSearchFilters(filterGroups, search.selections).map(filter => filter.label).join(', '));

	const matchingSelections = $derived.by(() => {
		const expand = (values: string[]) => [...values, ...Object.keys(aliases).filter(alias => values.includes(aliases[alias]))];
		return { ...search.selections, weapons: expand(search.selections.weapons), authors: expand(search.selections.authors) };
	});
	const filteredCollections = $derived(
		catalogCollections.filter(
			(collection) =>
				collectionReportsMatchingFacets(collection, matchingSelections).length > 0 &&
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
	const sortOptions = [
		{ value: 'recent', label: 'Недавно пополнялись' },
		{ value: 'access', label: 'По доступности' },
		{ value: 'popular', label: 'Популярные за 30 дней' }
	];
	const catalogSort = $derived(sortOptions.find(option => option.value === page.url.searchParams.get('sort'))?.value ?? 'recent');
	const showEntries = $derived(communityArchive && page.url.searchParams.get('catalog') === 'records');
	function changeCatalogSort(value: string) {
		const url = new URL(page.url.href);
		if (value === 'recent') url.searchParams.delete('sort');
		else url.searchParams.set('sort', value);
		void goto(url, { reset: false });
	}
	let visits = $state<Map<string, number> | null>(null);
	let statsFailed = $state(false);
	let retry = $state(0);
	$effect(() => {
		if (catalogSort !== 'popular' || !communityArchive || showEntries) return;
		void retry;
		const request = new AbortController();
		visits = null;
		statsFailed = false;
		async function loadVisits() {
			try {
				const response = await fetch('/api/statistics', {
					cache: 'no-store', signal: AbortSignal.any([request.signal, AbortSignal.timeout(15000)])
				});
				if (!response.ok) throw new Error('Statistics unavailable');
				const snapshot = parseSnapshot(await response.json());
				const from = periodStart(snapshot.endDate, 30);
				if (!request.signal.aborted) visits = new Map(snapshot.rows.map(row => [row.slug, periodVisits(row, from, snapshot.endDate) ?? 0]));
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
		if (catalogSort === 'access' || (catalogSort === 'popular' && !visits)) return available;
		const score = (c: Collection) => catalogSort === 'recent'
			? (c.lastAddedAt ? Date.parse(c.lastAddedAt) : -1)
			: totals.get(c.slug) ?? -1;
		return [...available].sort((a, b) => score(b) - score(a));
	});
	const addedDate = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Qyzylorda' });
	function sortNote(collection: Collection) {
		if (catalogSort === 'recent') return collection.lastAddedAt ? 'Добавлена запись ' + addedDate.format(new Date(collection.lastAddedAt)) : 'Дата неизвестна';
		if (catalogSort === 'popular' && visits) {
			const n = totals.get(collection.slug);
			return n === undefined ? 'Нет статистики' : n + ' ' + russianPlural(n, ['просмотр', 'просмотра', 'просмотров']);
		}
	}
	const restricted = $derived(filteredCollections.filter(c => c.private && !privateRecordingCounts.get(c.slug)));
	const lockedRecordings = $derived.by(() => {
		const recordings = new Map<string, string>();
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
	const areaReportSlugs = $derived(communityArchive ? discoverableReportSlugs(lock.unlocked, searchArea) : catalogReportSlugs(searchArea));
	const visibleArchiveSlugs = $derived(searchableReportSlugs(lock.unlocked, searchArea));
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
			return report ? [{ report, collection, timestamp: Date.parse(report.addedAt ?? '') || 0 }] : [];
		}).sort((a, b) => b.timestamp - a.timestamp || a.report.title.localeCompare(b.report.title, 'ru'));
	});
	$effect(() => {
		const id = entryToFocus;
		if (!id || !catalogEntries.some(({ report }) => 'entry-' + report.slug === id)) return;
		void tick().then(() => {
			const link = document.getElementById(id);
			if (entryToFocus !== id || !link) return;
			entryToFocus = '';
			link.focus({ preventScroll: true });
			link.scrollIntoView({ block: 'nearest', behavior: 'instant' });
		});
	});
	const recentReports = $derived(
		recentSlugs
			.filter((slug) => visibleArchiveSlugs.includes(slug))
			.map((slug) => getReportSummary(slug))
			.filter((summary): summary is NonNullable<typeof summary> => Boolean(summary))
			.slice(0, 2)
	);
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
	const visibleHits = $derived(search.expanded ? uniqueHits : uniqueHits.slice(0, 5));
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
	const normalizeName = (name: string) => name.toLocaleLowerCase('ru').replaceAll('ё', 'е').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
	const exactQuery = $derived(normalizeName(search.query));
	const namedCollection = $derived(exactQuery && filteredCollections.find(c => normalizeName(c.title) === exactQuery));
	const namedAuthor = $derived.by(() => {
		if (!exactQuery) return;
		const candidates = uniqueFacet('authors').filter(author => {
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
					? search.pending ? 'Ищем также в расшифровках' : `${search.total} ${countLabel}`
					: ''
	);

	function uniqueFacet(key: 'authors' | 'places' | 'weapons'): string[] {
		return [
			...new Set(
				catalogCollections.flatMap((collection) => collection.facets?.[key] ?? []).filter(Boolean).map(facetName)
			)
		].sort((a, b) => a.localeCompare(b, 'ru'));
	}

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
			resultsTitle?.focus();
		} else if (event.key === 'ArrowDown' && !search.loading) {
			const link = resultList?.querySelector<HTMLAnchorElement>('a[data-action="title"]');
			if (link) { event.preventDefault(); link.focus(); }
		}
	}

	function facetOptions(key: 'authors' | 'places' | 'weapons') {
		return uniqueFacet(key).map((value) => ({
			value,
			label: value,
			count: new Set(
				catalogCollections.flatMap((collection) => collection.items.filter(slug => collectionReportFacets(collection, slug)[key]?.some(raw => facetName(raw) === value)))
			).size
		}));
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
<div class="container search-dock" class:community-dock={communityArchive} class:pinned={hasSearchQuery(search.query)}>
		<div class="search-field" role="search" onpointerenter={controller.preload}
			onfocusout={(event) => {
				const next = event.relatedTarget;
				if (!(next instanceof Element && event.currentTarget.contains(next) && next.closest('input[type="search"], .recent'))) historyOpen = false;
			}}>
			<MagnifyingGlass size={30} weight="thin" aria-hidden="true" />
			<Input type="search" aria-label={communityArchive || archived ? 'Поиск по архиву' : 'Поиск по каталогу'} bind:value={() => search.query, (query) => { search.query = query; controller.edit(); }} onfocus={() => { historyOpen = true; controller.preload(); }} onkeydown={onSearchKeydown} placeholder={communityArchive ? 'Поиск по архиву' : 'Например: подготовка атаки'} autocomplete="off" spellcheck="false">
				{#snippet render({ props })}
					<input {...props} bind:this={inputEl} enterkeyhint="search" aria-controls={hasSearchQuery(search.query) ? 'archive-search-results' : undefined} />
				{/snippet}
			</Input>
			{#if historyOpen && recentReports.length && !search.query.trim() && !filtersOpen}
				<nav class="recent" aria-label="Недавно открывали">
					<span class="label">Недавно открывали</span>
					<ul>
						{#each recentReports as recent (recent.slug)}
							<li><a href="{base}/reports/{recent.slug}/">{recent.title}</a></li>
						{/each}
					</ul>
				</nav>
			{/if}

			<button bind:this={mobileFiltersButton} class="mobile-filters" type="button" aria-expanded={filtersOpen} aria-controls="archive-filter-options" onclick={() => filtersOpen = !filtersOpen}>Фильтры{activeFilterCount ? ` (${activeFilterCount})` : ''}</button>
			<div class="inline-filters" id="archive-filter-options" class:opened={filtersOpen}>
				<SearchFilters bind:this={filterControls} inline groups={filterGroups} selections={search.selections} onToggle={controller.toggleFilter} onClear={controller.clearFilters}>
					{#if hasSearchQuery(search.query)}
						<StatisticsSelect inlineFilter label="Где искать" items={[...views]} bind:value={() => view.value, switchView} />
					{/if}
				</SearchFilters>
			</div>
		</div>
		<p class="sr-only" role="status" aria-live="polite">{statusText}</p>
</div>
{#if activeFilterCount || (hasSearchQuery(search.query) && view.value)}
	<div class="container selected-filters">
		{#if hasSearchQuery(search.query) && view.value}
			<button class="clear-filters" aria-label={'Сбросить область поиска: ' + view.label} onclick={() => { switchView(''); inputEl?.focus(); }}>{view.label} ×</button>
		{/if}
		<SearchFilterChips filters={activeSearchFilters(filterGroups, search.selections)} onRemove={controller.toggleFilter} onEmpty={(groupId) => { if (!filtersOpen && mobileFiltersButton?.getClientRects().length) mobileFiltersButton.focus(); else filterControls?.focusGroup(groupId); }} />
		{#if activeFilterCount}<Button type="button" onclick={() => { clearArchiveFilters(); inputEl?.focus({ preventScroll: true }); }}>
			{#snippet render({ props })}
				<button {...props} class="clear-filters">Снять все</button>
			{/snippet}
		</Button>{/if}
	</div>
{/if}


{#if hasSearchQuery(search.query)}
	<section class="container results" id="archive-search-results" aria-busy={search.loading}>
		<div class="results-layout">
		<div class="results-main">
		<div class="section-title search-results-heading">
			<h2 bind:this={resultsTitle} tabindex="-1">{resultsHeading}</h2>
			<div class="results-tools">
				{#if search.loading}<span class="label" aria-hidden="true">Ищем…</span>{:else if search.total > 0}<span class="label">{visibleHits.length < search.total ? `${visibleHits.length} из ${search.total}` : `${search.total} ${countLabel}`}</span>{/if}
			</div>
		</div>
		{#if namedCollection || namedAuthor}
			<nav class="named-results" aria-label="Совпадение по названию или автору">
				{#if namedCollection}<a href="{base}/collections/{namedCollection.slug}/">Коллекция «{namedCollection.title}»</a>{/if}
				{#if namedAuthor}<a href={authorCatalogUrl(namedAuthor)}>Автор · {namedAuthor}</a>{/if}
			</nav>
		{/if}
		{#if search.pending}<p class="search-note">Ищем также в расшифровках…</p>{/if}
		{#if search.transcriptsFailed}<p class="search-note" role="status">Не удалось проверить расшифровки. <button class="correction" onclick={controller.retryTranscripts}>Повторить загрузку</button></p>{/if}
		{#if search.correctedQuery && !search.loading && !search.error}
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
		{:else if !search.loading && !search.pending && !search.transcriptsFailed && visibleHits.length === 0}
			<div class="empty">
				{#if filtersActive || view.zone}
					<p>По запросу «{search.query.trim()}» нет совпадений {view.zone ? 'в разделе «' + view.label + '»' : ''}{filtersActive ? ' с фильтрами «' + selectedNames + '»' : ''}.</p>
					{#if view.zone}<button type="button" onclick={() => switchView('')}>Искать везде</button>{/if}
					{#if filtersActive}<button type="button" onclick={controller.clearFilters}>Сбросить фильтры</button>{/if}
				{:else}
					<p>Ничего не найдено по запросу «{search.query.trim()}». Попробуйте более короткий запрос или другое название.</p>
					<button type="button" onclick={() => { inputEl?.focus(); inputEl?.select(); }}>Изменить запрос</button>
					<button type="button" onclick={clearSearch}>Очистить поиск</button>
				{/if}
			</div>
		{:else}
			{#snippet resultItem(hit: SearchHit, repeated = false)}
				<SearchResultItem id={resultId(uniqueHitKey(hit))} {hit} query={search.query} scope={search.scope} layout="archive"
					showReportTitle={!repeated} locked={resultIsLocked(hit)}
					hrefFor={resultHref} onOpen={openResult} />
			{/snippet}
			<ol bind:this={resultList} class="result-list" inert={search.loading}>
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
				<Button type="button" aria-expanded={search.expanded} onclick={controller.toggleExpanded}>
					{#snippet render({ props })}
						<button {...props} class="show-all" class:expanded={search.expanded}>
					<span>{search.expanded ? `Свернуть до 5 ${recordingsOnly ? 'записей' : 'совпадений'}` : `Показать ещё ${search.total - visibleHits.length}`}</span>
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

{#if !communityArchive || !hasSearchQuery(search.query)}
<section class="container catalog" aria-labelledby="collection-title">
	<div class="section-title">
		{#if communityArchive}
			<h2 class="sr-only" id="collection-title">{showEntries ? 'Все записи' : 'Коллекции'}</h2>
			{#if showEntries}<span class="entry-order">Сначала новые</span>{:else}
			<div class="catalog-sort"><StatisticsSelect label="Сортировка коллекций" items={sortOptions} bind:value={() => catalogSort, changeCatalogSort} /></div>
			{/if}
		{:else}
			<h2 id="collection-title">{hasSearchQuery(search.query) ? 'Все коллекции' : archived ? 'Коллекции архива' : 'Коллекции'}</h2>
		{/if}
	</div>

	{#if communityArchive && !showEntries && catalogSort === 'popular' && !visits}
		<p role="status">{#if statsFailed}Статистика недоступна. <button type="button" onclick={() => retry++}>Повторить</button>{:else}Загружаем просмотры…{/if}</p>
	{/if}
	{#if showEntries}
		<ul class="all-entries">
			{#each catalogEntries as { report, collection, timestamp } (report.slug)}
				<li><a data-sveltekit-reload id={'entry-' + report.slug} onclick={(event) => rememberEntry(event, report.slug)} href={`${base}/reports/${report.slug}/?${new URLSearchParams({ from: collection.slug, recordList: page.url.search.slice(1) })}`}>
					<span class="entry-title">{report.title}</span>
					<span class="entry-info">{collection.title}{#if isReportLocked(report.slug, lock.unlocked)} · Видео по ключу{/if}</span>
					{#if timestamp}<time datetime={report.addedAt}>{addedDate.format(timestamp)}</time>{:else}<span class="entry-date">Дата неизвестна</span>{/if}
				</a></li>
			{:else}
				<li class="empty">Нет записей с таким сочетанием фильтров.</li>
			{/each}
		</ul>
	{:else if filteredCollections.length === 0}
		<p class="empty">{filtersActive ? 'Нет коллекций с таким сочетанием фильтров.' : archived ? 'Архивных коллекций пока нет.' : 'Коллекций пока нет.'}</p>
	{:else if communityArchive}
		<div class="catalog-grid">
			{#each sortedCollections as collection (collection.slug)}
				<CollectionCard {collection} sortNote={sortNote(collection)} />
			{/each}
			{#each restricted as collection (collection.slug)}
				<CollectionCard {collection} onUnlock={() => keyDialog?.open(collection)} />
			{/each}
		</div>
		{#if lockedRecordings.length}
			<div class="restricted">
				<h2 id="individual-seminars">Отдельные семинары и лекции</h2>
					<div class="record-grid" id="seminar-grid" bind:clientWidth={seminarGridWidth}>
						{#each visibleSeminars as [slug, title], index (slug)}
							{@const report = getReportSummary(slug)}
							{@const owners = collectionsForReport(slug)}
							{@const authors = [...new Set(owners.flatMap(c => collectionReportFacets(c, slug).authors ?? []).map(facetName))]}
							{#if report && owners.length}
								<ReportCard report={{...report, title}} index={index + 1} collectionSlug={owners[0].slug} byline={authors.join(', ')} />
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

<style>

	.entry-order, .entry-info, .all-entries time, .entry-date { color: var(--ink-soft); font: 14px/1.4 var(--font-ui); }
	.all-entries { list-style: none; padding: 0; margin: 0; }
	.all-entries a { display: grid; grid-template-columns: 1fr auto; gap: 4px 18px; padding-block: 14px; color: var(--ink); border-bottom: 1px solid var(--line); text-decoration: none; }
	.entry-title { font-size: 20px; overflow-wrap: anywhere; }
	.entry-info { grid-column: 1; }
	.all-entries time, .entry-date { grid-column: 2; grid-row: 1; }
	.all-entries a:hover .entry-title, .all-entries a:focus-visible .entry-title { text-decoration: underline; }
	@media (max-width: 550px) {
		.all-entries a { display: flex; flex-direction: column; }
	}
	.catalog-sort { max-width: 100%; font: 14px/1.4 var(--font-ui); }
	.catalog-sort :global(.stats-select) {
		gap: 6px;
		padding-inline: 6px;
		border-color: transparent;
		background: transparent;
		color: var(--ink-soft);
		cursor: pointer;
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

	.search-field:focus-within {
		border-color: var(--accent);
		box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 10%, transparent);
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


	.recent {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 8px 18px;
		grid-column: 1 / -1;
		grid-row: 2;
		border-top: 1px solid var(--line);
		padding-block: 8px;
	}

	.recent .label {
		color: var(--ink-faint);
	}

	.recent ul {
		display: flex;
		flex-wrap: wrap;
		gap: 6px 18px;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.recent a {
		display: inline-flex;
		align-items: center;
		min-height: var(--hit);
		color: var(--ink-soft);
		font-size: 15px;
		border-bottom: 1px solid var(--line-strong);
		transition: color 0.2s ease, border-color 0.2s ease;
	}

	.recent a:hover {
		color: var(--accent-ink);
		border-color: var(--accent);
	}

	.results,
	.catalog {
		padding-top: clamp(28px, 4vw, 52px);
	}

	.results-layout { display: block; }
	.results-main { min-width: 0; }
	.results[aria-busy='true'] .result-list { min-height: 18rem; opacity: 0.65; }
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
	.search-dock.pinned { position: sticky; top: 0; }
	.search-stage-inner { padding-bottom: clamp(18px, 2vw, 28px); }
	.search-field { row-gap: 0; grid-template-rows: minmax(54px, auto); }
	@media (max-width: 760px) {
		.results { overflow-anchor: none; }

	}
	.mobile-filters { display: none; }
	.results { padding-top: clamp(16px, 2vw, 28px); }
	.results-main { max-width: 58rem; }
	.results-tools > span { white-space: normal; text-align: right; color: var(--ink-soft); }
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
		.results-tools { margin-left: 0; }
	}
	.community-dock { padding-top: 12px; }
	.community-dock .search-field { grid-template-columns: auto minmax(0, 1fr) auto; min-height: 54px; }
	.community-dock .mobile-filters { grid-column: 3; grid-row: 1; display: block; min-height: var(--hit); padding: 0 6px; border: 0; background: transparent; color: var(--accent-ink); font: var(--text-control)/1.4 var(--font-ui); cursor: pointer; }
	.community-dock .inline-filters { display: none; grid-column: 1 / -1; max-width: none; border-top: 1px solid var(--line); }
	.community-dock .inline-filters.opened { display: block; }
	.community-dock ~ .catalog { padding-top: 12px; }
	.community-dock.pinned { padding-top: 8px; }
	@media (max-width: 600px) {
		.community-dock { padding-top: 12px; }
	}
</style>
