<script lang="ts">
	import WeaponIcon from './WeaponIcon.svelte';
	import { recordingSubject } from '#lib/archive-artwork.ts';
	import { browser } from '$app/env';
	import { catalogOrigin } from '#lib/catalog-navigation.ts';
	import { archiveBase } from '#lib/archive-base.ts';
	const base = archiveBase();
	import { page } from '$app/state';
	const queryParams = $derived(browser ? page.url.searchParams : new URLSearchParams());
	import { communityArchive } from '#lib/site.ts';
	import type { Collection } from '#lib/data/collections.ts';
	import type { Snippet } from 'svelte';
	import Clock from 'phosphor-svelte/lib/Clock';
	import RecordingDetails from './RecordingDetails.svelte';
	import { collectionPresentation } from '#lib/data/collection-presentation.ts';
	import { collectionSubcollections } from '#lib/data/subcollections.ts';
	import { formatDuration } from '#lib/utils.ts';
	let { title, slug, chapter = false, details = true, duration, collection, collectionReturn, archiveReturn: searchReturn, searchBar = false, language, beforeTitle, afterTitle, meta, children }: {
		slug?: string; chapter?: boolean; details?: boolean;
		title: string; duration?: number; collection?: Collection; collectionReturn?: string; archiveReturn?: string;
		/** The page's search bar already links back to the results, so the breadcrumbs keep the catalog path. */
		searchBar?: boolean;
		language: 'ru' | 'en'; beforeTitle?: Snippet; afterTitle?: Snippet; meta?: Snippet; children?: Snippet
	} = $props();
	const archiveReturn = $derived(searchBar ? undefined : searchReturn);
	const resultsReturn = $derived(searchBar ? undefined : collectionReturn);
	const savedCatalog = $derived(catalogOrigin(queryParams).toString());
	const savedCollection = $derived(new URLSearchParams(queryParams.get('collectionList') ?? '').toString());
	const listParams = $derived(new URLSearchParams(queryParams.get('recordList') ?? ''));
	// The collection link brings the reader back to this recording in the list, not to the top of the collection.
	const entryHash = $derived.by(() => {
		if (!slug) return '';
		const saved = new URLSearchParams(savedCollection);
		const flat = saved.get('collectionSort') === 'popular';
		const sections = collection ? collectionSubcollections(collectionPresentation(collection)) : [];
		const section = flat ? undefined : sections.find(s => s.items.includes(slug) && s.anchor === queryParams.get('fromSection'))?.anchor
			?? sections.find(s => s.items.includes(slug))?.anchor;
		return '#entry-' + (section ? section + '-' : '') + slug;
	});
</script>
<header class="report-head">
	<nav class="breadcrumbs" class:archive={communityArchive} aria-label={language === 'en' ? 'Breadcrumbs' : 'Хлебные крошки'}>
			{#if communityArchive}
				{#if listParams.get('catalog') !== 'records' && !archiveReturn}
				<a class="catalog-root" href={base + '/' + (savedCatalog ? '?' + savedCatalog : '')}>{new URLSearchParams(savedCatalog).get('catalog') === 'records'
					? (language === 'en' ? 'Recordings' : 'Записи')
					: (language === 'en' ? 'Collections' : 'Коллекции')}</a>
				{/if}
				{#if listParams.get('catalog') === 'records'}
					<a href={`${base}/?${listParams}#entry-${page.params.slug}`}>{language === 'en' ? 'Back to recordings' : 'К списку записей'}</a>
				{/if}
				{#if resultsReturn && !collection}
					<span class="crumb"><span aria-hidden="true">/</span><a href={resultsReturn}>{language === 'en' ? 'Collection results' : 'К результатам коллекции'}</a></span>
				{/if}
				{#if archiveReturn}
					<a href={archiveReturn}>{language === 'en' ? 'Back to search results' : 'К результатам поиска'}</a>
				{/if}
			{:else if !collection?.isolated}
				<a href="{base}/{collection?.archived ? 'archive/' : ''}">{language === 'en' ? (collection?.archived ? 'Archive' : 'Catalog') : (collection?.archived ? 'Архив' : 'Каталог')}</a>
			{/if}
			{#if collection}
				<!-- The separator wraps together with the collection, so no line ends in a lone «/». -->
				<span class="crumb">{#if communityArchive || !collection.isolated}<span class="separator" aria-hidden="true">/</span>{/if}<a href={resultsReturn || base + '/collections/' + collection.slug + '/' + (savedCollection ? '?' + savedCollection : '') + entryHash}>{collection.title}</a></span>
			{/if}
		</nav>
	{@render beforeTitle?.()}
	<h1>{#if slug && !chapter}<WeaponIcon name={recordingSubject(slug, collection)} size="title" tooltip />{/if}{title}</h1>
	{@render afterTitle?.()}
	<div class="report-meta">
		{#if duration != null}<span><Clock size={16} aria-hidden="true" /> {formatDuration(duration, language)}</span>{/if}
		{@render meta?.()}
	</div>
	{#if slug && details}<RecordingDetails {slug} {chapter} preferredCollection={collection?.slug} {language} />{/if}
	{@render children?.()}
</header>
<style>
	.breadcrumbs, .report-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 12px; font: 15px/1.5 var(--font-ui); color: var(--ink-soft); }
	.breadcrumbs { margin-bottom: clamp(16px, 2vw, 28px); padding-inline-end: 48px; }
	.breadcrumbs.archive { padding-inline-end: 0; }
	.breadcrumbs a { display: inline-flex; align-items: center; min-height: 44px; color: var(--accent-ink); }
	.crumb { display: inline-flex; align-items: center; gap: 12px; min-width: 0; }
	h1 { font: 400 clamp(32px, 4vw, 48px)/1.15 var(--font-display); max-width: 34ch; overflow-wrap: anywhere; margin: 0 0 12px; }
	.report-meta { gap: 6px 16px; }
	/* Phones: a shorter title keeps the video near the top of the first screen. */
	@media (max-width: 760px) {
		.breadcrumbs { margin-bottom: 8px; }
		/* The header already links to the catalog, so the crumbs keep only the collection and fit one line. */
		.breadcrumbs.archive .catalog-root:has(+ .crumb), .breadcrumbs.archive .catalog-root + .crumb > .separator { display: none; }
		h1 { font-size: 26px; line-height: 1.18; margin-bottom: 6px; }
	}
	.report-meta span { display: inline-flex; align-items: center; gap: 6px; }
</style>
