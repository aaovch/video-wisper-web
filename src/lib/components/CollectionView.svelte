<script lang="ts">
	import WeaponIcon from './WeaponIcon.svelte';
	import { creditLine, recordingCredits } from '#lib/recording-details.ts';
	import { goto } from '$app/navigation';
	import StatisticsSelect from './StatisticsSelect.svelte';
	import { loadMonthlyRecordingVisits } from '#lib/analytics.ts';
	import { collectionState } from '#lib/catalog-navigation.ts';
	import type { Snippet } from 'svelte';
	import LibraryFilters from './LibraryFilters.svelte';
	import LockKey from 'phosphor-svelte/lib/LockKey';
	import AccessKeyField from './AccessKeyField.svelte';
	import { Button } from '@ui-sdk/svelte/button';
	import { collectionPosters } from '#lib/catalog-cover.ts';
	import PageMetadata from '#lib/components/PageMetadata.svelte';
	import CollectionCover from './CollectionCover.svelte';
	import CatalogAccess from './CatalogAccess.svelte';
	import { catalogAccess, collectionAccessQuery, matchesCatalogAccess } from '#lib/catalog-access.js';
	import { russianPlural } from '#lib/utils.ts';
	import { browser } from '$app/env';
	import { archiveBase } from '#lib/archive-base.ts';
	const base = archiveBase();
	import { page } from '$app/state';
	import ArrowLeft from 'phosphor-svelte/lib/ArrowLeft';
	import '#lib/styles/collection.css';
	import ReportCard from '#lib/components/ReportCard.svelte';
	import SubcollectionView from '#lib/components/SubcollectionView.svelte';
	import { collectionSubcollections, filterSubcollections } from '#lib/data/subcollections.ts';
	import ScopedArchiveSearch from '#lib/components/ScopedArchiveSearch.svelte';

	import {
		collections,
		accessibleRecordingCount,
		canAccessReport,
		isPrivateReport,
		canEnterCollection,
		collectionGate,
		hasFullCollectionAccess
	} from '#lib/data/collections.ts';
	import { accessServiceMessage, lock } from '#lib/lock.svelte.ts';
	import { collectionsSharingRecordings, collectionBreadcrumbs } from '#lib/site-metadata.js';
	import { SITE_NAME, SITE_ORIGIN, communityArchive } from '#lib/site.ts';
	import type { Collection } from '#lib/data/collections.ts';
	import type { ReportSummary } from '#lib/types.ts';

	let { collection, reports }: { collection: Collection; reports: ReportSummary[] } = $props();
	const language = $derived(collection.language ?? 'ru');
	const intro = $derived(collection.description ?? collection.subtitle);
	// Phones show the first three lines of a long description, so the recordings start on the first screen.
	// The toggle is not called «Ещё»: the header's «More» menu already has that name.
	let introEl = $state<HTMLParagraphElement | null>(null);
	let introOpen = $state(false);
	let introClamped = $state(false);
	$effect(() => {
		const el = introEl;
		void intro;
		if (!el || typeof ResizeObserver === 'undefined') return;
		const check = () => { if (!introOpen) introClamped = el.scrollHeight > el.clientHeight + 1; };
		check();
		const ro = new ResizeObserver(check);
		ro.observe(el);
		return () => ro.disconnect();
	});
	const reportIndex = $derived(new Map(reports.map((report, i) => [report.slug, i])));
	const gate = $derived(collectionGate(collection));
	const contactTargets = $derived(gate.filter((target, i) => target.passwordContact &&
		gate.findIndex(other => other.passwordContact?.url === target.passwordContact?.url) === i));
	const total = $derived(new Set(collection.items).size);
	const openCount = $derived(accessibleRecordingCount(collection.items, lock.unlocked));
	const fullAccess = $derived(hasFullCollectionAccess(collection, lock.unlocked));
	const locked = $derived(!canEnterCollection(collection, lock.unlocked));
	const partialAccess = $derived(gate.length > 0 && !locked && openCount < total);
	const queryParams = $derived(browser ? page.url.searchParams : new URLSearchParams());
	const filterByAccess = $derived(communityArchive || partialAccess || queryParams.has('access'));
	const mode = $derived(filterByAccess ? catalogAccess(queryParams, undefined, page.state.catalogAccess) : 'all');
	const openOnly = $derived(mode === 'full');
	const accessQuery = $derived(communityArchive ? collectionAccessQuery(queryParams, mode) : '');
	const scopeItems = $derived(filterByAccess ? collection.items.filter(slug => {
		const accessible = canAccessReport(slug, lock.unlocked);
		return matchesCatalogAccess(mode, accessible) && (accessible || !isPrivateReport(slug, collections));
	}) : collection.items);
	const hints = $derived([...new Set(gate.map(t => t.passwordHint).filter(Boolean))]);
	let masterValue = $state('');
	let masterFailed = $state('');
	let masterBusy = $state(false);
	let railOpen = $state(false);
	let railToggle = $state<HTMLButtonElement>();
	let collectionFilterState = $state<{ collectionSlug: string; reportSlugs: string[] } | null>(null);
	const visibleReportSlugs = $derived(
		collectionFilterState?.collectionSlug === collection.slug
			? collectionFilterState.reportSlugs
			: scopeItems
	);
	const hasSearchQuery = $derived(Boolean(queryParams.get('q')));
	const visibleReportSlugSet = $derived(new Set(visibleReportSlugs));
	const subcollections = $derived(collectionSubcollections(collection));
	const visibleSections = $derived(filterSubcollections(subcollections, visibleReportSlugSet));

	const popular = $derived(communityArchive && queryParams.get('collectionSort') === 'popular');
	const sortOptions = $derived([
		{ value: 'collection', label: language === 'en' ? 'Collection order' : 'Порядок коллекции' },
		{ value: 'popular', label: language === 'en' ? 'Popular in the last 30 days' : 'Популярные за 30 дней' }
	]);
	function changeSort(value: string) {
		const url = new URL(page.url.href);
		if (value === 'popular') url.searchParams.set('collectionSort', value);
		else url.searchParams.delete('collectionSort');
		void goto(url, { state: page.state, reset: false });
	}
	let visits = $state<Map<string, number> | null>(null);
	let statsFailed = $state(false);
	let retry = $state(0);
	$effect(() => {
		if (!popular || locked) return;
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
	const ranked = $derived(popular && visits !== null);
	const displayedReports = $derived.by(() => {
		const visible = reports.filter(report => visibleReportSlugSet.has(report.slug));
		return ranked && visits ? visible.sort((a, b) => (visits?.get(b.slug) ?? 0) - (visits?.get(a.slug) ?? 0)) : visible;
	});

	function updateCollectionFilter(reportSlugs: string[]) {
		collectionFilterState = { collectionSlug: collection.slug, reportSlugs };
	}

	async function unlockMaster(event: Event) {
		event.preventDefault();
		if (masterBusy) return;
		masterBusy = true;
		try {
			if (await lock.tryUnlock(gate, masterValue.trim(), communityArchive ? `${base}/collections/${collection.slug}/?access=full` : undefined)) {
				masterValue = '';
				masterFailed = '';
			} else {
				masterFailed = language === 'en' ? 'This key does not unlock materials in this collection.' : 'Этот ключ не открывает материалы этой коллекции.';
			}
		} catch {
			masterFailed = accessServiceMessage(language);
		} finally { masterBusy = false; }
	}
	const related = $derived(communityArchive ? collectionsSharingRecordings(collection, collections)
		.filter((other: Collection) => other.items.some(slug => scopeItems.includes(slug))) : []);
	const breadcrumbs = $derived(communityArchive ? collectionBreadcrumbs(collection, SITE_ORIGIN) : '');
</script>

<svelte:head>
	{#if breadcrumbs}
		<svelte:element this={'script'} type="application/ld+json">{breadcrumbs}</svelte:element>
	{/if}
</svelte:head>

<PageMetadata cover={communityArchive ? collectionPosters(collection, base)[0] : undefined} coverAlt={collection.title} title={`${collection.seoTitle || collection.title} — ${SITE_NAME}`} description={intro} {language} />

{#snippet collectionPage(searchPanel?: Snippet, filterPanel?: Snippet)}
<div class="collection-surface" class:collection-library={communityArchive && !locked}>
	{#if communityArchive && !locked}
		<LibraryFilters bind:open={railOpen} bind:toggleButton={railToggle} {language} value={mode}>
			{@render filterPanel?.()}
		</LibraryFilters>
	{/if}
	<div class="collection-body">
	<header class="container hero">
		{#if !communityArchive && !collection.isolated}
			<nav class="breadcrumbs" aria-label={language === 'en' ? 'Breadcrumbs' : 'Хлебные крошки'}>
				<a href="{base}/{collection.archived ? 'archive/' : ''}"><ArrowLeft size={16} /> {language === 'en' ? (collection.archived ? 'Archive' : 'Catalog') : (collection.archived ? 'Архив' : 'Каталог')}</a>
				<span aria-hidden="true">/</span><span>{collection.title}</span>
			</nav>
		{/if}
		<div class="collection-heading" class:with-access={locked}>
		<div class="heading-copy">
			{#if !locked && !collection.private}<CollectionCover {collection} header />{/if}
			<h1>{#if communityArchive && !locked && !collection.private}
				<svg class="collection-seal" viewBox="0 0 32 36" aria-hidden="true">
					<path d="M2 5Q9 6 16 2Q23 6 30 5L29 17Q28 27 16 34Q4 27 3 17Z" fill="none" stroke="currentColor" stroke-width="1.6"/>
					<path d="M5 8Q11 8 16 5Q21 8 27 8L26 17Q25 25 16 30Q7 25 6 17Z" fill="currentColor"/>
					<path d="M13 11L22 17L13 23Z" fill="var(--paper)"/>
				</svg>
			{/if}<WeaponIcon name={collection.slug} heading />{collection.title.replaceAll(' | ', ' —\u00a0')}</h1>
			{#if locked}<p class="intro">{language === 'en' ? 'Internal collection. An access key is required.' : 'Внутренняя коллекция. Для просмотра нужен ключ.'}</p>{:else if intro}<div class="intro-wrap">
				<p class="intro" class:open={introOpen} id="collection-intro" bind:this={introEl}>{intro}</p>
				{#if introOpen || introClamped}
					<Button type="button" aria-expanded={introOpen} aria-controls="collection-intro" onclick={() => (introOpen = !introOpen)}>
						{#snippet render({ props })}<button {...props} class="intro-toggle">{introOpen ? (language === 'en' ? 'Less' : 'Свернуть') : (language === 'en' ? 'Show all' : 'Показать полностью')}</button>{/snippet}
					</Button>
				{/if}
			</div>{/if}
			{#if !locked && (communityArchive || (subcollections.length > 1 && visibleSections.length))}
				<div class="collection-counts">
					<span>{visibleReportSlugs.length} {language === 'en' ? (visibleReportSlugs.length === 1 ? 'recording' : 'recordings') : russianPlural(visibleReportSlugs.length, ['запись','записи','записей'])}</span>
					{#if communityArchive && (visibleReportSlugs.length > 1 || popular)}
						<StatisticsSelect label={language === 'en' ? 'Recording order' : 'Сортировка записей'} items={sortOptions} bind:value={() => popular ? 'popular' : 'collection', changeSort} />
					{/if}
					{#if !ranked && subcollections.length > 1 && visibleSections.length}
						<span>{visibleSections.length} {language === 'en' ? (visibleSections.length === 1 ? 'section' : 'sections') : russianPlural(visibleSections.length, ['раздел','раздела','разделов'])}</span>
					{/if}
				</div>
				{#if popular && !visits}
					<p role="status">{#if statsFailed}{language === 'en' ? 'Statistics unavailable.' : 'Статистика недоступна.'} <button type="button" onclick={() => retry++}>{language === 'en' ? 'Retry' : 'Повторить'}</button>{:else}{language === 'en' ? 'Loading views…' : 'Загружаем просмотры…'}{/if}</p>
				{/if}
			{/if}
		</div>
		{#if locked}
			<aside class="access-preview" aria-label={language === 'en' ? 'Collection access' : 'Доступ к коллекции'}>
				<div class="cover-form">
					<div class="cover-controls">
						<label for="collection-access-key"><LockKey size={18} aria-hidden="true" />{language === 'en' ? 'Access key' : 'Ключ доступа'}</label>
						<form onsubmit={unlockMaster}>
					<AccessKeyField id="collection-access-key" bind:value={masterValue} placeholder={language === 'en' ? 'Enter your key' : 'Введите ключ'} invalid={!!masterFailed} {language} onedit={() => (masterFailed = '')} />
					<Button type="submit" disabled={masterBusy}>
						{#snippet render({ props })}
							<button {...props}>{masterBusy ? (language === 'en' ? 'Checking…' : 'Проверяем…') : (language === 'en' ? 'Unlock' : 'Открыть')}</button>
						{/snippet}
					</Button>
				</form>
					</div>
				</div>
				{#if masterFailed}<p class="partial-error label" role="alert">{masterFailed}</p>{/if}
				<details class="access-help">
					<summary>{language === 'en' ? 'Where can I get a key?' : 'Где взять ключ?'}</summary>
					{#if !contactTargets.length}
					{#each hints as hint (hint)}<p class="access-contact">{hint}</p>{:else}<p class="access-contact">{language === 'en' ? 'If you need a key, ask the person who shared this collection with you.' : 'Если нужен ключ, уточните его у того, кто поделился с вами коллекцией.'}</p>{/each}
				{/if}
				{#each contactTargets as target (target.id)}
					{#if target.passwordContact}<p class="access-contact"><a href={target.passwordContact.url} target="_blank" rel="noopener noreferrer">{target.passwordContact.label}</a></p>{/if}
				{/each}
				</details>
			</aside>
		{/if}
		</div>
	</header>

	{#if !locked}
	<div class="container collection-search">
		{#if !communityArchive && partialAccess}<CatalogAccess {language} value={mode} />{/if}
		{#if partialAccess && !openOnly}
			<div class="partial-access">
				<p>{language === 'en' ? 'Synopses can be read without a key.' : 'Пересказы можно читать без ключа.'}</p>
			</div>
		{/if}
		{@render searchPanel?.()}
	</div>

	{#if collection.analysis && fullAccess && mode !== 'locked'}
		<section class="container analysis">
			<div class="section-title">
				<span class="section-num mono">00</span>
				<div><p class="label">{language === 'en' ? 'Practice check' : 'Сверка практикой'}</p><h2>{language === 'en' ? 'What was claimed — and what happened' : 'Что заявляли — и как вышло'}</h2></div>
			</div>
			<p class="lede">{collection.analysis.lede}</p>
			<ol class="findings">
				{#each collection.analysis.findings as finding, i (i)}
					<li class="finding">
						<span class="finding-num mono">{String(i + 1).padStart(2, '0')}</span>
						<div><span class="finding-tag label">{language === 'en' ? 'Claim' : 'Заявляли'}</span><p>{finding.claim}</p></div>
						<div><span class="finding-tag label reality-label">{language === 'en' ? 'In fights' : 'В боях'}</span><p>{finding.reality}</p></div>
					</li>
				{/each}
			</ol>
			<p class="outcome">{collection.analysis.outcome}</p>
		</section>
	{/if}

	<section class="container index">
		{#if !visibleSections?.length || ranked || hasSearchQuery}
			<h2 class:sr-only={!hasSearchQuery}>{language === 'en' ? 'Collection materials' : 'Материалы коллекции'}</h2>
		{/if}
		{#if visibleSections?.length && !ranked}
			{#each visibleSections as subcollection (subcollection.id)}
				<section class="report-section subcollection-section" id={subcollection.anchor} tabindex="-1">
					<SubcollectionView collectionState={communityArchive ? collectionState(queryParams, mode) : queryParams.toString()} {subcollection} originalItems={subcollection.allItems} {reports} {language} />
				</section>
			{/each}
		{:else if visibleReportSlugs.length > 0}
			<section class="report-section">
				<ul class="index-list index-list--flat" class:single={total === 1}>
					{#each displayedReports as report (report.slug)}
						{@const i = reportIndex.get(report.slug) ?? 0}
						<li id={'entry-' + report.slug}><ReportCard collectionState={communityArchive ? collectionState(queryParams, mode) : queryParams.toString()} {report} numbered={!ranked && total > 1} index={i + 1} collectionSlug={collection.slug} collectionTitle={collection.title} byline={creditLine(recordingCredits(report.slug, collections), [collection.title])} single={total === 1} {language} /></li>
					{/each}
				</ul>
			</section>
		{:else}
			<p class="filter-empty" role="status">{openOnly && !openCount
				? (language === 'en' ? 'No recordings are accessible with your current keys.' : 'Сейчас вам недоступны записи этой коллекции.')
				: mode === 'locked' && total > 0 && openCount === total
					? (language === 'en' ? 'You already have access to every recording in this collection.' : 'Все записи этой коллекции вам уже доступны.')
				: (language === 'en' ? 'No materials match the selected filters.' : 'По выбранным фильтрам материалов нет.')}</p>
		{/if}
	</section>
{/if}
	{#if related.length}
		<nav class="container shared-collections" aria-labelledby="shared-collections-title">
			<h2 id="shared-collections-title">{language === 'en' ? 'Collections with shared recordings' : 'Коллекции с общими записями'}</h2>
			<ul>
				{#each related as other (other.slug)}
					<li><a href={base + '/collections/' + encodeURIComponent(other.slug) + '/' + accessQuery}>{other.title}</a></li>
				{/each}
			</ul>
		</nav>
	{/if}
</div>

</div>
{/snippet}

{#if locked}
	{@render collectionPage()}
{:else}
	<ScopedArchiveSearch
			kind="collection" {railOpen} onRailFocus={() => railToggle?.focus()} collectionLayout={collectionPage}
			reportSlugs={scopeItems} collectionTotal={total} {openOnly}
			collectionSlug={collection.slug}
			{language}
			onCollectionFilterChange={updateCollectionFilter}
		/>
{/if}

<style>
	.collection-seal { width: .8em; height: .9em; vertical-align: -.07em; color: var(--ornament); margin-inline-end: .2em; }
	h1:has(:global(.subject-art)) .collection-seal { display: none; }
	.collection-body { display:contents; }
	.collection-library { display:grid; grid-template-columns:minmax(160px,200px) minmax(0,1fr); gap:32px; max-width:var(--maxw); margin:auto; padding:20px var(--page-gutter); }
	.collection-library .collection-body { display:block; min-width:0; }
	.collection-library .collection-body > .container { width:100%; padding-inline:0; }
	.collection-library .hero { padding-top:0; }
	@media(max-width:840px) {
		.collection-library { display:flex; flex-direction:column; gap:8px; padding-block:12px; }
		.collection-library .collection-body { display:contents; }
		.collection-library .hero { order:-2; }
	}
	.shared-collections { padding-block: 1rem 2rem; }
	.shared-collections a { text-decoration: underline; }
	.collection-counts :global(.stats-select) { width:auto; padding-inline:2px; gap:6px; font:14px/1.4 var(--font-ui); border-color:transparent; background:transparent; }
	.collection-counts { display:flex; align-items:center; flex-wrap:wrap; gap:0 12px; margin: 0; font: var(--text-control)/1.4 var(--font-ui); color: var(--ink-faint); }
	.index .index-list.single { grid-template-columns: minmax(0, 66ch); }
	h1, h2 { overflow-wrap: anywhere; color: var(--ink); }
	.heading-copy:has(:global(.collection-cover)) { display: grid; grid-template-columns: minmax(0, 1fr) clamp(120px, 13vw, 168px); column-gap: 24px; }
	.heading-copy > :global(.collection-cover) { grid-column: 2; grid-row: 1 / span 2; align-self: center; }
	.heading-copy > :is(h1, .intro, .intro-wrap, .collection-counts) { grid-column: 1; }
	.intro-toggle { min-height: var(--hit); padding: 0; border: 0; background: none; color: var(--accent-ink); font: var(--text-control)/1.4 var(--font-ui); cursor: pointer; }
	.intro-toggle:hover { text-decoration: underline; }
	@media (max-width: 760px) {
		/* Without JavaScript the toggle cannot work, so the full text stays. */
		:global(html.js) .intro:not(.open) { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 3; line-clamp: 3; overflow: hidden; }
	}
	@media (max-width: 600px) {
		.heading-copy:has(:global(.collection-cover)) { grid-template-columns: minmax(0, 1fr) 88px; column-gap: 12px; }
		.heading-copy > :global(.collection-cover) { grid-row: 2; }
		.heading-copy:has(:global(.collection-cover)) > :is(h1, .collection-counts) { grid-column: 1 / -1; }
	}
	.hero { padding-top: clamp(16px, 2vw, 24px); padding-bottom: 4px; }
	.breadcrumbs { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; margin-bottom: 22px; color: var(--ink-faint); font-size: 14px; }
	.breadcrumbs a { display: inline-flex; align-items: center; min-height: 44px; gap: 6px; color: var(--accent); }

	h1 { max-width: none; margin: 0 0 8px; font-size: clamp(28px, 2.6vw, 38px); font-weight: 500; line-height: 1.08; }
	.intro { max-width: 66ch; margin: 0; color: var(--ink-soft); font-size: clamp(16px, 1.4vw, 18px); line-height: 1.45; }
	.partial-access { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 16px; margin: 8px 0; }
	.partial-access p { margin: 0; color: var(--ink-soft); font: 14px/1.45 var(--font-ui); }
	.with-access { display: grid; grid-template-columns: minmax(0, 1fr) minmax(260px, 32%); gap: clamp(20px, 4vw, 60px); align-items: start; }
	.cover-form { position: relative; isolation: isolate; overflow: hidden; border-radius: var(--radius-sm); background: var(--surface); border: 1px solid var(--line-strong); }
	.cover-controls { padding: 14px; }
	.cover-controls label { display: flex; align-items: center; gap: 7px; margin-bottom: 7px; font: 600 16px/1.4 var(--font-ui); }
	.cover-controls form { display: flex; gap: 6px; }
	.cover-controls button { min-height: 44px; border-radius: var(--radius-sm); padding-inline: 12px; font: 16px/1.4 var(--font-ui); }
	.cover-controls button { cursor: pointer; border: 0; background: var(--accent); color: var(--paper); }
	.access-help summary { cursor: pointer; width: fit-content; padding-block: 8px; color: var(--accent-ink); font: 14px/1.4 var(--font-ui); }
	.access-contact, .partial-error { margin: 4px 0; font: 15px/1.4 var(--font-ui); }
	.partial-error { color: var(--accent-ink); }
	@media (max-width: 700px) { .with-access { grid-template-columns: minmax(0, 1fr); gap: 14px; } }
	.access-contact a { display: inline-flex; align-items: center; min-height: 44px; color: var(--accent-ink); font: 16px/1.4 var(--font-ui); text-decoration: underline; text-underline-offset: 3px; }

	.collection-search { padding-top: 8px; }
	.collection-search :global(.search-field) { min-height: 50px; }
	.collection-search :global(input) { font-size: clamp(16px, 1.4vw, 18px); }

	.analysis, .index { padding-top: 24px; }
	.analysis { padding-bottom: 24px; }
	.section-title { display: grid; grid-template-columns: 46px minmax(0, 1fr); gap: 16px; align-items: start; padding-top: 18px; border-top: 1px solid var(--line-strong); }
	.report-section .section-title { display: block; }
	.section-num { color: var(--accent); font-size: 12px; padding-top: 5px; }
	.section-title .label { margin: 0 0 5px; color: var(--ink-faint); }
	.section-title h2 { margin: 0; font-size: clamp(23px, 1.95vw, 28px); font-weight: 500; line-height: 1.08; }
	.section-copy { max-width: 72ch; margin: 5px 0 0; font-size: 16px; color: var(--ink-soft); line-height: 1.5; }
	.lede { max-width: 68ch; margin: 20px 0 24px 62px; color: var(--ink-soft); font-size: 17px; line-height: 1.6; }

	.findings { margin: 0 0 0 62px; padding: 0; list-style: none; }
	.finding { display: grid; grid-template-columns: 34px minmax(0, 1fr) minmax(0, 1fr); gap: 20px; padding: 20px 0; border-top: 1px solid var(--line); }
	.finding-num { color: var(--accent); font-size: 11px; }
	.finding-tag { display: block; margin-bottom: 7px; color: var(--ink-faint); }
	.reality-label { color: var(--accent); }
	.finding p { margin: 0; line-height: 1.55; }
	.finding div:last-child p { color: var(--ink-soft); }
	.outcome { max-width: 72ch; margin: 20px 0 0 62px; padding: 18px 0 0 18px; border-top: 1px solid var(--line-strong); border-left: 2px solid var(--accent); font-size: 17px; line-height: 1.6; }

	.index { padding-bottom: 64px; }
	.report-section + .report-section { margin-top: 52px; }
	.subcollection-section + .subcollection-section {
		margin-top: clamp(24px, 3vw, 40px);
		padding-top: clamp(24px, 3vw, 40px);
		border-top: 1px solid var(--line);
	}
	.index-list { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 18px 24px; margin: 14px 0 0; padding: 0; list-style: none; }
	.index-list.index-list--flat { margin-top: 0; margin-left: 0; }
	.index-list > li { min-width: 0; }
	@media (min-width: 761px) {
		.index-list:has(> li:nth-child(2)):not(:has(:global(.record-key))) > li {
			display: grid;
			grid-row: span 3;
			grid-template-rows: subgrid;
			row-gap: 6px;
		}
		.index-list:has(> li:nth-child(2)):not(:has(:global(.record-key))) > li > :global(.in-collection) {
			grid-row: span 3;
			grid-template-rows: subgrid;
		}
	}
	@media (min-width: 761px) {
		.index-list--flat:has(> li:nth-child(2)):has(:global(.record-key)) > li {
			display: grid;
			grid-template-rows: subgrid;
			grid-row: span 5;
			row-gap: 6px;
		}
		.index-list--flat:has(> li:nth-child(2)):has(:global(.record-key)) > li > :global(.in-collection) {
			grid-template-rows: subgrid;
			grid-row: span 4;
			padding-bottom: 0;
			border-bottom: 0;
		}
		.index-list--flat:has(> li:nth-child(2)):has(:global(.record-key)) > li :global(.in-collection .subtitle) { grid-row: 4; }
	}
	.filter-empty { margin: 0; padding: 24px 0; border-top: 1px solid var(--line-strong); color: var(--ink-soft); }

	@media (max-width: 960px) {
		.index-list { grid-template-columns: repeat(2, minmax(0, 1fr)); }
	}

	@media (max-width: 760px) {
		.hero { padding-top: 16px; }
		/* справа плавает кнопка темы — не пускаем под неё текст крошек */
		.breadcrumbs { margin-bottom: 24px; padding-right: 52px; }
		h1 { text-wrap: balance; }
		.section-title { grid-template-columns: 34px minmax(0, 1fr); gap: 8px; }
		.lede, .findings, .outcome { margin-left: 42px; }
		.finding { grid-template-columns: 28px 1fr; gap: 14px 10px; }
		.finding > div { grid-column: 2; }
		.index-list { grid-template-columns: 1fr; gap: 24px; }

	}

	@media (max-width: 520px) {
		.hero .breadcrumbs > span { display: none; }
		.hero .breadcrumbs { margin-bottom: 12px; }
		.index { padding-top: 10px; }



		.lede, .findings, .outcome { margin-left: 0; }
		.section-title { grid-template-columns: 28px minmax(0, 1fr); }
		.finding { grid-template-columns: 24px 1fr; }
	}
</style>
