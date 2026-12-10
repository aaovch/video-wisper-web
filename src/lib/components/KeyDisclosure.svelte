<script lang="ts">
	import type { Snippet } from 'svelte';
	let { language = 'ru', children, describedBy }: { language?: 'en' | 'ru'; children: Snippet; describedBy?: string } = $props();
</script>
<details class="key-disclosure">
	<summary aria-describedby={describedBy}>{language === 'en' ? 'Enter access key' : 'Ввести ключ'}</summary>
	{@render children()}
</details>
<style>
	details[open] { flex-basis: 100%; }
	summary { cursor: pointer; width: fit-content; padding-block: 12px; min-height: 44px; color: var(--accent-ink); font: var(--text-control)/1.4 var(--font-ui); }
</style>
