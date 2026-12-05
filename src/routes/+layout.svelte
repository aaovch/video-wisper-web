<script lang="ts">
	import { Button } from '@ui-sdk/svelte/button';
	import '../app.css';
	import { browser } from '$app/env';
	import { archiveBase } from '#lib/archive-base.ts';
	import { afterNavigate, beforeNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import ArchiveKeyDialog from '#lib/components/ArchiveKeyDialog.svelte';

	import LockSimple from 'phosphor-svelte/lib/LockSimple';
	let accessDialog = $state<ArchiveKeyDialog>();
	import ThemeToggle from '#lib/components/ThemeToggle.svelte';
	import VisitCounter from '#lib/components/VisitCounter.svelte';
	import ArrowUp from 'phosphor-svelte/lib/ArrowUp';

	import { communityArchive, SITE_NAME, SITE_TAGLINE } from '#lib/site.ts';
	import { collectionsForReport, getCollection } from '#lib/data/collections.ts';
	import { trackPageVisit } from '#lib/visit-tracker.ts';
	import { tick } from 'svelte';
	const base = archiveBase();

	let { children } = $props();
	const intakeEnabled = browser && document.body.hasAttribute('data-intake-enabled');
	const owner = import.meta.env.VITE_HEMA_SERVER && (globalThis as typeof globalThis & { __hema?: { owner?: boolean } }).__hema?.owner;
	// A direct report or statistics visit receives only the metadata used on that page.
	beforeNavigate(({ from, to, cancel, willUnload, shallow, type }) => {
		if (shallow && type === 'goto') return;
		if (willUnload || !to || !from || from.url.pathname === to.url.pathname) return;
		if (document.body.hasAttribute('data-page-catalog')) {
			cancel();
			location.assign(to.url.href);
		}
	});
	const home = $derived(page.route.id === '/');
	const catalogPage = $derived(home || page.route.id === '/archive');
	const records = $derived(page.url.searchParams.get('catalog') === 'records');
	function catalogHref(recordings: boolean) {
		const url = new URL(catalogPage ? page.url.href : base + '/', page.url.href);
		url.hash = '';
		if (recordings) url.searchParams.set('catalog', 'records');
		else url.searchParams.delete('catalog');
		return url.pathname + url.search;
	}
	const language = $derived.by<'ru' | 'en'>(() => {
		const slug = page.params.slug;
		if (!slug) return 'ru';
		if (page.route.id === '/collections/[slug]') return getCollection(slug)?.language ?? 'ru';
		if (page.route.id === '/reports/[slug]') {
			return collectionsForReport(slug).some((collection) => collection.language === 'en') ? 'en' : 'ru';
		}
		return 'ru';
	});
	$effect(() => {
		if (typeof document !== 'undefined') document.documentElement.lang = language;
	});

	let progressEl = $state<HTMLDivElement | null>(null);
	let mastheadHeight = $state(0);
	let progressRaf = 0;
	let showTop = $state(false);

	function updateProgress() {
		if (progressRaf) return;
		progressRaf = requestAnimationFrame(() => {
			progressRaf = 0;
			const doc = document.documentElement;
			const max = doc.scrollHeight - doc.clientHeight;
			const p = max > 0 ? Math.min(1, doc.scrollTop / max) : 0;
			if (progressEl) progressEl.style.transform = `scaleX(${p})`;
			const next = doc.scrollTop > doc.clientHeight * 1.5;
			if (next !== showTop) showTop = next;
		});
	}

	function scrollToTop() {
		const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
		window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
	}

	function resetProgress() {
		if (progressEl) progressEl.style.transform = 'scaleX(0)';
	}

	afterNavigate(({ shallow, type }) => {
		if (shallow && type === 'goto') return;
		resetProgress();
		const visitUrl = new URL(page.url.href);
		void tick().then(() => trackPageVisit(visitUrl, document.title));
		updateProgress();
	});
</script>

<svelte:window onscroll={updateProgress} onresize={updateProgress} />

<a class="skip-link" href="#main-content">{language === 'en' ? 'Skip to content' : 'К содержимому'}</a>

<div class="progress" bind:this={progressEl} aria-hidden="true"></div>

<div class="floating-controls">
	<ThemeToggle {language} />
</div>

<Button type="button" onclick={scrollToTop} aria-label={language === 'en' ? 'Back to top' : 'Наверх'} title={language === 'en' ? 'Back to top' : 'Наверх'} tabindex={showTop ? 0 : -1} aria-hidden={!showTop}>
	{#snippet render({ props })}
		<button {...props} class="to-top" class:visible={showTop}>
	<ArrowUp size={18} weight="bold" aria-hidden="true" />
</button>
	{/snippet}
</Button>

<div class="sheet" class:recording-page={page.route.id === '/reports/[slug]'} style:--masthead-height={mastheadHeight + 'px'}>
	{#if home || communityArchive}
		<header class="masthead home" bind:offsetHeight={mastheadHeight}>
			<div class="container masthead-inner home">
				<a class="wordmark" class:community={communityArchive} href="{base}/">
					{#if communityArchive}<svg class="archive-mark" viewBox="0 0 32 32" aria-hidden="true"><rect x="1" y="1" width="30" height="30" rx="5" fill="currentColor"/><path d="M12 8.5v13l11-6.5zM7 25h18" fill="none" stroke="var(--paper)" stroke-width="1.8" stroke-linejoin="round"/></svg>{/if}
					<svelte:element this={communityArchive && (home || page.route.id === '/archive') ? 'h1' : 'span'} class="wordmark-main">{SITE_NAME}</svelte:element>
					{#if !communityArchive}<span class="wordmark-sub label">{SITE_TAGLINE}</span>{/if}
				</a>
				{#if communityArchive}
					<nav class="archive-nav" aria-label={language === 'en' ? 'Archive navigation' : 'Навигация по архиву'}>
						<a href={catalogHref(false)} aria-current={catalogPage && !records ? 'page' : undefined}>{language === 'en' ? 'Collections' : 'Коллекции'}</a>
						<a href={catalogHref(true)} aria-current={catalogPage && records ? 'page' : undefined}>{language === 'en' ? 'Recordings' : 'Записи'}</a>
					</nav>
					{#if intakeEnabled}
						<a class="submit-video" href="/submit/" data-sveltekit-reload aria-label={language === 'en' ? 'Add video' : 'Добавить видео'}>
							<span class="submit-full">{language === 'en' ? 'Add video' : 'Добавить видео'}</span>
							<span class="submit-short" aria-hidden="true">{language === 'en' ? '＋ Video' : '＋ Видео'}</span>
						</a>
					{/if}
					{#if owner}
						<a class="key-trigger" href="/admin/">Админка</a>
					{:else}
					<Button type="button" aria-haspopup="dialog" onclick={() => accessDialog?.open()}>
						{#snippet render({ props })}
							<button {...props} class="key-trigger" aria-label={language === 'en' ? 'Enter access key' : 'Ввести ключ'} title={language === 'en' ? 'Enter access key' : 'Ввести ключ'}>
						<LockSimple size={16} aria-hidden="true" /><span>{language === 'en' ? 'Enter key' : 'Ввести ключ'}</span>
					</button>
						{/snippet}
					</Button>
					<ArchiveKeyDialog bind:this={accessDialog} />
					{/if}
				{/if}
			</div>
			<hr class="rule" />
		</header>
	{/if}

	<main id="main-content" tabindex="-1">
		{@render children()}
	</main>

	<footer class="colophon">
		<hr class="rule" />
		<div class="container colophon-inner" class:archive-footer={communityArchive}>
			{#if communityArchive}
				<p>{SITE_NAME}</p>
				<a href="{base}/stats/" aria-current={page.route.id === '/stats' ? 'page' : undefined}>{language === 'en' ? 'Archive statistics' : 'Статистика архива'}</a>
			{:else}
				{#if !home}<a class="label" href="{base}/">{language === 'en' ? 'Home' : 'На главную'}</a>{/if}
			<p class="label">{SITE_NAME} · {language === 'en' ? 'Whisper Turbo + semantic LLM structuring' : 'Whisper Turbo + смысловая LLM-разметка'}</p>
			<p class="label">
				{language === 'en' ? 'built with SvelteKit' : 'собрано на SvelteKit'} ·
				<a href="https://github.com/aaovch" target="_blank" rel="noopener noreferrer">GitHub</a>
				· {new Date().getFullYear()} · <a href="{base}/stats/">{language === 'en' ? 'Statistics' : 'Статистика'}</a>
				· <VisitCounter target={{ kind: 'site' }} suffix={language === 'en' ? 'historical visits' : 'исторических посещений'} />
			</p>
		{/if}
        </div>
	</footer>
</div>

<style>
	.progress {
		position: fixed;
		inset: 0 0 auto 0;
		height: 3px;
		z-index: 50;
		background: var(--accent);
		transform-origin: left;
		transform: scaleX(0);
		transition: transform 0.08s linear;
	}

	.floating-controls {
		position: fixed;
		top: 14px;
		right: 16px;
		z-index: 45;
	}

	.to-top {
		position: fixed;
		right: 16px;
		bottom: 20px;
		z-index: 45;
		display: grid;
		place-items: center;
		width: 44px;
		height: 44px;
		border: 1px solid var(--line-strong);
		border-radius: 999px;
		background: color-mix(in srgb, var(--paper) 88%, transparent);
		backdrop-filter: blur(6px);
		color: var(--ink-soft);
		box-shadow: var(--shadow);
		cursor: pointer;
		opacity: 0;
		transform: translateY(10px) scale(0.9);
		pointer-events: none;
		transition:
			opacity 0.22s ease,
			transform 0.22s ease,
			color 0.2s ease,
			border-color 0.2s ease;
	}

	.to-top.visible {
		opacity: 1;
		transform: none;
		pointer-events: auto;
	}

	.to-top:hover {
		color: var(--accent);
		border-color: var(--accent);
	}

	@media (max-width: 760px) {
		.floating-controls { position: absolute; }
	}
	@media (max-width: 520px) {
		.floating-controls {
			top: 10px;
			right: 10px;
		}

		.to-top {
			right: 10px;
			bottom: 14px;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.to-top {
			transition:
				opacity 0.22s ease,
				color 0.2s ease,
				border-color 0.2s ease;
			transform: none;
		}
	}

	.sheet {
		display: flex;
		flex-direction: column;
		min-height: 100vh;
		width: calc(100% - clamp(24px, 4vw, 72px));
		max-width: calc(var(--maxw) + 160px);
		margin-inline: auto;
		border-inline: 1px solid color-mix(in srgb, var(--line-strong) 62%, transparent);
		background: var(--paper);
		box-shadow: 0 0 48px color-mix(in srgb, var(--ink) 5%, transparent);
	}

	@media (min-width: 961px) {
		.recording-page { --recording-header-offset: var(--masthead-height); }
		.recording-page .masthead { position: sticky; top: 0; z-index: 35; background: var(--paper); }
	}

	main {
		flex: 1;
	}

	.masthead-inner {
		display: flex;
		align-items: center;
		gap: 28px;
		padding-top: 18px;
		padding-bottom: 14px;
	}

	.masthead-inner.home {
		padding-top: 22px;
		padding-bottom: 18px;
	}

	.wordmark {
		display: flex;
		align-items: baseline;
		gap: 22px;
		color: var(--ink);
		flex-shrink: 0;
	}

	.wordmark-main {
		margin: 0;
		font-family: var(--font-display);
		font-weight: 600;
		font-size: 30px;
		letter-spacing: -0.02em;
		line-height: 1;
	}

	.wordmark-sub {
		font-family: var(--font-body);
		font-size: 14px;
		font-weight: 400;
		letter-spacing: 0;
		text-transform: none;
		color: var(--ink-soft);
	}

	.colophon {
		margin-top: 80px;
	}

	.colophon a {
		display: inline-flex;
		align-items: center;
		min-height: 44px;
		color: var(--ink-soft);
		border-bottom: 1px solid transparent;
		transition: border-color 0.2s ease;
	}

	.colophon a:hover {
		border-color: var(--accent);
		color: var(--ink);
	}

	.colophon-inner {
		display: flex;
		justify-content: space-between;
		gap: 16px;
		flex-wrap: wrap;
		padding-top: 18px;
		padding-bottom: 36px;
	}

	.colophon-inner p {
		margin: 0;
	}

	@media (max-width: 960px) {
		.sheet {
			width: 100%;
			border-inline: 0;
			box-shadow: none;
		}
	}

	@media (max-width: 960px) {
		.masthead-inner {
			flex-wrap: wrap;
			align-items: flex-start;
		}

		.wordmark-main {
			font-size: 27px;
		}
	}

	@media (max-width: 520px) {
		.masthead-inner,
		.masthead-inner.home {
			padding-top: 14px;
			padding-bottom: 12px;
		}

		.wordmark {
			gap: 12px;
		}

		.wordmark-main {
			font-size: 25px;
		}

		.wordmark-sub {
			font-size: 12px;
		}
	}
	.wordmark.community { display: grid; grid-template-columns: auto 1fr; align-items: center; gap: 3px 12px; max-width: calc(100% - 48px); }
	.archive-mark { grid-row: span 2; width: 38px; height: 38px; color: var(--accent); }
	.masthead-inner.home:has(.community) { padding-block: 8px; min-height: 62px; }
	.community .archive-mark { grid-row: auto; }
	.archive-nav { display: flex; gap: 16px; font: 15px/1.4 var(--font-ui); }
	.archive-nav a { display: inline-flex; align-items: center; min-height: 44px; color: var(--ink-soft); text-decoration: none; }
	.archive-nav a[aria-current], .archive-nav a:hover { color: var(--ink); text-decoration: underline; text-decoration-color: var(--accent); text-underline-offset: 6px; }
.key-trigger { display: inline-flex; align-items: center; gap: 6px; margin: auto 44px auto auto; min-height: 44px; background: transparent; color: var(--ink-soft); padding: 4px 0; border: 0; font: 14px/1.4 var(--font-ui); cursor: pointer; }
.key-trigger:hover { color: var(--accent-ink); text-decoration: underline; }
 @media(max-width:600px){.masthead-inner.home { gap: 8px; padding-right: 52px; }.key-trigger {margin: 0; font-size: 14px;}}
@media (max-width: 600px) {
	.masthead-inner.home { display: grid; grid-template-columns: minmax(0,1fr) auto; align-items: center; }
	.masthead-inner.home:has(.community) { row-gap: 0; padding-block: 2px; }
	.archive-nav { grid-column: 1 / -1; grid-row: 2; }
	.key-trigger { grid-column: 2; grid-row: 1; }
	button.key-trigger { width: 44px; justify-content: center; margin-right: 0; }
	button.key-trigger span { display: none; }
	.wordmark.community { max-width: 100%; gap: 2px 6px; }
	.key-trigger { white-space: nowrap; margin-right: 8px; }
}
@media (max-width: 374px) {
	.community .wordmark-main { font-size: clamp(18px, 5.6vw, 21px); white-space: nowrap; }
	.archive-mark { width: 24px; height: 24px; grid-row: auto; }
	.wordmark.community { gap: 4px; }
	.masthead-inner.home { gap: 4px; }
}
	.archive-footer { align-items: center; padding-block: 6px; color: var(--ink-soft); font: 14px/1.4 var(--font-ui); }
	.archive-footer a, .submit-video { display: inline-flex; align-items: center; min-height: 44px; color: inherit; text-decoration: none; }
	.archive-footer a:hover, .submit-video:hover { text-decoration: underline; }
	.submit-video { margin-inline-start: auto; color: var(--accent-ink); white-space: nowrap; font: 14px/1.4 var(--font-ui); }
	.submit-video + .key-trigger { margin-inline-start: 0; }
	.submit-short { display: none; }
	@media (max-width: 600px) {
		.masthead-inner:has(.submit-video) .archive-nav { grid-column: 1; }
		.submit-video { grid-column: 2; grid-row: 2; }
		.submit-full { display: none; }
		.submit-short { display: inline; }
	}
</style>
