<script lang="ts">
	import WeaponIcon from './WeaponIcon.svelte';
	import { recordingSubject } from '#lib/archive-artwork.ts';
	import { reportQuery } from '#lib/catalog-navigation.ts';
	import '#lib/styles/collection.css';
	import { catalogCover } from '#lib/catalog-cover.ts';
	import { archiveBase } from '#lib/archive-base.ts';
	const base = archiveBase();
	import { communityArchive } from '#lib/site.ts';
	import Lock from './Lock.svelte';
	import LockKeyOpen from 'phosphor-svelte/lib/LockKeyOpen';
	import LockKey from 'phosphor-svelte/lib/LockKey';
	import ArrowRight from 'phosphor-svelte/lib/ArrowRight';
	import Clock from 'phosphor-svelte/lib/Clock';
	import ListBullets from 'phosphor-svelte/lib/ListBullets';
	import type { ReportSummary } from '#lib/types.ts';
	import { reportGate, getCollection, isPrivateReport, collections } from '#lib/data/collections.ts';
	import { lock } from '#lib/lock.svelte.ts';
	import { formatDuration, getVideoPosterUrl, russianPlural } from '#lib/utils.ts';
	import { reportOverview } from '#lib/report-overview.js';

	let {
		report,
		index,
		collectionSlug,
		collectionState = '', byline, collectionTitle, numbered = true, single = false, language = 'ru', compact = false, titleOverride
	}: { report: ReportSummary; index: number; collectionSlug: string; collectionTitle?: string; collectionState?: string; numbered?: boolean; single?: boolean; byline?: string; language?: 'ru' | 'en'; compact?: boolean; titleOverride?: string } = $props();

	const subject = $derived(recordingSubject(report.slug, getCollection(collectionSlug)));
	const chosenCover = $derived(catalogCover(report.slug));
	const sourcePoster = $derived(getVideoPosterUrl(report.video, base));
	let failedCover = $state<string | null>(null);
	const posterUrl = $derived(chosenCover && chosenCover !== failedCover ? chosenCover : sourcePoster);
	const gate = $derived(reportGate(report.slug));
	const locked = $derived(gate.length > 0 && !gate.some((target) => lock.isUnlocked(target)));
	const showKeyForm = $derived(locked && !compact);
	const hasSynopsis = $derived(locked && !isPrivateReport(report.slug, collections));
	const href = $derived(`${base}/reports/${report.slug}/?${reportQuery(collectionSlug, collectionState)}`);
	const synopsis = $derived(reportOverview(report).join(' '));
	const displayTitle = $derived.by(() => {
		if (collectionTitle) {
			for (const separator of [' – ', ' — ', ' | ', ' - ']) {
				for (const name of [collectionTitle, byline]) {
					if (!name) continue;
					const suffix = separator + name;
					if (report.title.endsWith(suffix) && report.title.length > suffix.length) return report.title.slice(0, -suffix.length);
				}
			}
		}
		return report.title;
	});
	const description = $derived(synopsis || report.subtitle || '');
	const titleId = $props.id();
	let failedPoster = $state<string | null>(null);
	const showPoster = $derived(posterUrl && posterUrl !== failedPoster);
</script>

