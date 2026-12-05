<script lang="ts">
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { RadioGroup, Radio } from '@ui-sdk/svelte/radio';
	import { accessHref, catalogAccessCookie, catalogModes } from '#lib/catalog-access.js';

	let { value, language = 'ru' }: { value: import('#lib/catalog-access.js').CatalogMode; language?: 'ru' | 'en' } = $props();
	function select(mode: string) {
		document.cookie = catalogAccessCookie(mode);
		void goto(accessHref(page.url.searchParams, mode) + page.url.hash, { reset: false });
	}
</script>

<RadioGroup class="catalog-access" aria-label={language === 'en' ? 'Show' : 'Показывать'}
	{value} onValueChange={(mode) => { if (mode) select(mode); }}>
	{#each catalogModes as mode (mode.value)}
		<Radio value={mode.value}>{mode[language]}</Radio>
	{/each}
</RadioGroup>
