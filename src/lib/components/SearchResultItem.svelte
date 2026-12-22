<script lang="ts">
	import WeaponIcon from './WeaponIcon.svelte';
	import { searchSubject } from '#lib/archive-artwork.ts';
	import { creditLine, recordingCredits } from '#lib/recording-details.ts';
	import { collections } from '#lib/data/collections.ts';
	import LockKey from 'phosphor-svelte/lib/LockKey';
	import Play from 'phosphor-svelte/lib/Play';
	import SearchMatchNote from '#lib/components/SearchMatchNote.svelte';
	import SearchSourceLinks from '#lib/components/SearchSourceLinks.svelte';
	import { highlightParts } from '#lib/text-highlight.ts';
	import { withoutTitleEcho } from '#lib/title-echo.ts';
	import { formatTime } from '#lib/utils.ts';
	import type { SearchTransitionTarget } from '#lib/analytics.ts';
	import { searchResultTarget } from '#lib/search-analytics.ts';
	import type { SearchHit, SearchScope } from '#lib/search-types.ts';

	let {
		hit,
		query,
		scope,
		layout = 'scoped',
		showReportTitle = true,
		locked = false,

		active = false,
		language = 'ru',
		id,
		onTrack,
		hrefFor,
		onOpen
	}: {
		hit: SearchHit;
		query: string;
		scope?: SearchScope;
		layout?: 'archive' | 'scoped' | 'report';
		showReportTitle?: boolean;
		locked?: boolean;

		active?: boolean;
		language?: 'ru' | 'en';
		id?: string;
		onTrack: (target: SearchTransitionTarget) => void;
		hrefFor: (hit: SearchHit, seek?: boolean) => string;
		onOpen: (event: MouseEvent, hit: SearchHit, seek: boolean) => void;
	} = $props();
	const subject = $derived(showReportTitle && (locked || hit.kind === 'report' || hit.kind === 'overview')
		? searchSubject(hit.reportSlug, collections) : undefined);
	const byline = $derived(showReportTitle && (locked || hit.kind === 'report' || hit.kind === 'overview')
		? creditLine(recordingCredits(hit.reportSlug, collections)) : '');
	const kindNames = { report: 'Запись', overview: 'Обзор записи', chapter: 'Глава', thesis: 'Тезис', transcript: 'Расшифровка', material: 'Дополнительный материал' };

	function activate(event: MouseEvent, seek: boolean) {
		onTrack(searchResultTarget(hit, locked));
		onOpen(event, hit, seek);
	}

	function onAuxClick(event: MouseEvent) {
		if (event.button === 1) onTrack(searchResultTarget(hit, locked));
	}
</script>

<li {id} class:archive-row={layout === 'archive'} class:active class:locked class:report-layout={layout === 'report'}>
	<div class="copy">
		{#if locked}
			<p class="breadcrumb locked-label"><LockKey size={16} weight="regular" aria-hidden="true" /> {language === 'en' ? 'Public synopsis · Video requires a key' : 'Пересказ открыт · Видео по ключу'}</p>
			<h3><a data-action="title" href={hrefFor(hit)} onclick={(event) => activate(event, false)} onauxclick={onAuxClick}><WeaponIcon name={subject} size="title" tooltip />{hit.reportTitle}</a></h3>
			{#if byline}<p class="breadcrumb">{byline}</p>{/if}
			<p class="snippet locked-copy">{#each highlightParts(hit.snippet, query) as part, i (i)}{#if part.match}<mark>{part.text}</mark>{:else}{part.text}{/if}{/each}</p>
		{:else}
			{#if layout === 'archive'}<p class="breadcrumb">{kindNames[hit.kind]}{#if showReportTitle && hit.reportTitle !== hit.title}{' · ' + hit.reportTitle}{/if}</p>
			{:else if showReportTitle && hit.reportTitle !== hit.title}<p class="breadcrumb">{hit.reportTitle}</p>{/if}
			{#snippet title()}{#each highlightParts(hit.title, query) as part, i (i)}{#if part.match}<mark>{part.text}</mark>{:else}{part.text}{/if}{/each}{/snippet}
			<h3><a data-action="title" href={hrefFor(hit)} aria-label={hit.title} onclick={(event) => activate(event, false)} onauxclick={onAuxClick}><WeaponIcon name={subject} size="title" tooltip />{@render title()}</a></h3>
			{#if byline}<p class="breadcrumb">{byline}</p>{/if}
			<SearchMatchNote {hit} {query} {language} />
			<p class="snippet">
				{#each highlightParts(withoutTitleEcho(hit.snippet, hit.title), query) as part, i (i)}
					{#if part.match}<mark>{part.text}</mark>{:else}{part.text}{/if}
				{/each}
			</p>
			<SearchSourceLinks {hit} {scope} {language} onOpen={() => onTrack('chapter')} />
		{/if}
	</div>
	{#if !locked && hit.start != null}
		<div class="actions">
			<a data-action="watch" class="watch" href={hrefFor(hit, true)} onclick={(event) => activate(event, true)} onauxclick={onAuxClick}>
				<Play size={17} aria-hidden="true" /> {language === 'en' ? 'Watch from' : 'Смотреть с'} {formatTime(hit.start)}
			</a>
		</div>
	{/if}
</li>

<style>
	li { padding: 24px 0; border-bottom: 1px solid var(--line); }
	li.active { outline: 2px solid var(--focus); outline-offset: 4px; }
	
	.breadcrumb { margin: 0 0 6px; color: var(--ink-soft); font: 14px/1.45 var(--font-ui); }
	.locked-label, .actions, .actions a { display: flex; align-items: center; gap: 8px; }
	h3 { margin: 0 0 8px; font-size: clamp(21px, 2vw, 24px); line-height: 1.2; }
	h3 a { color: inherit; text-decoration: underline; text-decoration-color: var(--line); text-underline-offset: .14em; }
	h3 a:hover { text-decoration: underline; }
	.snippet { max-width: var(--measure); margin: 0; color: var(--ink-soft); font-size: 18px; line-height: 1.5; }
	mark { color: var(--mark-ink); background: var(--mark); }
	.actions { flex-wrap: wrap; gap: 8px 20px; margin-top: 12px; }
	.actions a { min-height: var(--hit); font: var(--text-control)/1.4 var(--font-ui); text-underline-offset: 3px; }
	.actions a:hover { text-decoration: underline; }
	.actions .watch { color: var(--accent-ink); white-space: nowrap; font-variant-numeric: tabular-nums; }
	.archive-row { padding-block: 14px 10px; scroll-margin-top: 5rem; }
	.archive-row .actions { margin-top: 4px; }
	.archive-row .breadcrumb { margin-bottom: 3px; }
	.archive-row h3 { margin-bottom: 4px; }
	.archive-row a:focus-visible { outline: 2px solid var(--focus); outline-offset: 3px; scroll-margin-block: 6rem 2rem; }
</style>