<a class="entry" class:in-collection={!!collectionTitle} {href} aria-labelledby={titleId}>
	{#if collectionTitle}<h3 id={titleId}><WeaponIcon name={subject} size="title" tooltip />{displayTitle}</h3>{/if}
	{#if showPoster}
		<div class="thumb">
			<img src={posterUrl ?? undefined} alt="" loading="lazy" decoding="async" onerror={(event) => {
				const src = event.currentTarget.getAttribute('src');
				if (src === chosenCover) failedCover = src;
				else failedPoster = src;
			}} />
			{#if !collectionTitle && communityArchive && gate.length}<span class="play" aria-hidden="true">{#if locked}<LockKey size={24} />{:else}<LockKeyOpen size={24} />{/if}</span>{/if}
		</div>
	{/if}
	<div class="body">
		<div class="meta mono">
			{#if numbered && (!showPoster || collectionTitle)}
				<span aria-hidden="true">{String(index).padStart(2, '0')}
					{#if !collectionTitle && communityArchive && locked}<LockKey size={14} />{:else if !collectionTitle && communityArchive && gate.length}<LockKeyOpen size={14} />{/if}
				</span>
			{/if}
			<span>{#if !collectionTitle}<Clock size={14} />{/if} {formatDuration(report.duration, language)}</span>
			<span>{#if !collectionTitle}<ListBullets size={14} />{/if} {report.chapterCount} {language === 'en' ? (report.chapterCount === 1 ? 'chapter' : 'chapters') : russianPlural(report.chapterCount, ['глава', 'главы', 'глав'])}</span>
			{#if collectionTitle && communityArchive && gate.length}
				<span>{locked ? (language === 'en' ? 'Video requires a key' : 'Видео по ключу') : (language === 'en' ? 'Unlocked' : 'Доступ открыт')}</span>
			{/if}
		</div>
		{#if !collectionTitle}<h3 id={titleId}><WeaponIcon name={subject} size="title" tooltip />{report.title}</h3>{/if}
		{#if !collectionTitle && communityArchive && gate.length && !locked}<span class="sr-access">{language === 'en' ? 'Unlocked' : 'Открыто по ключу'}</span>{/if}
		{#if byline}<p class="byline">{byline}</p>{/if}
		<p class="subtitle" class:full={single}>{description}</p>
		{#if !locked}<ul class="leads">
			{#each report.overview_theses.slice(0, 2) as thesis (thesis)}
				<li>{thesis}</li>
			{/each}
		</ul>{/if}
		{#if !collectionTitle && !locked}<span class="open">{language === 'en' ? (locked ? 'Video requires a key' : 'Open report') : (locked ? 'Видео по ключу' : 'Открыть отчёт')} <ArrowRight size={18} /></span>{/if}
	</div>
</a>
{#if hasSynopsis || showKeyForm}
	<div class="record-key">
		{#if hasSynopsis}
			<a class="synopsis-link" href={href + '#public-synopsis'} aria-describedby={titleId}>{language === 'en' ? 'Read synopsis' : 'Читать пересказ'}</a>
		{/if}
		{#if showKeyForm}
			<Lock embedded compact targets={gate} destination={href} {language} describedBy={titleId} />
		{/if}
	</div>
{/if}

<style>
	.record-key {
		display: flex;
		flex-wrap: wrap;
		align-items: start;
		justify-content: space-between;
		column-gap: 12px;
		padding-bottom: 8px;
		border-bottom: 1px solid var(--line);
	}
	.record-key :global(.gate-wrap.compact:has(details[open])) { flex-basis: 100%; }
	.record-key :global(.gate-wrap.compact) { min-width: 0; max-width: 100%; }
	.record-key :global(.gate-wrap.compact:not(:has(details[open])) .gate) { container-type: normal; border: 0; padding: 0; background: transparent; }
	.record-key :global(.key-disclosure > summary) { white-space: nowrap; color: var(--ink-soft); font-size: 14px; }
	.synopsis-link { display: inline-flex; align-items: center; min-height: 44px; font: 600 14px/1.4 var(--font-ui); color: var(--accent-ink); text-underline-offset: 3px; }
	.entry:has(+ .record-key) { height: auto; padding-bottom: 8px; border-bottom: 0; }
	.sr-access { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
	.byline { margin: 0 0 6px; color: var(--ink-faint); font: 14px/1.45 var(--font-ui); }
	.entry {
		display: flex;
		flex-direction: column;
		height: 100%;
		color: var(--ink);
		border-bottom: 1px solid var(--line);
		padding: 0 0 18px;
		transition: border-color 0.2s ease;
	}

	.entry:hover { border-bottom-color: var(--accent); }

	.thumb {
		position: relative;
		aspect-ratio: 16 / 9;
		background: var(--paper-2);
		overflow: hidden;
	}

	.thumb img { width: 100%; height: 100%; object-fit: cover; transition: transform 0.3s ease; }
	.entry:hover .thumb img { transform: scale(1.018); }


	.play {
		position: absolute;
		left: 12px;
		bottom: 12px;
		width: 40px;
		height: 40px;
		display: grid;
		place-items: center;
		color: var(--paper);
		background: color-mix(in srgb, var(--ink) 78%, transparent);
		border: 1px solid color-mix(in srgb, var(--paper) 45%, transparent);
		border-radius: 50%;
		transition: background 0.2s ease, transform 0.2s ease;
	}

	.entry:hover .play { background: var(--accent); transform: translateY(-2px); }
	.body { display: flex; flex: 1; flex-direction: column; padding-top: 10px; }

	.meta { display: flex; flex-wrap: wrap; gap: 7px 14px; color: var(--ink-faint); font: 14px/1.45 var(--font-ui); letter-spacing: normal; text-transform: none; }
	.meta span { display: inline-flex; align-items: center; gap: 6px; }

	h3 {
		display: -webkit-box;
		margin: 9px 0 6px;
		overflow: hidden;
		font-size: clamp(22px, 1.8vw, 25px);
		font-weight: 500;
		line-height: 1.1;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		line-clamp: 2;
	}
	.entry:hover h3 { color: var(--accent-ink); }

	.subtitle {
		display: -webkit-box;
		margin: 0 0 13px;
		overflow: hidden;
		color: var(--ink-soft);
		font-size: 14.5px;
		line-height: 1.4;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		line-clamp: 2;
	}

	.leads { display: none; }
	.leads li { position: relative; padding-left: 18px; color: var(--ink-soft); font-size: 14.5px; line-height: 1.45; }
	.leads li::before { content: ''; position: absolute; left: 1px; top: 0.68em; width: 8px; height: 1px; background: var(--accent); }

	.open { display: inline-flex; align-items: center; gap: 8px; margin-top: auto; color: var(--accent); font-family: var(--font-mono); font: 14px/1.45 var(--font-ui); }
	.open :global(svg) { transition: transform 0.2s ease; }
	.entry:hover .open :global(svg) { transform: translateX(4px); }

	@media (max-width: 760px) {
		.entry { padding-bottom: 20px; }
		h3 { font-size: 25px; -webkit-line-clamp: 3; line-clamp: 3; }
		.subtitle { font-size: 16px; -webkit-line-clamp: 3; line-clamp: 3; }
	}

	.in-collection { display: grid; grid-template-columns: auto minmax(0, 1fr); align-content: start; align-items: center; gap: 6px 12px; height: auto; }
	.in-collection .body { display: contents; }
	.in-collection > h3, .in-collection :is(.subtitle, .byline, .meta) { grid-column: 1 / -1; }
	.in-collection > h3 { font-size: clamp(20px, 1.55vw, 22px); display: block; align-self: start; overflow: visible; margin: 0; }
	.in-collection .thumb { width: clamp(76px, 9vw, 112px); }
	.in-collection:has(.thumb) .meta { grid-column: 2; }
	.in-collection .subtitle { align-self: start; margin: 0; }
	.in-collection .meta { gap: 2px 6px; }
	.in-collection .meta > span + span::before { content: '·'; }
	@media (max-width: 600px) {
		.in-collection { padding-bottom: 14px; }
		.in-collection .subtitle { -webkit-line-clamp: 2; line-clamp: 2; }
	}
	.in-collection .subtitle.full {
		display: block;
		max-width: 66ch;
		line-height: 1.5;
		-webkit-line-clamp: unset;
		line-clamp: unset;
	}
</style>
