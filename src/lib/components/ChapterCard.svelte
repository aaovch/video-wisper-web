<script lang="ts">
	import { Button } from '@ui-sdk/svelte/button';
	import type { Chapter } from '#lib/types.ts';
	import { highlightParts } from '#lib/text-highlight.ts';
	import { formatTime } from '#lib/utils.ts';
	import ArrowRight from 'phosphor-svelte/lib/ArrowRight';
	import Play from 'phosphor-svelte/lib/Play';

	let {
		chapter,
		index,
		onSeek,
		playing = false,
		live = false,
		highlight = '',
		searchSelected = false,
		transcriptAvailable = false,
		onOpenTranscript,
		language = 'ru'
	}: {
		chapter: Chapter;
		index: number;
		onSeek?: (start: number) => void;
		playing?: boolean;
		live?: boolean;
		highlight?: string;
		searchSelected?: boolean;
		transcriptAvailable?: boolean;
		onOpenTranscript?: (trigger: HTMLButtonElement) => void;
		language?: 'ru' | 'en';
	} = $props();
	const firstMatch = $derived.by(() => {
		if (!searchSelected || !highlight) return null;
		const fields = [chapter.title, chapter.summary, ...chapter.theses];
		for (const [index, text] of fields.entries()) {
			const parts = highlightParts(text, highlight);
			const match = parts.findIndex(part => part.match);
			if (match >= 0) return { index, parts, match };
		}
		return null;
	});
</script>

