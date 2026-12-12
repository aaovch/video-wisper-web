<script lang="ts">
	import { page } from '$app/state';
	import { archiveBase } from '#lib/archive-base.ts';
	const base = archiveBase();

	import { collections } from '#lib/data/collections.ts';
	import { recordingCredits, creditLine } from '#lib/recording-details.ts';

	let { matches, collectionSlug, language = 'ru', onRead }: {
		matches: { slug: string; title: string }[];
		collectionSlug?: string;
		language?: 'ru' | 'en';
		onRead: () => void;
	} = $props();

	function href(slug: string) {
		const origin = new URLSearchParams(page.url.search);
		origin.set('access', 'full');
		const params = new URLSearchParams();
		if (collectionSlug) {
			params.set('from', collectionSlug);
			params.set('collectionSearch', origin.toString());
		} else params.set('archiveSearch', origin.toString());
		return `${base}/reports/${encodeURIComponent(slug)}/?${params}#public-synopsis`;
	}
</script>

<section class="exact-synopses" aria-label={language === 'en' ? 'Exact title match' : 'Точное совпадение по названию'}>
	<h2>{language === 'en' ? 'Exact title match' : 'Точное совпадение по названию'}</h2>
	{#each matches as match (match.slug)}
		{@const byline = creditLine(recordingCredits(match.slug, collections))}
		<p><strong>{match.title}</strong> · {language === 'en' ? 'Video requires a key' : 'Видео по ключу'}</p>
		{#if byline}<p class="byline">{byline}</p>{/if}
		<a href={href(match.slug)} onclick={onRead} onauxclick={(event) => { if (event.button === 1) onRead(); }}
			aria-label={(language === 'en' ? 'Read synopsis' : 'Читать пересказ') + ' · ' + match.title}>{language === 'en' ? 'Read synopsis' : 'Читать пересказ'}</a>
	{/each}
</section>

<style>
	.exact-synopses { padding-block: 12px; border-bottom: 1px solid var(--line); }
	.byline { color: var(--ink-soft); font: 15px/1.5 var(--font-ui); }
	h2 { font-size: 1.25rem; }
	p { margin: 6px 0 0; }
	a { display: inline-flex; align-items: center; min-height: 44px; color: var(--accent-ink); text-decoration: underline; }
</style>
