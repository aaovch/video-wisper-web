<script lang="ts">
	import { Button } from '@ui-sdk/svelte/button';
	import '../app.css';
	import { browser } from '$app/env';
	import { archiveBase } from '#lib/archive-base.ts';
	const base = archiveBase();
	import { afterNavigate, beforeNavigate, goto } from '$app/navigation';
	import { catalogOrigin } from '#lib/catalog-navigation.ts';
	import { catalogAccess } from '#lib/catalog-access.js';
	import { page } from '$app/state';
	const queryParams = $derived(browser ? page.url.searchParams : new URLSearchParams());
	import ArchiveKeyDialog from '#lib/components/ArchiveKeyDialog.svelte';

	import LockSimple from 'phosphor-svelte/lib/LockSimple';
	let accessDialog = $state<ArchiveKeyDialog>();
	import ThemeToggle from '#lib/components/ThemeToggle.svelte';
	import ArchiveHeaderMenu from '#lib/components/ArchiveHeaderMenu.svelte';
	import VisitCounter from '#lib/components/VisitCounter.svelte';
	import ArrowUp from 'phosphor-svelte/lib/ArrowUp';
	import MagnifyingGlass from 'phosphor-svelte/lib/MagnifyingGlass';

	import { communityArchive, SITE_NAME, SITE_TAGLINE } from '#lib/site.ts';
	import { collectionsForReport, getCollection } from '#lib/data/collections.ts';
	import { trackPageVisit } from '#lib/visit-tracker.ts';
	import { tick } from 'svelte';
	import { MediaQuery } from 'svelte/reactivity';
	import { headerState } from '#lib/header-state.svelte.ts';

	let { children } = $props();
	const intakeEnabled = browser && document.body.hasAttribute('data-intake-enabled');
	const owner = import.meta.env.VITE_HEMA_SERVER && (globalThis as typeof globalThis & { __hema?: { owner?: boolean } }).__hema?.owner;
	// A direct report or statistics visit receives only the metadata used on that page.
	beforeNavigate(({ from, to, cancel, willUnload, type, shallow }) => {
		if (shallow && type === 'goto') return;
		if (willUnload || !to || !from || from.url.pathname === to.url.pathname) return;
		if (document.body.hasAttribute('data-page-catalog')) {
			cancel();
			location.assign(to.url.href);
		}
	});
	const home = $derived(page.route.id === '/');
	const catalogPage = $derived(home || page.route.id === '/archive');
	const records = $derived(queryParams.get('catalog') === 'records');
	// The section stays marked inside a collection or a recording, so the reader knows where «back» leads.
	const section = $derived.by<'collections' | 'records' | undefined>(() => {
		if (catalogPage) return records ? 'records' : 'collections';
		if (page.route.id === '/collections/[slug]') return 'collections';
		if (page.route.id === '/reports/[slug]') {
			return new URLSearchParams(queryParams.get('recordList') ?? '').get('catalog') === 'records' ? 'records' : 'collections';
		}
		return undefined;
	});
	function sectionCurrent(name: 'collections' | 'records') {
		if (section !== name) return undefined;
		return catalogPage ? 'page' : 'true';
	}
	function catalogHref(recordings: boolean) {
		if (!browser) return base + '/' + (recordings ? '?catalog=records' : '');
		const url = new URL(catalogPage ? page.url.href : base + '/', page.url.href);
		url.hash = '';
		if (!catalogPage) url.search = catalogOrigin(queryParams).toString();
		if (recordings) url.searchParams.set('catalog', 'records');
		else url.searchParams.delete('catalog');
		return url.pathname + url.search;
	}
	// Phones: the header's search button opens the archive search wherever the reader is.
	// Kept in sessionStorage: the way back to the catalog is a full page load.
	const FOCUS_SEARCH_KEY = 'hema:focus-search';
	function archiveSearchField() {
		return document.querySelector<HTMLInputElement>('#main-content .search-dock input[type=search]');
	}
	function openSearch(event: MouseEvent) {
		if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
		const field = catalogPage ? archiveSearchField() : null;
		if (!field) {
			try { sessionStorage.setItem(FOCUS_SEARCH_KEY, '1'); } catch { /* private mode: the catalog still opens */ }
			return;
		}
		event.preventDefault();
		headerHidden = false;
		// Focus inside the tap itself, so phones open the keyboard.
		field.focus({ preventScroll: true });
		field.scrollIntoView({ block: 'center' });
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
	// On phones the header follows the reader: it hides while scrolling down and returns on a deliberate scroll up.
	const phoneWidth = new MediaQuery('(max-width: 760px)');
	const tallViewport = new MediaQuery('(min-height: 501px)');
	// Opening the keyboard must not change the search dock's sticky offset.
	const stickyHeader = $derived(phoneWidth.current && (catalogPage || tallViewport.current));
	let headerEl = $state<HTMLElement | null>(null);
	let headerHidden = $state(false);
	let lastScrollY = 0;
	let lastGesture = 0;
	const SCROLL_KEYS = new Set(['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' ']);
	function noteGesture(event?: KeyboardEvent) {
		if (!event || SCROLL_KEYS.has(event.key)) lastGesture = performance.now();
	}
	function updateHeader(y: number) {
		const dy = y - lastScrollY;
		lastScrollY = y;
		if (!stickyHeader || !headerEl || y <= headerEl.offsetHeight) headerHidden = false;
		else if (dy > 4) headerHidden = true;
		// Jumps to a chapter or a timestamp scroll the page too; only the reader's own scroll brings the header back.
		else if (dy < -4 && performance.now() - lastGesture < 800 && !(catalogPage && document.activeElement === archiveSearchField())) headerHidden = false;
	}
	$effect(() => {
		const offset = communityArchive && stickyHeader && !headerHidden && headerEl ? headerEl.offsetHeight : 0;
		headerState.hidden = communityArchive && stickyHeader && headerHidden;
		document.documentElement.style.setProperty('--masthead-offset', `${offset}px`);
		// Переходы к якорям и главам не прячут цель под видимой шапкой.
		document.documentElement.style.scrollPaddingTop = offset ? `${offset}px` : '';
	});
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
			updateHeader(doc.scrollTop);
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

	afterNavigate(({ type, shallow, from, to }) => {
		if (shallow && type === 'goto') return;
		// A history entry keeps the mode that was active when the reader visited.
		if (communityArchive && !page.state.catalogAccess && !queryParams.has('access')) {
			void goto(page.url.href, { shallow: true, replace: true, state: { ...page.state, catalogAccess: catalogAccess(queryParams) } });
		}
		const initial = document.getElementById('public-report-html');
		if (initial) {
			const input = initial.querySelector<HTMLInputElement>('.initial-search input[type=search]');
			const focused = document.activeElement;
			const activeLink = focused instanceof HTMLAnchorElement && initial.contains(focused) ? focused.href : undefined;
			initial.remove();
			void tick().then(() => {
				const main = document.getElementById('main-content');
				const search = main?.querySelector<HTMLInputElement>('input[type=search]');
				if (input && search && input.value !== input.defaultValue) {
					search.value = input.value;
					search.dispatchEvent(new Event('input', { bubbles: true }));
				}
				if (input && focused === input) search?.focus({ preventScroll: true });
				else if (activeLink) {
					Array.from(document.querySelectorAll<HTMLAnchorElement>('.sheet a[href]'))
						.find(link => link.href === activeLink)?.focus({ preventScroll: true });
				}
			});
		}
		let focusSearch = false;
		try {
			focusSearch = sessionStorage.getItem(FOCUS_SEARCH_KEY) === '1';
			sessionStorage.removeItem(FOCUS_SEARCH_KEY);
		} catch { /* no storage */ }
		if (focusSearch && catalogPage) {
			void tick().then(() => requestAnimationFrame(() => {
				const field = archiveSearchField();
				field?.focus({ preventScroll: true });
				field?.scrollIntoView({ block: 'center' });
			}));
		}
		resetProgress();
		if (!catalogPage || from?.url.pathname !== to?.url.pathname || document.activeElement !== archiveSearchField()) {
			headerHidden = false;
		}
		lastScrollY = document.documentElement.scrollTop;
		const visitUrl = new URL(page.url.href);
		void tick().then(() => trackPageVisit(visitUrl, document.title));
		updateProgress();
	});
</script>

<svelte:window onscroll={updateProgress} onresize={updateProgress} ontouchmove={() => noteGesture()} onwheel={() => noteGesture()} onkeydown={noteGesture} />

<a class="skip-link" href="#main-content">{language === 'en' ? 'Skip to content' : 'К содержимому'}</a>

<div class="progress" bind:this={progressEl} aria-hidden="true"></div>

{#if !communityArchive}
<div class="floating-controls">
	<ThemeToggle {language} />
</div>
{/if}

<div class="sheet">
	{#if home || communityArchive}
		<header class="masthead home" class:sticky-masthead={communityArchive && stickyHeader} class:masthead-hidden={headerHidden}
			bind:this={headerEl} onfocusin={() => (headerHidden = false)}>
			<div class="container masthead-inner home" class:archive-header={communityArchive}>
				<a class="wordmark" class:community={communityArchive} href={communityArchive ? catalogHref(false) : base + '/'}>
					{#if communityArchive}<svg class="archive-mark" viewBox="0 0 32 32" aria-hidden="true"><rect x="1" y="1" width="30" height="30" rx="5" fill="currentColor"/><path d="M12 8.5v13l11-6.5zM7 25h18" fill="none" stroke="var(--paper)" stroke-width="1.8" stroke-linejoin="round"/></svg>{/if}
					<svelte:element this={communityArchive && (home || page.route.id === '/archive') ? 'h1' : 'span'} class="wordmark-main">{SITE_NAME}</svelte:element>
					{#if !communityArchive}<span class="wordmark-sub label">{SITE_TAGLINE}</span>{/if}
				</a>
				{#if communityArchive}
					<div class="header-catalog">
						<nav class="archive-nav" aria-label={language === 'en' ? 'Archive navigation' : 'Навигация по архиву'}>
							<a href={catalogHref(false)} aria-current={sectionCurrent('collections')}>{language === 'en' ? 'Collections' : 'Коллекции'}</a>
							<a href={catalogHref(true)} aria-current={sectionCurrent('records')}>{language === 'en' ? 'Recordings' : 'Записи'}</a>
						</nav>
						{#if intakeEnabled}
							<a class="submit-video" href="/submit/" data-sveltekit-reload aria-label={language === 'en' ? 'Add video' : 'Добавить видео'}>
								<span class="submit-full">{language === 'en' ? 'Add video' : 'Добавить видео'}</span>
								<span class="submit-short" aria-hidden="true">{language === 'en' ? '＋ Video' : '＋ Видео'}</span>
							</a>
						{/if}
					</div>
					<div class="header-actions wide-only">
						{#if owner}
							<a class="key-trigger" href="/admin/">Админка</a>
						{:else}
							<Button type="button" aria-haspopup="dialog" onclick={() => accessDialog?.open()}>
								{#snippet render({ props })}
									<button {...props} class="key-trigger" aria-label={language === 'en' ? 'Enter access key' : 'Ввести ключ'} title={language === 'en' ? 'Enter access key' : 'Ввести ключ'}>
										<LockSimple size={16} aria-hidden="true" /><span class="key-full">{language === 'en' ? 'Enter key' : 'Ввести ключ'}</span><span class="key-short">{language === 'en' ? 'Key' : 'Ключ'}</span>
									</button>
								{/snippet}
							</Button>
						{/if}
						<ThemeToggle {language} />
					</div>
					<a class="header-search" href={catalogHref(section === 'records')} onclick={openSearch}
						aria-label={language === 'en' ? 'Search the archive' : 'Поиск по архиву'} title={language === 'en' ? 'Search the archive' : 'Поиск по архиву'}>
						<MagnifyingGlass size={22} aria-hidden="true" />
					</a>
					<ArchiveHeaderMenu {language} {intakeEnabled} owner={!!owner} statsHref="{base}/stats/" onKey={() => accessDialog?.open()} />
					{#if !owner}
						<ArchiveKeyDialog bind:this={accessDialog}
							helpCollectionSlug={page.route.id === '/collections/[slug]' ? page.params.slug : undefined}
							helpReportSlug={page.route.id === '/reports/[slug]' ? page.params.slug : undefined} />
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
		{#if communityArchive && catalogPage && !queryParams.get('q')?.trim()}
			<span class="archive-tail" aria-hidden="true">
				<!-- Only change opacity. The parchment has more red than blue, the ink and armour are neutral. -->
				<svg width="0" height="0" style="position: absolute" focusable="false">
					<defs>
						<filter id="archive-parchment-mask" color-interpolation-filters="sRGB">
							<feColorMatrix values="1 0 0 0 0
							                       0 1 0 0 0
							                       0 0 1 0 0
							                      -5 0 5 1.12 0" />
						</filter>
					</defs>
				</svg>
				<img src="{base}/artwork/fencers-small.webp" alt="" width="1500" height="300"
					loading="lazy" decoding="async" fetchpriority="low" />
			</span>
		{/if}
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

<Button type="button" onclick={scrollToTop} aria-label={language === 'en' ? 'Back to top' : 'Наверх'} title={language === 'en' ? 'Back to top' : 'Наверх'} tabindex={showTop ? 0 : -1} aria-hidden={!showTop}>
	{#snippet render({ props })}
		<button {...props} class="to-top" class:visible={showTop}>
	<ArrowUp size={18} weight="bold" aria-hidden="true" />
</button>
	{/snippet}
</Button>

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

	.sticky-masthead {
		position: sticky;
		top: 0;
		z-index: 40;
		background: var(--paper);
		transition: transform 0.2s ease;
	}

	.sticky-masthead.masthead-hidden {
		transform: translateY(-100%);
	}

	@media (prefers-reduced-motion: reduce) {
		.sticky-masthead { transition: none; }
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


	main {
		flex: 1;
	}

	.masthead-inner:where(:not(.archive-header)) {
		display: flex;
		align-items: center;
		gap: 28px;
		padding-top: 18px;
		padding-bottom: 14px;
	}

	.masthead-inner.home:where(:not(.archive-header)) {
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

	.wordmark:where(:not(.community)) .wordmark-main {
		margin: 0;
		font-family: var(--font-brand);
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
		.masthead-inner:where(:not(.archive-header)) {
			flex-wrap: wrap;
			align-items: flex-start;
		}

		.wordmark:where(:not(.community)) .wordmark-main {
			font-size: 27px;
		}
	}

	@media (max-width: 520px) {
		.masthead-inner:where(:not(.archive-header)),
		.masthead-inner.home:where(:not(.archive-header)) {
			padding-top: 14px;
			padding-bottom: 12px;
		}

		.wordmark {
			gap: 12px;
		}

		.wordmark:where(:not(.community)) .wordmark-main {
			font-size: 25px;
		}

		.wordmark-sub {
			font-size: 12px;
		}
	}
	.archive-footer { align-items: center; padding-block: 6px; color: var(--ink-soft); font: 14px/1.4 var(--font-ui); }
	.archive-footer a:hover { text-decoration: underline; }
	.archive-footer a { display: inline-flex; align-items: center; min-height: 44px; color: inherit; text-decoration: none; }
</style>
