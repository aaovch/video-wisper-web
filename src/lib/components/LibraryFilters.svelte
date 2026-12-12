<script lang="ts">
	import type { Snippet } from 'svelte';
	import CaretDown from 'phosphor-svelte/lib/CaretDown';
	import CatalogAccess from './CatalogAccess.svelte';
	import { catalogModes, type CatalogMode } from '#lib/catalog-access.js';

	let { value, language = 'ru', open = $bindable(false), toggleButton = $bindable(), children }: {
		value: CatalogMode;
		language?: 'ru' | 'en';
		open?: boolean;
		toggleButton?: HTMLButtonElement;
		children?: Snippet;
	} = $props();
	const panelId = $props.id();
	const title = $derived(language === 'en' ? 'Filters' : 'Фильтры');
</script>

<aside class="library-filters" aria-label={title}>
	<button type="button" class="library-toggle" bind:this={toggleButton} aria-expanded={open} aria-controls={panelId} onclick={() => open = !open}>
		{open ? (language === 'en' ? 'Hide filters' : 'Свернуть фильтры') : title + ' · ' + catalogModes.find(item => item.value === value)?.[language]}
		<CaretDown aria-hidden="true" size={16} />
	</button>
	<div id={panelId} class="options" class:opened={open}>
		<CatalogAccess {language} {value} />
		{@render children?.()}
	</div>
</aside>
<style>
	.library-filters { border-right:1px solid var(--line); padding-right:20px; font:15px/1.4 var(--font-ui); }
	.library-filters :global(.catalog-access-row), .library-filters :global(.catalog-access), .library-filters :global(.categories) { display:grid; gap:0; }
	.library-filters :global(.catalog-access) { width:100%; margin:4px 0 0; padding:0; border:0; }
	.library-filters :global(.catalog-access button) { padding-inline:0; justify-content:flex-start; min-height:36px; gap:9px; text-decoration:none; }
	.library-filters :global(.catalog-access button)::before { content:''; width:12px; height:12px; border:1px solid currentColor; border-radius:50%; }
	.library-filters :global(.catalog-access [aria-checked=true]) { background:transparent; color:var(--accent-ink); font-weight:600; }
	.library-filters :global(.catalog-access [aria-checked=true])::before { background:currentColor; box-shadow:inset 0 0 0 2px var(--paper); }
	.library-filters :global(.categories) { margin-top:12px; padding-top:10px; border-top:1px solid var(--line); }
	.library-filters :global(.category) { width:100%; justify-content:space-between; }
	.library-toggle { display:none; }
	@media(max-width:840px) {
		.library-filters { order:-1; border:0; padding:0; }
		.library-filters :global(.catalog-access button) { min-height:44px; }
		.library-toggle { display:flex; width:100%; min-height:44px; align-items:center; justify-content:space-between; background:var(--surface); color:var(--ink); border:1px solid var(--line); border-radius:var(--radius); padding:8px 12px; font:15px var(--font-ui); }
		.library-toggle :global(svg) { flex:none; transition:transform .2s ease; }
		.library-toggle[aria-expanded=true] :global(svg) { transform:rotate(180deg); }
		.options:not(.opened) { display:none; }
	}
</style>
