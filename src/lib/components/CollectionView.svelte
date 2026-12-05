<script lang="ts">
	import KeyDisclosure from './KeyDisclosure.svelte';
	import { Input } from '@ui-sdk/svelte/input';
	import { Button } from '@ui-sdk/svelte/button';
	import PageMetadata from '#lib/components/PageMetadata.svelte';
	import CollectionCover from './CollectionCover.svelte';
	import { goto } from '$app/navigation';
	import { russianPlural } from '#lib/utils.ts';
	import { browser } from '$app/env';
	import { archiveBase } from '#lib/archive-base.ts';
	import { page } from '$app/state';
	import ArrowLeft from 'phosphor-svelte/lib/ArrowLeft';
	import '#lib/styles/collection.css';
	import ReportCard from '#lib/components/ReportCard.svelte';
	import ScopedArchiveSearch from '#lib/components/ScopedArchiveSearch.svelte';

	import {
		accessibleRecordingCount,
		canAccessReport,
		canEnterCollection,
		collectionGate,
		hasFullCollectionAccess
	} from '#lib/data/collections.ts';
	import { lock } from '#lib/lock.svelte.ts';
	import { SITE_NAME, communityArchive } from '#lib/site.ts';
	import type { Collection } from '#lib/data/collections.ts';
	import type { ReportSummary } from '#lib/types.ts';
	const base = archiveBase();

	let { collection, reports }: { collection: Collection; reports: ReportSummary[] } = $props();
	const language = $derived(collection.language ?? 'ru');
	const intro = $derived(collection.description ?? collection.subtitle);
	const reportIndex = $derived(new Map(reports.map((report, i) => [report.slug, i])));
	const reportBySlug = $derived(new Map(reports.map((report) => [report.slug, report])));
	const gate = $derived(collectionGate(collection));
	const contactTargets = $derived(gate.filter((target, i) => target.passwordContact &&
		gate.findIndex(other => other.passwordContact?.url === target.passwordContact?.url) === i));
	const total = $derived(new Set(collection.items).size);
	const openCount = $derived(accessibleRecordingCount(collection.items, lock.unlocked));
	const fullAccess = $derived(hasFullCollectionAccess(collection, lock.unlocked));
	const locked = $derived(!canEnterCollection(collection, lock.unlocked));
	const partialAccess = $derived(gate.length > 0 && !locked && openCount < total);
	const openOnly = $derived(browser && partialAccess && openCount > 0 && page.url.searchParams.get('access') === 'full');
	const scopeItems = $derived(openOnly ? collection.items.filter(slug => canAccessReport(slug, lock.unlocked)) : collection.items);
	const hints = $derived([...new Set(gate.map(t => t.passwordHint).filter(Boolean))]);
	function toggleOpenOnly() {
		const url = new URL(page.url.href);
		if (openOnly) url.searchParams.delete('access'); else url.searchParams.set('access', 'full');
		void goto(url, { reset: false });
	}
	let masterValue = $state('');
	let masterFailed = $state(false);
	let masterBusy = $state(false);
	let collectionFilterState = $state<{ collectionSlug: string; reportSlugs: string[] } | null>(null);
	const visibleReportSlugs = $derived(
		collectionFilterState?.collectionSlug === collection.slug
			? collectionFilterState.reportSlugs
			: scopeItems
	);
	const hasSearchQuery = $derived(browser && Boolean(page.url.searchParams.get('q')));
	const visibleReportSlugSet = $derived(new Set(visibleReportSlugs));
	const visibleSections = $derived(
		collection.sections
			?.map((section, index) => ({
				...section, id: `section-${index + 1}`,
				items: section.items.filter((slug) => visibleReportSlugSet.has(slug))
			}))
			.filter((section) => section.items.length > 0)
	);

	function updateCollectionFilter(reportSlugs: string[]) {
		collectionFilterState = { collectionSlug: collection.slug, reportSlugs };
	}

	async function unlockMaster(event: Event) {
		event.preventDefault();
		if (masterBusy) return;
		masterBusy = true;
		try {
		if (await lock.tryUnlock(gate, masterValue.trim())) {
			masterValue = '';
			masterFailed = false;
		} else {
			masterFailed = true;
		}
		} finally { masterBusy = false; }
	}
