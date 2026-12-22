<script lang="ts">
	import { collections } from '#lib/data/collections.ts';
	import { recordingDetails } from '#lib/recording-details.ts';
	import { archiveBase } from '#lib/archive-base.ts';
	const base = archiveBase();
	import { page } from '$app/state';
	import { building } from '$app/env';
	let { slug, chapter = false, preferredCollection, language = 'ru' }: {
		slug: string; chapter?: boolean; preferredCollection?: string; language?: 'ru' | 'en';
	} = $props();
	const details = $derived(recordingDetails(slug, collections, preferredCollection));
	const english = $derived(language === 'en');
	const authorLabel = $derived(chapter
		? (english ? 'Recording led by' : details.authors.length > 1 ? 'Ведущие записи' : 'Ведущий записи')
		: (english ? 'Led by' : details.authors.length > 1 ? 'Ведут' : 'Ведёт'));
	const multipleParents = $derived(new Set(details.subcollections.map(s => s.collectionTitle)).size > 1);
	function needsParent(section: (typeof details.subcollections)[number]) {
		const current = preferredCollection && section.href.startsWith(`/collections/${encodeURIComponent(preferredCollection)}/`);
		return (multipleParents && !current) || /^\d{4}$/u.test(section.title);
	}
	function sectionHref(href: string) {
		// Query parameters exist only for a request, not during prerendering.
		if (building) return base + href;
		const params = page.url.searchParams;
		const parent = params.get('from');
		const anchor = params.get('fromSection');
		if (parent && anchor && href === `/collections/${encodeURIComponent(parent)}/#${encodeURIComponent(anchor)}`) {
			const saved = new URLSearchParams(params.get('collectionList') ?? '');
			if (saved.size) return base + href.replace('#', '?' + saved.toString() + '#');
		}
		return base + href;
	}
</script>

{#if details.authors.length || details.places.length || details.subcollections.length}
<dl class="recording-details" aria-label={english ? 'Recording details' : 'Сведения о записи'}>
	{#if details.authors.length}
		<div>
			<dt>{authorLabel}</dt>
			<dd>{details.authors.join(', ')}</dd>
		</div>
	{/if}
	{#if details.places.length}
		<div>
			<dt>{english ? 'Location' : 'Место'}</dt>
			<dd>{details.places.join(', ')}</dd>
		</div>
	{/if}
	{#if details.subcollections.length}
		<div class="subcollections">
			<dt>{details.subcollections.length > 1 ? (english ? 'Subcollections' : 'Подколлекции') : (english ? 'Subcollection' : 'Подколлекция')}</dt>
			<dd>
				{#each details.subcollections as section (section.href)}
					<a href={sectionHref(section.href)}>{#if needsParent(section)}{section.collectionTitle + ' · '}{/if}{section.title}</a>
				{/each}
			</dd>
		</div>
	{/if}
</dl>
{/if}

<style>
	.recording-details { display: flex; flex-wrap: wrap; gap: 6px 24px; margin: 16px 0 0; font: 15px/1.5 var(--font-ui); }
	.recording-details > div { display: flex; align-items: baseline; gap: 8px; max-width: 100%; }
	.subcollections { flex-basis: 100%; }
	dt { flex-shrink: 0; color: var(--ink-soft); }
	dd { min-width: 0; margin: 0; overflow-wrap: anywhere; }
	a { display: block; width: fit-content; max-width: 100%; color: var(--accent-ink); text-decoration: underline; text-underline-offset: 3px; }
	a + a { margin-top: 6px; }
	/* Палец, а не курсор: ссылка подколлекции получает полную зону нажатия */
	@media (pointer: coarse) {
		a { display: flex; align-items: center; min-height: var(--hit); }
		a + a { margin-top: 0; }
	}
	@media (max-width: 480px) {
		.recording-details > div { flex-basis: 100%; }
	}
</style>