{#snippet chapterText(text: string, index: number)}
	{#if firstMatch?.index === index}
		{#each firstMatch.parts as part, i (i)}{#if i === firstMatch.match}<mark>{part.text}</mark>{:else}{part.text}{/if}{/each}
	{:else}{text}{/if}
{/snippet}

<article class="chapter" class:playing class:search-selected={searchSelected} id="ch-{index + 1}">
	<h3 class="title" tabindex="-1">
		<a class="chapter-link" href="#ch-{index + 1}" title={language === 'en' ? 'Link to this chapter' : 'Ссылка на эту главу'}>
			<span class="num">{index + 1}.</span> {@render chapterText(chapter.title, 0)}
		</a>
	</h3>
	<p class="summary">
		{@render chapterText(chapter.summary, 1)}
	</p>

	{#if chapter.theses.length}
		<ul class="theses">
			{#each chapter.theses as thesis, i (thesis)}
				<li>
					{@render chapterText(thesis, i + 2)}
				</li>
			{/each}
		</ul>
	{/if}
	<div class="chapter-actions">
		{#if onSeek}
			<Button type="button" aria-label={`${language === 'en' ? 'Watch from' : 'Смотреть с'} ${formatTime(chapter.start)} · ${chapter.title}`} onclick={() => onSeek?.(chapter.start)} title={language === 'en' ? 'Watch from this point' : 'Смотреть с этого момента'}>
				{#snippet render({ props })}
					<button {...props} class="tc">
				<span class="tc-play" aria-hidden="true"><Play size={10} weight="fill" /></span>
				<span>{language === 'en' ? 'Watch from' : 'Смотреть с'} {formatTime(chapter.start)}</span>
			</button>
				{/snippet}
			</Button>
		{:else}
			<span class="tc tc-static">{language === 'en' ? 'Starts at' : 'Начало'} {formatTime(chapter.start)}</span>
		{/if}
		{#if playing}
			<span class="now" aria-label={language === 'en' ? (live ? 'Playing now' : 'Player paused here') : (live ? 'Сейчас воспроизводится' : 'Плеер остановлен здесь')}>
				{language === 'en' ? (live ? 'Now playing' : 'Paused') : (live ? 'Сейчас в видео' : 'Пауза')}</span>
		{/if}
	{#if transcriptAvailable && onOpenTranscript}
		<Button type="button" id="chapter-transcript-trigger-{index + 1}" aria-label={`${language === 'en' ? 'Read transcript' : 'Читать расшифровку'} · ${chapter.title}`} onclick={(event) => event.currentTarget instanceof HTMLButtonElement && onOpenTranscript?.(event.currentTarget)}>
			{#snippet render({ props })}
				<button {...props} class="read-transcript">
			<span>{language === 'en' ? 'Read transcript' : 'Читать расшифровку'}</span>
			<ArrowRight size={17} weight="bold" aria-hidden="true" />
		</button>
			{/snippet}
		</Button>
	{/if}
	</div>
</article>

<style>
	.chapter {
		overflow-wrap: anywhere;
		position: relative;
		padding: 26px 0;
		border-top: 1px solid var(--line);
		scroll-margin-top: calc(var(--recording-header-offset, 0px) + var(--search-context-height, 0px) + 20px);
	}


	.chapter-actions {
		flex-wrap: wrap;
		display: flex;
		align-items: center;
		gap: 0 18px;
		margin-top: 8px;
	}

	.now {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		font-family: var(--font-ui);
		font-size: var(--text-label);
		font-weight: 500;
		color: var(--ink-faint);
	}


	.chapter-link { color: inherit; text-decoration: none; }
	.chapter-link:hover, .chapter-link:focus-visible { text-decoration: underline; }
	/* Вертикальные отступы строчной ссылки расширяют зону нажатия, не сдвигая строки */
	@media (pointer: coarse) { .chapter-link { padding-block: 7px; } }
	.num { color: var(--ink-soft); font-size: 0.68em; font-weight: 400; font-variant-numeric: tabular-nums; }
	.tc { display: inline-flex; align-items: center; gap: 6px; min-height: var(--hit); padding: 0; border: 0; background: transparent; color: var(--accent-ink); font: 14px/1.4 var(--font-ui); font-variant-numeric: tabular-nums; }
	button.tc { cursor: pointer; }
	button.tc:hover { text-decoration: underline; }
	.tc-static { color: var(--ink-soft); }
	.tc-play { display: inline-flex; color: var(--ornament); }
	button.tc { font-weight: 600; font-variant-numeric: tabular-nums; }
	button.tc:focus-visible { outline: 2px solid var(--accent); outline-offset: 3px; }
	.title {
		font-size: clamp(23px, 2.6vw, 30px);
		font-weight: 500;
		margin: 0 0 6px;
		max-width: 26ch;
	}

	.read-transcript {
		display: inline-flex;
		align-items: center;
		gap: 9px;
		min-height: 44px;
		margin: 0;
		padding: 8px 2px;
		border: 0;
		background: transparent;
		color: var(--ink-soft);
		font: 14px/1.4 var(--font-ui);
		cursor: pointer;
	}

	.read-transcript :global(svg) { transition: transform 0.18s ease; }
	.read-transcript:hover :global(svg) { transform: translateX(4px); }
	.read-transcript:focus-visible { outline: 3px solid var(--focus); outline-offset: 3px; border-radius: 3px; }

	.summary, .theses li { text-wrap: pretty; }
	.summary {
		margin: 0;
		font-size: 19px;
		color: var(--ink-soft);
		max-width: var(--measure);
	}

	.theses {
		margin: 12px 0 0;
		padding: 0;
		list-style: none;
		display: flex;
		flex-direction: column;
		gap: 9px;
		max-width: var(--measure);
	}

	.theses li {
		position: relative;
		padding-left: 20px;
		font-weight: 400;
		font-size: 17px;
		line-height: 1.5;
	}

	.theses li::before {
		content: '';
		position: absolute;
		left: 2px;
		top: 0.62em;
		width: 9px;
		height: 1px;
		background: var(--line-strong);
	}

	mark {
		background: none;
		color: inherit;
		text-decoration: underline;
		text-decoration-color: var(--accent);
		text-decoration-thickness: 1px;
		text-underline-offset: 0.16em;
	}
</style>
