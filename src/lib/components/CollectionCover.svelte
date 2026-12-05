<script lang="ts">
	import { archiveBase } from '#lib/archive-base.ts';
	import type { Collection } from '#lib/data/collections.ts';
	import { collectionPosters } from '#lib/catalog-cover.ts';
	const base = archiveBase();
	let { collection, header = false }: { collection: Collection; header?: boolean } = $props();
	const candidates = $derived(collectionPosters(collection, base));
	let failed = $state<string[]>([]);
	const src = $derived(candidates.find(candidate => !failed.includes(candidate)));
</script>

{#if src}
	<img class="collection-cover" src={src} alt="" width="320" height="180" loading={header ? 'eager' : 'lazy'} decoding="async" onerror={(event) => {
		const url = event.currentTarget.getAttribute('src');
		if (url && !failed.includes(url)) failed.push(url);
	}} />
{/if}

<style>
	img { display: block; width: 100%; height: auto; aspect-ratio: 16 / 9; object-fit: cover; }
</style>
