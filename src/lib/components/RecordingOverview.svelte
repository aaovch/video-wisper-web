<script lang="ts">
	import WeaponIcon from './WeaponIcon.svelte';
	import { resolve } from '$app/paths';
	import { highlightParts } from '#lib/text-highlight.ts';
	let { text, query = '', selected = false, language, related = [] }: { text: string; query?: string; selected?: boolean; language: 'ru' | 'en'; related?: { slug: string; title: string }[] } = $props();
</script>
<section class="overview" class:selected aria-labelledby="overview-title">
	<h2 id="overview-title"><WeaponIcon name="overview" heading />{language === 'en' ? 'About the video' : 'Кратко о видео'}</h2>
	<p>{#each highlightParts(text, query) as part, index (index)}{#if part.match}<mark>{part.text}</mark>{:else}{part.text}{/if}{/each}</p>
	{#if related.length}
		<nav aria-label={language === 'en' ? 'Related recordings' : 'Связанные записи'}>
			{#each related as item (item.slug)}
				<a href={resolve('/reports/[slug]', { slug: item.slug })}>{item.title}</a>
			{/each}
		</nav>
	{/if}
</section>
<style>
	.overview { min-width: 0; }
	h2 { margin: 0; font: 400 clamp(24px, 3vw, 32px)/1.2 var(--font-display); scroll-margin-top: calc(var(--search-context-height, 0px) + 20px); }
	p { margin: 12px 0 0; max-width: 70ch; font: 18px/1.55 var(--font-body); }
	mark { background: color-mix(in srgb, var(--accent) 13%, var(--paper)); color: var(--accent-ink); font-weight: 600; }
	.selected { outline: 3px solid var(--focus); outline-offset: 8px; }
	nav { display: flex; flex-wrap: wrap; gap: 8px 20px; margin-top: 12px; font: 16px/1.5 var(--font-body); }
	nav a { color: var(--accent-ink); text-underline-offset: 3px; }
</style>
