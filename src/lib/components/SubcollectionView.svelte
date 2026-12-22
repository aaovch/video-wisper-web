<script lang="ts">
	import { recordingSubject, subjectIcon } from '#lib/archive-artwork.ts';
	import WeaponIcon from './WeaponIcon.svelte';
	import { creditLine, recordingCredits } from '#lib/recording-details.ts';
	import { collections, getCollection, isPrivateReport } from '#lib/data/collections.ts';
	import { reportQuery } from '#lib/catalog-navigation.ts';
	import ArrowRight from 'phosphor-svelte/lib/ArrowRight';
	import LockKey from 'phosphor-svelte/lib/LockKey';
	import Play from 'phosphor-svelte/lib/Play';
	import { resolve } from '$app/paths';
	import { archiveBase } from '#lib/archive-base.ts';
	const base = archiveBase();
	import { catalogCover } from '#lib/catalog-cover.ts';
	import { canAccessReport } from '#lib/data/collections.ts';
	import type { Subcollection } from '#lib/data/subcollections.ts';
	import { lock } from '#lib/lock.svelte.ts';
	import type { ReportSummary } from '#lib/types.ts';
	import { formatDuration, getVideoPosterUrl, russianPlural } from '#lib/utils.ts';

	let { collectionState = '', subcollection, originalItems, reports, language = 'ru' }: {
		subcollection: Subcollection; collectionState?: string; originalItems: string[]; reports: ReportSummary[];
		language?: 'ru' | 'en';
	} = $props();
	const parent = $derived(getCollection(subcollection.parentSlug));
	const course = $derived(subcollection.kind === 'course');
	const numbered = $derived(subcollection.numbered !== false);
	const bySlug = $derived(new Map(reports.map(report => [report.slug, report])));
	const lessons = $derived(originalItems.flatMap(slug => {
		const report = bySlug.get(slug);
		return report ? [report] : [];
	}));
	const duration = $derived(lessons.reduce((sum, report) => sum + report.duration, 0));
	const open = $derived(originalItems.every(slug => canAccessReport(slug, lock.unlocked)));
	let failedPosters = $state<Record<string, string[]>>({});
	function posterFor(report: ReportSummary) {
		return [catalogCover(report.slug), getVideoPosterUrl(report.video, base)]
			.find(src => src && !failedPosters[report.slug]?.includes(src));
	}
</script>

