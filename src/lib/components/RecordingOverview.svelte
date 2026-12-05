<script lang="ts">
	import { highlightParts } from '#lib/text-highlight.ts';
	let { text, query = '', selected = false, language }: { text: string; query?: string; selected?: boolean; language: 'ru' | 'en' } = $props();
</script>
<section class="overview" class:selected aria-labelledby="overview-title">
	<h2 id="overview-title">{language === 'en' ? 'About the video' : 'Кратко о видео'}</h2>
	<p>{#each highlightParts(text, query) as part}{#if part.match}<mark>{part.text}</mark>{:else}{part.text}{/if}{/each}</p>
</section>
<style>
	.overview { min-width: 0; }
	h2 { margin: 0; font: 400 clamp(24px, 3vw, 32px)/1.2 var(--font-display); scroll-margin-top: calc(var(--search-context-height, 0px) + 20px); }
	p { margin: 12px 0 0; max-width: 70ch; font: 18px/1.55 var(--font-body); }
	mark { background: color-mix(in srgb, var(--accent) 13%, var(--paper)); color: var(--accent-ink); font-weight: 600; }
	.selected { outline: 3px solid var(--focus); outline-offset: 8px; }
</style>