</script>

<PageMetadata title={`${collection.title} — ${SITE_NAME}`} description={intro} {language} />

<div class="collection-surface">
	<header class="container hero">
		{#if !communityArchive && !collection.isolated}
			<nav class="breadcrumbs" aria-label={language === 'en' ? 'Breadcrumbs' : 'Хлебные крошки'}>
				<a href="{base}/{collection.archived ? 'archive/' : ''}"><ArrowLeft size={16} /> {language === 'en' ? (collection.archived ? 'Archive' : 'Catalog') : (collection.archived ? 'Архив' : 'Каталог')}</a>
				<span aria-hidden="true">/</span><span>{collection.title}</span>
			</nav>
		{/if}
		<div class="collection-heading">
			{#if !locked && !collection.private}<CollectionCover {collection} header />{/if}
			<h1>{collection.title.replaceAll(' | ', ' —\u00a0')}</h1>
			{#if locked}<p class="intro">{language === 'en' ? 'Internal collection. An access key is required.' : 'Внутренняя коллекция. Для просмотра нужен ключ.'}</p>{:else if intro}<p class="intro">{intro}</p>{/if}
			{#if !locked && (collection.sections?.length ?? 0) > 1 && visibleSections?.length}
				<details class="section-links">
					<summary>{total} {language === 'en' ? 'recordings' : russianPlural(total, ['запись','записи','записей'])} · {collection.sections?.length} {language === 'en' ? 'sections' : russianPlural(collection.sections?.length ?? 0, ['раздел','раздела','разделов'])} ▾</summary>
					<nav aria-label={language === 'en' ? 'Collection sections' : 'Разделы коллекции'}>
						{#each visibleSections as section}<a href={'#' + section.id}>{section.title} · {section.items.length}</a>{/each}
					</nav>
				</details>
			{/if}
		</div>
		{#if partialAccess || locked}
			<aside class="partial-access" aria-label={language === 'en' ? 'Access' : 'Доступ'}>
				{#if partialAccess}<p class="synopsis-note">{language === 'en' ? 'Public synopses are available to read.' : 'Публичные пересказы доступны для чтения.'}</p>{/if}
				{#if !locked && openCount > 0}
					<Button type="button" class="access-toggle" aria-pressed={openOnly} onclick={toggleOpenOnly}>{language === 'en' ? 'Fully accessible' : 'Только открытые'} ({openCount})</Button>
				{/if}
				<KeyDisclosure {language}>
					{#if !locked}<p>{language === 'en' ? 'A recording key opens one recording. A collection key opens all its recordings.' : 'Ключ записи открывает одну запись, ключ коллекции — все её записи.'}</p>{/if}
					<form onsubmit={unlockMaster}>
					<Input type="text" bind:value={masterValue} placeholder={language === 'en' ? 'Access key' : 'Ключ доступа'} required autocomplete="off" autocapitalize="none" spellcheck={false} aria-label={language === 'en' ? 'Recording or collection key' : 'Ключ записи или коллекции'} aria-invalid={masterFailed} onValueChange={() => (masterFailed = false)} data-agent-secret>
						{#snippet render({ props })}
							<input {...props} />
						{/snippet}
					</Input>
					<Button type="submit" disabled={masterBusy}>
						{#snippet render({ props })}
							<button {...props}>{masterBusy ? (language === 'en' ? 'Checking…' : 'Проверяем…') : (language === 'en' ? 'Unlock access' : 'Открыть доступ')}</button>
						{/snippet}
					</Button>
				</form>
				{#if !contactTargets.length}
					{#each hints as hint}<p class="access-contact">{hint}</p>{:else}<p class="access-contact">{language === 'en' ? 'If you need a key, ask the person who shared this collection with you.' : 'Если нужен ключ, уточните его у того, кто поделился с вами коллекцией.'}</p>{/each}
				{/if}
				{#each contactTargets as target (target.id)}
					{#if target.passwordContact}<p class="access-contact"><a href={target.passwordContact.url} target="_blank" rel="noopener noreferrer">{target.passwordContact.label}</a></p>{/if}
				{/each}
				{#if masterFailed}<p class="partial-error label" role="alert">{language === 'en' ? 'This key does not unlock materials in this collection.' : 'Этот ключ не открывает материалы этой коллекции.'}</p>{/if}
				</KeyDisclosure>
			</aside>
		{/if}
	</header>

	{#if !locked}
	<div class="container collection-search">
		<ScopedArchiveSearch
			kind="collection"
			reportSlugs={scopeItems} collectionTotal={total} {openOnly}
			collectionSlug={collection.slug}
			{language}
			onCollectionFilterChange={updateCollectionFilter}
		/>
	</div>

	{#if collection.analysis && fullAccess}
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
		{#if !visibleSections?.length || hasSearchQuery}
			<h2 class:sr-only={!hasSearchQuery}>{language === 'en' ? 'Collection materials' : 'Материалы коллекции'}</h2>
		{/if}
		{#if visibleSections?.length}
			{#each visibleSections as section (section.title)}
				<section class="report-section" id={section.id} tabindex="-1">
					<header class="section-title">
						<div><h2>{section.title}</h2>{#if section.subtitle}<p class="section-copy">{section.subtitle}</p>{/if}</div>
					</header>
					<ul class="index-list">
						{#each section.items as slug (slug)}
							{@const report = reportBySlug.get(slug)}
							{@const i = reportIndex.get(slug)}
							{#if report && i !== undefined}
								<li><ReportCard {report} numbered={section.numbered !== false && total > 1} index={i + 1} collectionSlug={collection.slug} collectionTitle={collection.title} single={total === 1} {language} /></li>
							{/if}
						{/each}
					</ul>
				</section>
			{/each}
		{:else if visibleReportSlugs.length > 0}
			<section class="report-section">
				<ul class="index-list index-list--flat" class:single={total === 1}>
					{#each reports.filter((report) => visibleReportSlugSet.has(report.slug)) as report (report.slug)}
						{@const i = reportIndex.get(report.slug) ?? 0}
						<li><ReportCard {report} numbered={total > 1} index={i + 1} collectionSlug={collection.slug} collectionTitle={collection.title} single={total === 1} {language} /></li>
					{/each}
				</ul>
			</section>
		{:else}
			<p class="filter-empty" role="status">{language === 'en' ? 'No materials match the selected filters.' : 'По выбранным фильтрам материалов нет.'}</p>
		{/if}
	</section>
{/if}
</div>

<style>
	.section-links summary { cursor: pointer; width: fit-content; min-height: 44px; padding-block: 10px; font: var(--text-control)/1.4 var(--font-ui); color: var(--accent-ink); list-style: none; }
	.section-links nav { display: flex; flex-wrap: wrap; gap: 0 18px; }
	.section-links a { display: inline-flex; align-items: center; min-height: 44px; text-decoration: underline; }
	.partial-access :global(.access-toggle) { grid-column: 1 / -1; width: fit-content; min-height: 44px; padding-inline: 12px; cursor: pointer; color: var(--accent-ink); background: var(--paper); border: 1px solid currentColor; border-radius: var(--radius); }
	.partial-access :global(.access-toggle[aria-pressed=true]) { font-weight: bold; }
	.index .index-list.single { grid-template-columns: minmax(0, 66ch); }
	h1, h2 { overflow-wrap: anywhere; }
	.collection-heading:has(:global(.collection-cover)) { display: grid; grid-template-columns: minmax(0, 1fr) clamp(120px, 13vw, 168px); column-gap: 24px; }
	.collection-heading > :global(.collection-cover) { grid-column: 2; grid-row: 1 / span 2; align-self: center; }
	.collection-heading > :is(h1, .intro, .section-links) { grid-column: 1; }
	@media (max-width: 600px) {
		.collection-heading:has(:global(.collection-cover)) { grid-template-columns: minmax(0, 1fr) 88px; column-gap: 12px; }
		.collection-heading > :global(.collection-cover) { grid-row: 2; }
		.collection-heading:has(:global(.collection-cover)) > :is(h1, .section-links) { grid-column: 1 / -1; }
	}
	.hero { padding-top: clamp(16px, 2vw, 24px); padding-bottom: 4px; }
	.breadcrumbs { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; margin-bottom: 22px; color: var(--ink-faint); font-size: 14px; }
	.breadcrumbs a { display: inline-flex; align-items: center; min-height: 44px; gap: 6px; color: var(--accent); }

	h1 { max-width: none; margin: 0 0 8px; font-size: clamp(28px, 2.6vw, 38px); font-weight: 500; line-height: 1.08; }
	.intro { max-width: 66ch; margin: 0; color: var(--ink-soft); font-size: clamp(16px, 1.4vw, 18px); line-height: 1.45; }
	.partial-access { display: flex; flex-wrap: wrap; gap: 4px 16px; align-items: center; max-width: 760px; margin-top: 12px; padding: 4px 0; border-top: 1px solid var(--line-strong); border-bottom: 1px solid var(--line); }
	.partial-access p { margin: 0; color: var(--ink-soft); line-height: 1.45; }
	.partial-access .synopsis-note { flex-basis: 100%; font: 14px/1.45 var(--font-ui); }
	.partial-access .label { margin: 0; letter-spacing: normal; text-transform: none; color: var(--accent); }
	.partial-access form { display: flex; min-width: 0; gap: 8px; }
	.partial-access input { min-height: 44px; min-width: 0; width: 190px; border: 1px solid var(--line-strong); border-radius: var(--radius-sm); background: var(--paper); padding: 9px 10px; color: var(--ink); font: var(--text-control)/1.4 var(--font-ui); }
	.partial-access input[aria-invalid='true'] { border-color: var(--accent); }
	.partial-access button { border: 1px solid var(--accent); border-radius: var(--radius-sm); background: var(--accent); padding: 0 14px; color: var(--paper); font: var(--text-control)/1.4 var(--font-ui); cursor: pointer; white-space: nowrap; }
	:global(.key-disclosure) form { margin-block: 10px; }
	.partial-access .partial-error { grid-column: 1 / -1; margin: 0; }
	.partial-access .access-contact { grid-column: 1 / -1; }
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
	.index-list { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 18px 24px; margin: 14px 0 0; padding: 0; list-style: none; }
	.index-list.index-list--flat { margin-top: 0; margin-left: 0; }
	@media (min-width: 761px) {
		.index-list:has(> li:nth-child(2)) > li {
			display: grid;
			grid-row: span 3;
			grid-template-rows: subgrid;
			row-gap: 6px;
		}
		.index-list:has(> li:nth-child(2)) > li > :global(.in-collection) {
			grid-row: span 3;
			grid-template-rows: subgrid;
		}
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
		.partial-access input { width: auto; flex: 1; }
	}

	@media (max-width: 520px) {
		.hero .breadcrumbs > span { display: none; }
		.hero .breadcrumbs { margin-bottom: 12px; }
		.index { padding-top: 10px; }
		.partial-access form { flex-direction: column; }
		.partial-access input { width: 100%; flex: none; }
		.partial-access button { min-height: 44px; }
		.lede, .findings, .outcome { margin-left: 0; }
		.section-title { grid-template-columns: 28px minmax(0, 1fr); }
		.finding { grid-template-columns: 24px 1fr; }
	}
</style>
