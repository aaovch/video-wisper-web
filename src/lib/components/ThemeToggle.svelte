<script lang="ts">
	import { Toggle } from '@ui-sdk/svelte/toggle';
	import Moon from 'phosphor-svelte/lib/Moon';
	import Sun from 'phosphor-svelte/lib/Sun';
	import { theme } from '#lib/theme.svelte.ts';
	let { language = 'ru' }: { language?: 'ru' | 'en' } = $props();

	const isDark = $derived(theme.current === 'dark');
</script>

<Toggle bind:pressed={() => isDark, (pressed) => theme.set(pressed ? 'dark' : 'light')}
	aria-label={language === 'en' ? 'Dark theme' : 'Тёмная тема'}
	title={language === 'en' ? (isDark ? 'Light theme' : 'Dark theme') : (isDark ? 'Светлая тема' : 'Тёмная тема')}
>
	{#snippet render({ props })}
		<button {...props} class="theme-toggle">
			{#if isDark}
				<Sun size={16} weight="regular" aria-hidden="true" />
			{:else}
				<Moon size={16} weight="regular" aria-hidden="true" />
			{/if}
		</button>
	{/snippet}
</Toggle>

<style>
	.theme-toggle {
		display: inline-grid;
		place-items: center;
		width: var(--hit);
		height: var(--hit);
		padding: 0;
		border: 0;
		border-radius: var(--radius);
		background: transparent;
		color: var(--ink-soft);
		cursor: pointer;
	}

	.theme-toggle:hover {
		color: var(--accent);
	}
</style>
