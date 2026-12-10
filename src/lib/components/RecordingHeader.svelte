<script lang="ts">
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
	import { formatDuration } from '#lib/utils.ts';
	let { title, slug, chapter = false, duration, collection, collectionReturn, archiveReturn, language, beforeTitle, afterTitle, meta, children }: {
		slug?: string; chapter?: boolean;
		title: string; duration?: number; collection?: Collection; collectionReturn?: string; archiveReturn?: string;
		language: 'ru' | 'en'; beforeTitle?: Snippet; afterTitle?: Snippet; meta?: Snippet; children?: Snippet
	} = $props();
	const savedCatalog = $derived(catalogOrigin(queryParams).toString());
	const savedCollection = $derived(new URLSearchParams(queryParams.get('collectionList') ?? '').toString());
	const listParams = $derived(new URLSearchParams(queryParams.get('recordList') ?? ''));
</script>
<header class="report-head">
	<nav class="breadcrumbs" class:archive={communityArchive} aria-label={language === 'en' ? 'Breadcrumbs' : 'Хлебные крошки'}>
			{#if communityArchive}
				{#if listParams.get('catalog') !== 'records' && !archiveReturn}
				<a href={base + '/' + (savedCatalog ? '?' + savedCatalog : '')}>{new URLSearchParams(savedCatalog).get('catalog') === 'records'
					? (language === 'en' ? 'Recordings' : 'Записи')
					: (language === 'en' ? 'Collections' : 'Коллекции')}</a>
				{/if}
				{#if listParams.get('catalog') === 'records'}
					<a href={`${base}/?${listParams}#entry-${page.params.slug}`}>{language === 'en' ? 'Back to recordings' : 'К списку записей'}</a>
				{/if}
				{#if collectionReturn && !collection}
					<span aria-hidden="true">/</span><a href={collectionReturn}>{language === 'en' ? 'Collection results' : 'К результатам коллекции'}</a>
				{/if}
				{#if archiveReturn}
					<a href={archiveReturn}>{language === 'en' ? 'Back to search results' : 'К результатам поиска'}</a>
				{/if}
				{#if collection}<span aria-hidden="true">/</span>{/if}
			{:else if !collection?.isolated}
				<a href="{base}/{collection?.archived ? 'archive/' : ''}">{language === 'en' ? (collection?.archived ? 'Archive' : 'Catalog') : (collection?.archived ? 'Архив' : 'Каталог')}</a>{#if collection}<span aria-hidden="true">/</span>{/if}
			{/if}
			{#if collection}
				<a href={collectionReturn || base + '/collections/' + collection.slug + '/' + (savedCollection ? '?' + savedCollection : '')}>{collection.title}</a>
			{/if}
		</nav>
	{@render beforeTitle?.()}
	<h1>{title}</h1>
	{@render afterTitle?.()}
	<div class="report-meta">
		{#if duration != null}<span><Clock size={16} aria-hidden="true" /> {formatDuration(duration, language)}</span>{/if}
		{@render meta?.()}
	</div>
	{#if slug}<RecordingDetails {slug} {chapter} preferredCollection={collection?.slug} {language} />{/if}
	{@render children?.()}
</header>
<style>
	.breadcrumbs, .report-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 12px; font: 15px/1.5 var(--font-ui); color: var(--ink-soft); }
	.breadcrumbs { margin-bottom: clamp(16px, 2vw, 28px); padding-inline-end: 48px; }
	.breadcrumbs.archive { padding-inline-end: 0; }
	.breadcrumbs a { display: inline-flex; align-items: center; min-height: 44px; color: var(--accent-ink); }
	h1 { font: 400 clamp(32px, 4vw, 48px)/1.15 var(--font-display); max-width: 34ch; overflow-wrap: anywhere; margin: 0 0 12px; }
	.report-meta { gap: 6px 16px; }
	.report-meta span { display: inline-flex; align-items: center; gap: 6px; }
</style>
