<script lang="ts">
	import { base } from '$app/paths';
	import { page } from '$app/state';
	import { communityArchive } from '$lib/site';
	import type { Collection } from '$lib/data/collections';
	import type { Snippet } from 'svelte';
	import Clock from 'phosphor-svelte/lib/Clock';
	import { formatDuration } from '$lib/utils';
	import RecordingDetails from './RecordingDetails.svelte';
	let { slug, chapter = false, title, duration, collection, collectionReturn, archiveReturn, language, beforeTitle, afterTitle, meta, children }: {
		slug?: string; chapter?: boolean; title: string; duration?: number; collection?: Collection; collectionReturn?: string; archiveReturn?: string;
		language: 'ru' | 'en'; beforeTitle?: Snippet; afterTitle?: Snippet; meta?: Snippet; children?: Snippet
	} = $props();
	const listParams = $derived(new URLSearchParams(page.url.searchParams.get('recordList') ?? ''));
</script>
<header class="report-head">
	<nav class="breadcrumbs" class:archive={communityArchive} aria-label={language === 'en' ? 'Breadcrumbs' : 'Хлебные крошки'}>
			{#if communityArchive}
				<a href="{base}/">{language === 'en' ? 'Home' : 'На главную'}</a>
				{#if listParams.get('catalog') === 'records'}
					<span aria-hidden="true">/</span><a href={`${base}/?${listParams}#entry-${page.params.slug}`}>{language === 'en' ? 'Back to recordings' : 'К списку записей'}</a>
				{/if}
				{#if collectionReturn}
					<span aria-hidden="true">/</span><a href={collectionReturn}>{language === 'en' ? 'Collection results' : 'К результатам коллекции'}</a>
				{/if}
				{#if archiveReturn}
					<span aria-hidden="true">/</span><a href={archiveReturn}>{language === 'en' ? 'Back to search results' : 'К результатам поиска'}</a>
				{/if}
				{#if collection}<span aria-hidden="true">/</span>{/if}
			{:else if !collection?.isolated}
				<a href="{base}/{collection?.archived ? 'archive/' : ''}">{language === 'en' ? (collection?.archived ? 'Archive' : 'Catalog') : (collection?.archived ? 'Архив' : 'Каталог')}</a>{#if collection}<span aria-hidden="true">/</span>{/if}
			{/if}
			{#if collection}
				<a href="{base}/collections/{collection.slug}/">{collection.title}</a>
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
