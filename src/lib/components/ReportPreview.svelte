<script lang="ts">
	import RecordingHeader from './RecordingHeader.svelte';
	import RecordingOverview from './RecordingOverview.svelte';
	import '#lib/styles/collection.css';

	import Lock from './Lock.svelte';
	import { reportOverview } from '#lib/report-overview.js';
	import { russianPlural } from '#lib/utils.ts';
	import { publicReportPreview } from '#lib/data/report-preview.js';
	import { collections } from '#lib/data/collections.ts';
	import type { AccessTarget, Collection } from '#lib/data/collections.ts';
	import type { Report } from '#lib/types.ts';
	let { report, targets, collection, archiveReturn, collectionReturn, language = 'ru' }: {
		report: Report; targets: AccessTarget[]; collection?: Collection; archiveReturn?: string; collectionReturn?: string; language?: 'ru' | 'en';
	} = $props();
	const synopsis = $derived(reportOverview(report).join(' '));
	const preview = $derived(report.preview ?? publicReportPreview(report, collections).preview);
	const chapterCount = $derived(report.chapterCount ?? report.chapters.length);
</script>

<article class="container preview recording-surface">
	<RecordingHeader slug={report.slug} title={report.title} duration={report.duration} {collection} {collectionReturn} {archiveReturn} {language}>
		{#snippet meta()}
			{#if chapterCount}<span>{chapterCount} {language === 'en' ? 'chapters' : russianPlural(chapterCount, ['глава', 'главы', 'глав'])}</span>{/if}
			{#if preview?.exerciseCount}<span>{preview.exerciseCount} {language === 'en' ? 'exercises' : russianPlural(preview.exerciseCount, ['упражнение', 'упражнения', 'упражнений'])}</span>{/if}
		{/snippet}
	</RecordingHeader>
	<p class="preview-guide">
		<a href="#public-synopsis">{language === 'en' ? 'Read synopsis' : 'Читать пересказ'}</a>
		<span>{language === 'en' ? 'No key needed' : 'Без ключа'}{#if preview?.topics.length} · {preview.topics.length} {language === 'en' ? (preview.topics.length === 1 ? 'topic' : 'topics') : russianPlural(preview.topics.length, ['тема', 'темы', 'тем'])}{/if}</span>
	</p>
	<div id="recording-access" tabindex="-1"><Lock embedded {targets} {language}
		title={language === 'en' ? 'Open the full recording' : 'Открыть полную запись'}
		subtitle={language === 'en' ? 'Enter the key for this recording or its collection.' : 'Введите ключ этой записи или коллекции.'}
	/></div>
	<div class="overview-wrap" id="public-synopsis" tabindex="-1"><RecordingOverview text={synopsis || report.subtitle || ''} {language} /></div>
	{#if preview?.topics.length}
		<section class="inside" aria-labelledby="preview-topics-title">
			<h2 id="preview-topics-title">{language === 'en' ? 'Inside the recording' : 'Что разбирается в записи'}</h2>
			<ol>
				{#each preview.topics as topic, index (topic)}
					<li><span class="number" aria-hidden="true">{String(index + 1).padStart(2, '0')}</span><span>{topic}</span></li>
				{/each}
			</ol>
		</section>
	{/if}
</article>

<style>
	.preview-guide { display: flex; align-items: center; flex-wrap: wrap; gap: 0 14px; color: var(--ink-soft); font: 14px/1.45 var(--font-ui); margin: 8px 0 0; }
	.preview-guide a { display: inline-flex; align-items: center; min-height: 44px; color: var(--accent-ink); font-weight: 600; text-underline-offset: 3px; }
	#public-synopsis, #recording-access { scroll-margin-top: calc(var(--masthead-offset, 60px) + 16px); }
	#recording-access :global(.gate-wrap.embedded .gate) { margin-top: 4px; }
	h2 { overflow-wrap: anywhere; }
	.preview { max-width: 900px; padding-block: 28px 64px; }
	.inside { margin-top: 32px; padding-top: 24px; border-top: 1px solid var(--line); }
	.inside ol { margin: 16px 0; padding: 0; list-style: none; }
	.inside li { display: grid; grid-template-columns: 28px minmax(0, 1fr); gap: 14px; padding: 12px 0; border-bottom: 1px solid var(--line); font-size: 20px; line-height: 1.35; }
	.number { color: var(--accent); font: 14px/1.8 var(--font-ui); }
	.overview-wrap { margin-top: 32px; }
	h2 { margin-bottom: 12px; font-size: 28px; }
</style>