<div class="subcollection" data-subcollection-id={subcollection.id}>
	<header class="subcollection-heading">
		<h2><WeaponIcon name={subcollection.title} heading />{subcollection.displayTitle ?? subcollection.title}</h2>
		{#if subcollection.subtitle}<p class="subcollection-subtitle">{subcollection.subtitle}</p>{/if}
		<p class="subcollection-meta">
			{#if course}<span>{language === 'en' ? 'Course' : 'Курс'}</span>{/if}
			<span>{originalItems.length} {language === 'en' ? (course ? 'parts' : 'recordings') : russianPlural(originalItems.length, course ? ['часть', 'части', 'частей'] : ['запись', 'записи', 'записей'])}</span>
			<span>{formatDuration(duration, language)}</span>
		</p>
		{#if open}<p class="subcollection-access">{language === 'en' ? 'All recordings are accessible' : (course ? 'Все части доступны' : 'Все записи доступны')}</p>{/if}
		{#if subcollection.items.length !== originalItems.length}
			<p class="subcollection-filtered">{language === 'en' ? `Showing ${subcollection.items.length} of ${originalItems.length}` : `Показано ${subcollection.items.length} из ${originalItems.length}`}</p>
		{/if}
	</header>
	<ol class="lessons" aria-label={language === 'en' ? 'Subcollection recordings' : 'Записи подколлекции'}>
		{#each subcollection.items as slug (slug)}
			{@const report = bySlug.get(slug)}
			{@const ordinal = originalItems.indexOf(slug) + 1}
			{@const accessible = canAccessReport(slug, lock.unlocked)}
			{#if report}
				{@const poster = posterFor(report)}
				{@const byline = creditLine(recordingCredits(slug, collections), [subcollection.displayTitle ?? subcollection.title])}
				{@const hasSynopsis = !accessible && !isPrivateReport(slug, collections)}
				{@const lessonHref = resolve('/reports/[slug]', { slug }).replace(/\/$/, '') + '/?' + reportQuery(subcollection.parentSlug, collectionState) + '&fromSection=' + encodeURIComponent(subcollection.anchor)}
				<li class:with-synopsis={hasSynopsis} value={ordinal} id={`entry-${subcollection.anchor}-${slug}`}>
					<a class="lesson" href={lessonHref}>
						<span class="lesson-preview">
							{#if poster}
								<img src={poster} alt="" width="160" height="90" loading="lazy" decoding="async" onerror={() => {
									failedPosters[slug] = [...(failedPosters[slug] ?? []), poster];
								}} />
							{:else}<Play size={20} aria-hidden="true" />{/if}
						</span>
						<span class="lesson-copy" class:unnumbered={!numbered}>
							{#if numbered}<span class="lesson-number" aria-hidden="true">{String(ordinal).padStart(2, '0')}</span>{/if}
							<span class="lesson-title" id={'lesson-' + subcollection.anchor + '-' + slug}>{#if numbered}<span class="sr-only">{language === 'en' ? (course ? 'Part' : 'Recording') : (course ? 'Часть' : 'Запись')} {ordinal}. </span>{/if}{#if !subjectIcon(subcollection.title)}<WeaponIcon name={recordingSubject(slug, parent)} size="title" tooltip />{/if}{subcollection.itemTitles?.[slug] ?? report.title}{#if byline}<span class="lesson-byline">{byline}</span>{/if}</span>
						</span>
						<span class="lesson-meta" class:unnumbered={!numbered}>{formatDuration(report.duration, language)}{#if !accessible}<span class="lesson-locked"><LockKey size={14} aria-hidden="true" />{language === 'en' ? 'Key required' : 'По ключу'}</span>{/if}</span>
						<ArrowRight size={18} class="lesson-arrow" aria-hidden="true" />
					</a>
					{#if hasSynopsis}
						<a class="synopsis-link" href={lessonHref + '#public-synopsis'} aria-describedby={'lesson-' + subcollection.anchor + '-' + slug}>{language === 'en' ? 'Read synopsis' : 'Читать пересказ'}</a>
					{/if}
				</li>
			{/if}
		{/each}
	</ol>
</div>

<style>
	.with-synopsis .lesson { padding-bottom: 0; }
	.synopsis-link {
		display: inline-flex;
		align-items: center;
		margin-inline-start: calc(104px + var(--space-4));
		min-height: 44px;
		font: 600 14px/1.4 var(--font-ui);
		color: var(--accent-ink);
		text-underline-offset: 3px;
	}
	@media (max-width: 480px) {
		.synopsis-link { margin-inline-start: calc(88px + var(--space-3)); }
	}
	.subcollection { display: grid; grid-template-columns: minmax(220px, 0.8fr) minmax(0, 1.5fr); gap: var(--space-16); }
	h2 { margin: 0; color: var(--ink); font-size: clamp(28px, 2.6vw, 34px); line-height: 1.18; font-weight: 400; text-wrap: balance; }
	.subcollection-subtitle { margin: var(--space-4) 0 0; max-width: 28ch; color: var(--ink-soft); font-size: 19px; line-height: 1.45; }
	.subcollection-meta { display: flex; flex-wrap: wrap; gap: var(--space-2) var(--space-4); margin: var(--space-6) 0 0; color: var(--ink-soft); font: 14px/1.5 var(--font-ui); }
	.subcollection-access, .subcollection-filtered { margin: var(--space-2) 0 0; color: var(--ink-soft); font: 14px/1.5 var(--font-ui); }
	.lessons { list-style: none; margin: 0; padding: 0; }
	.lessons { display: grid; gap: var(--space-2); }
	.lesson { display: grid; grid-template-columns: 104px minmax(0, 1fr) auto 18px; align-items: center; gap: var(--space-4); min-height: 60px; padding: var(--space-2) 0; color: var(--ink); text-decoration: none; }
	.lesson-preview { display: grid; place-items: center; aspect-ratio: 16 / 9; overflow: hidden; background: var(--paper-2); color: var(--ink-soft); }
	.lesson-preview img { display: block; width: 100%; height: 100%; object-fit: cover; }
	.lesson-copy { display: grid; grid-template-columns: 24px minmax(0, 1fr); align-items: baseline; gap: var(--space-2); }
	.lesson-copy.unnumbered { grid-template-columns: minmax(0, 1fr); }
	.lesson-number { color: var(--accent-ink); font: 14px/1.5 var(--font-ui); font-variant-numeric: tabular-nums; }
	.lesson-title { font-size: 20px; line-height: 1.35; }
	.lesson-byline { display: block; margin-top: 2px; font: 14px/1.45 var(--font-ui); color: var(--ink-soft); }
	.lesson-meta { display: grid; gap: var(--space-1); text-align: right; white-space: nowrap; color: var(--ink-soft); font: 14px/1.5 var(--font-ui); font-variant-numeric: tabular-nums; }
	.lesson-locked { display: flex; align-items: center; justify-content: end; gap: var(--space-1); }
	.lesson :global(.lesson-arrow) { color: var(--accent-ink); }
	.lesson:hover .lesson-title { color: var(--accent-ink); text-decoration: underline; text-underline-offset: 4px; }
	.lesson:focus-visible { outline: 2px solid var(--focus); outline-offset: 4px; border-radius: var(--radius-sm); }
	.sr-only { position: absolute; width: 1px; height: 1px; padding: 0; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
	@media (max-width: 800px) {
		.subcollection { grid-template-columns: 1fr; gap: var(--space-4); }
		.subcollection-heading { max-width: 520px; }
		h2 { max-width: 21ch; }
		.subcollection-subtitle { max-width: none; margin-top: var(--space-3); font-size: 18px; }
		.subcollection-meta { margin-top: var(--space-4); }
	}
	@media (max-width: 480px) {
		.lesson { grid-template-columns: 88px minmax(0, 1fr); gap: var(--space-1) var(--space-3); }
		.lesson-preview { grid-row: 1 / span 2; }
		.lesson-title { font-size: 18px; }
		.lesson-copy { grid-column: 2; grid-template-columns: 20px minmax(0, 1fr); gap: var(--space-1); }
		.lesson-meta { grid-column: 2; padding-left: 24px; text-align: left; font-size: 13px; }
		.lesson-meta.unnumbered { padding-left: 0; }
		.lesson-locked { justify-content: start; }
		.lesson :global(.lesson-arrow) { display: none; }
	}
</style>
