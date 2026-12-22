<script lang="ts">
	import { Collapsible, CollapsibleTrigger, CollapsiblePanel } from '@ui-sdk/svelte/collapsible';
	import { Tabs, TabsList, TabsTab, TabsPanel } from '@ui-sdk/svelte/tabs';
	import { Button } from '@ui-sdk/svelte/button';
	import { catalogCover, collectionPosters } from '#lib/catalog-cover.ts';
	import { reportShareArtwork } from '#lib/catalog-card.js';
	import PageMetadata from '#lib/components/PageMetadata.svelte';
	import { browser } from '$app/env';
	import { goto, afterNavigate } from '$app/navigation';
	import { getReportSummary } from '#lib/data/report-meta.ts';
	import { reportQuery } from '#lib/catalog-navigation.ts';
	import { collectionPresentation } from '#lib/data/collection-presentation.ts';
	import { collectionSubcollections } from '#lib/data/subcollections.ts';
	import { archiveBase } from '#lib/archive-base.ts';
	const base = archiveBase();
	import { page } from '$app/state';
	import CaretDown from 'phosphor-svelte/lib/CaretDown';
	import RecordingHeader from './RecordingHeader.svelte';
	import RecordingDetails from './RecordingDetails.svelte';
	import RecordingOverview from './RecordingOverview.svelte';
	import '#lib/styles/collection.css';
	import { MediaQuery } from 'svelte/reactivity';
	import Play from 'phosphor-svelte/lib/Play';
	import ArrowSquareOut from 'phosphor-svelte/lib/ArrowSquareOut';
	import ChapterCard from '#lib/components/ChapterCard.svelte';
	import { Select, SelectTrigger, SelectContent, SelectItem } from '@ui-sdk/svelte/select';
	import ChapterNav from '#lib/components/ChapterNav.svelte';
	import ReportStudyMaterials from '#lib/components/ReportStudyMaterials.svelte';
	import TranscriptReader from '#lib/components/TranscriptReader.svelte';
	import ScopedArchiveSearch from '#lib/components/ScopedArchiveSearch.svelte';
	import VideoPlayer from '#lib/components/VideoPlayer.svelte';
	import PresentationViewer from '#lib/components/PresentationViewer.svelte';
	import { presentationSlideAt, type PresentationManifest, type PresentationSlide } from '#lib/presentation.ts';
	import Lock from '#lib/components/Lock.svelte';
	import ReportPreview from '#lib/components/ReportPreview.svelte';
	import VisitCounter from '#lib/components/VisitCounter.svelte';
	import { reportOverview } from '#lib/report-overview.js';

	import { getCollection, collections, collectionsForReport, isPrivateReport, reportGate } from '#lib/data/collections.ts';
	import { lock } from '#lib/lock.svelte.ts';
	import { headerState } from '#lib/header-state.svelte.ts';
	import { SITE_NAME, communityArchive } from '#lib/site.ts';
	import { formatTime } from '#lib/utils.ts';
	import { fragmentAnchor, reportSearchFragments } from '#lib/search-fragments.ts';
	import { exerciseAnchor, getReportMaterials } from '#lib/report-materials.ts';
	import { tick } from 'svelte';
	import type { SearchHit } from '#lib/search.ts';
	import type { Report, SeminarExercise, TranscriptChapter } from '#lib/types.ts';

	let { report }: { report: Report } = $props();
	const overview = $derived(reportOverview(report).join(' '));
	const gate = $derived(reportGate(report.slug));
	const reportCollections = $derived(collectionsForReport(report.slug));
	const shareArtwork = $derived(communityArchive ? reportShareArtwork(report.slug, collections, page.url.searchParams.get('from'), collection => collectionPosters(collection, base)[0]) : undefined);
	const shareCover = $derived(shareArtwork?.cover ?? (communityArchive && !gate.length ? catalogCover(report.slug) : undefined));
	const language = $derived(reportCollections.some((collection) => collection.language === 'en') ? 'en' : 'ru');
	const locked = $derived(gate.length > 0 && !gate.some((target) => lock.isUnlocked(target)));
	let highlightQuery = $state('');
	let searchHits = $state<SearchHit[]>([]);
	let searchBusy = $state(false);
	let selectedSearchAnchor = $state('');
	let initialSearchAnchor = '';
	afterNavigate(({ from, to, type, shallow }) => {
		if (shallow && type === 'goto') return;
		if (from?.url?.pathname !== to?.url?.pathname) initialSearchAnchor = page.url.hash.slice(1);
		else if (type === 'popstate' && page.url.hash && highlightQuery) {
			const anchor = page.url.hash.slice(1);
			void tick().then(() => requestAnimationFrame(() => document.getElementById(anchor)?.scrollIntoView({ block: 'start' })));
		}
	});
	function updateSearchResults(hits: SearchHit[], busy: boolean) {
		searchHits = hits;
		searchBusy = busy;
		if (!busy && hits.length && initialSearchAnchor) {
			const anchor = initialSearchAnchor;
			initialSearchAnchor = '';
			void tick().then(() => document.getElementById(anchor)?.scrollIntoView({ block: 'start' }));
		}
	}

	const searchFragments = $derived(reportSearchFragments(searchHits, report.slug));
	const searchFragmentIndex = $derived(searchFragments.findIndex(hit => fragmentAnchor(hit) === selectedSearchAnchor));
	let searchContextEl = $state<HTMLDivElement | null>(null);
	let searchContextMarker = $state<HTMLDivElement | null>(null);
	// On phones the search bar leaves with the header while reading down, so the pinned video and «Главы» move up.
	let searchContextStuck = $state(false);
	const searchContextHidden = $derived(headerState.hidden && searchContextStuck);
	$effect(() => {
		if (!browser || !searchContextMarker) return;
		const marker = searchContextMarker;
		const check = () => { searchContextStuck = marker.getBoundingClientRect().top < 0; };
		window.addEventListener('scroll', check, { passive: true });
		check();
		return () => window.removeEventListener('scroll', check);
	});
	$effect(() => {
		if (!browser || !searchContextEl) return;
		const node = searchContextEl;
		const hidden = searchContextHidden;
		const update = () => node.closest<HTMLElement>('.report')?.style.setProperty('--search-context-height', `${hidden ? 0 : node.offsetHeight}px`);
		const observer = new ResizeObserver(update);
		observer.observe(node); update();
		return () => { observer.disconnect(); node.closest<HTMLElement>('.report')?.style.removeProperty('--search-context-height'); };
	});
	function stepSearchFragment(direction: number) {
		const next = searchFragments[searchFragmentIndex + direction];
		if (!next) return;
		const url = new URL(page.url.href);
		url.hash = fragmentAnchor(next);
		url.searchParams.delete('t');
		onSearchHit(next, false, url.href);
	}

	const narrow = new MediaQuery('(max-width: 960px)');
	const requestedCollection = $derived(browser ? getCollection(page.url.searchParams.get('from') ?? '') : undefined);
	const returnCollection = $derived(
		requestedCollection?.items.includes(report.slug) ? requestedCollection : reportCollections[0]
	);
	const otherCollections = $derived(reportCollections.filter((collection) => collection.slug !== returnCollection?.slug));

	// Follow the collection's own order, without prefetching another video or transcript.
	const nextLesson = $derived.by(() => {
		if (!communityArchive || !returnCollection || returnCollection.private || returnCollection.catalogHidden) return;
		const sectionId = browser && page.url.searchParams.get('fromSection');
		const section = sectionId && collectionSubcollections(collectionPresentation(returnCollection))
			.find(s => s.anchor === sectionId && s.items.includes(report.slug));
		const items = section ? section.items : returnCollection.items;
		const index = items.indexOf(report.slug);
		const slug = items[index + 1];
		if (index < 0 || !slug || slug === report.slug || isPrivateReport(slug, collections)) return;
		const next = getReportSummary(slug);
		if (!next) return;
		const params = new URLSearchParams(reportQuery(returnCollection.slug, browser ? page.url.searchParams.get('collectionList') ?? '' : ''));
		if (section) params.set('fromSection', section.anchor);
		return {
			href: base + '/reports/' + encodeURIComponent(slug) + '/?' + params,
			title: (section && section.itemTitles?.[slug]) || next.title
		};
	});

	let seekTo = $state(0);
	let videoTime = $state(0);
	let layoutEl = $state<HTMLElement | null>(null);
	let playerEl = $state<HTMLElement | null>(null);
	let playerComp = $state<VideoPlayer | null>(null);
	let appliedUrlSeek = $state('');
	let presentation = $state.raw<PresentationManifest | null>(null);
	// Narrow screens put the video right under the title; details and shortcuts move below the player.
	const videoFirst = $derived(narrow.current && Boolean(report.video) && !presentation);
	let presentationMode = $state<'read' | 'watch'>('read');
	let presentationPanelOpen = $state(false);
	let presentationViewer = $state<PresentationViewer | null>(null);
	let presentationError = $state(false);
	let presentationRetry = $state(0);
	let slideEmphasis = $state(true);
	let presentationSelectedId = $state('');
	let presentationFollowing = $state(true);
	let presentationAnchor = $state(1);
	let expandedSlideChapters = $state<Record<number, boolean>>({});
	let presentationReturnTarget: HTMLElement | null = null;
	const currentPresentationSlide = $derived(presentation ? presentationSlideAt(presentation.slides, videoTime) : undefined);
	const selectedPresentationSlide = $derived(presentationFollowing ? currentPresentationSlide : presentation?.slides.find(slide => slide.id === presentationSelectedId));
	const presentationReadingChapter = $derived(presentationPanelOpen ? presentationAnchor : null);
	const slidePreviewCount = $derived(narrow.current ? 2 : 3);
	function chapterPresentationSlides(chapter: number): PresentationSlide[] {
		return presentation?.slides.filter(slide => slide.chapters.includes(chapter)) ?? [];
	}
	function visibleChapterSlides(chapter: number): PresentationSlide[] {
		const slides = chapterPresentationSlides(chapter);
		if (expandedSlideChapters[chapter] || slides.length <= slidePreviewCount) return slides;
		const preview = slides.slice(0, slidePreviewCount);
		const selected = slides.find(slide => slide.id === selectedPresentationSlide?.id);
		return selected && !preview.includes(selected) ? [...preview.slice(0, -1), selected] : preview;
	}

	$effect(() => {
		const slug = report.slug;
		presentationRetry;
		if (locked) { presentation = null; return; }
		const controller = new AbortController();
		presentationError = false;
		presentation = null;
		presentationMode = 'read';
		presentationPanelOpen = false;
		presentationSelectedId = '';
		presentationFollowing = true;
		presentationAnchor = 1;
		expandedSlideChapters = {};
		fetch(`${base}/api/reports/${slug}/presentation`, { signal: controller.signal })
			.then(async response => {
				if (response.status === 204 || response.status === 404 || response.status === 403) return null;
				if (!response.ok) throw new Error(`HTTP ${response.status}`);
				const data: PresentationManifest = await response.json();
				if (data.version !== 1 || data.slug !== slug || !Array.isArray(data.slides) || !data.slides.length) throw new Error('Invalid presentation');
				return data;
			})
			.then(data => { if (!controller.signal.aborted) presentation = data; })
			.catch(() => { if (!controller.signal.aborted) presentationError = true; });
		return () => controller.abort();
	});

	function setPresentationMode(mode: 'read' | 'watch') {
		presentationMode = mode;
		if (mode === 'read' && presentation) {
			if (!presentationPanelOpen) presentationAnchor = selectedPresentationSlide?.chapters[0] ?? 1;
			presentationPanelOpen = true;
		}
		revealPresentationSlide('start');
	}

	function seekPresentation(start: number) {
		seekVideo(start);
	}
	function selectPresentationSlide(id: string, chapter?: number) {
		const slide = presentation?.slides.find(item => item.id === id);
		if (!slide) return;
		presentationSelectedId = id;
		presentationFollowing = false;
		if (chapter != null || !presentationPanelOpen) presentationAnchor = chapter ?? slide.chapters[0] ?? presentationAnchor;
		presentationPanelOpen = true;
	}
	function revealPresentationSlide(block: ScrollLogicalPosition = 'nearest') {
		void tick().then(() => {
			const panel = document.querySelector<HTMLElement>(presentationMode === 'read' ? '.reading-slide-panel' : '.presentation-slot');
			panel?.scrollIntoView({ block });
			(panel?.querySelector<HTMLElement>('.slide-title') ?? panel?.querySelector<HTMLElement>('.presentation-viewer'))?.focus({ preventScroll: true });
		});
	}
	function openChapterSlide(slide: PresentationSlide, chapter: number, trigger: HTMLElement) {
		presentationReturnTarget = trigger;
		selectPresentationSlide(slide.id, chapter);
		revealPresentationSlide();
	}
	function followPresentation() {
		presentationFollowing = true;
		if (!presentationPanelOpen && currentPresentationSlide) presentationAnchor = currentPresentationSlide.chapters.includes(activeChapterIndex + 1) ? activeChapterIndex + 1 : currentPresentationSlide.chapters[0] ?? presentationAnchor;
		presentationPanelOpen = true;
		revealPresentationSlide();
	}
	function browsePresentation() {
		const slide = selectedPresentationSlide ?? presentation?.slides[0];
		if (slide) selectPresentationSlide(slide.id);
	}
	function closePresentationPanel() {
		presentationPanelOpen = false;
		presentationReturnTarget?.focus({ preventScroll: true });
	}

	$effect(() => {
		if (!browser) return;
		highlightQuery = page.url.searchParams.get('q') ?? '';
		selectedSearchAnchor = page.url.hash.slice(1);
	});

	// Высота sticky-плеера → отступ для «Содержания», чтобы строки не наслаивались при прокрутке.
	$effect(() => {
		if (!browser || !playerEl || !layoutEl) return;
		const mq = window.matchMedia('(max-width: 960px)');
		const stickyPlayback = playbackStarted && !(presentation && presentationMode === 'read');
		const sync = () => {
			if (!layoutEl) return;
			if (!mq.matches || !stickyPlayback) {
				layoutEl.style.removeProperty('--mobile-sticky-h');
				return;
			}
			layoutEl.style.setProperty('--mobile-sticky-h', `${playerEl!.offsetHeight + 8}px`);
		};
		sync();
		const ro = new ResizeObserver(sync);
		ro.observe(playerEl);
		mq.addEventListener('change', sync);
		return () => {
			ro.disconnect();
			mq.removeEventListener('change', sync);
		};
	});

	// --- Подсветка блока по позиции воспроизведения ---
	let activeChapterIndex = $state(-1);
	let videoPlaying = $state(false);
	let playbackStarted = $state(false);
	let sourceLink = $state<{ href: string; label: string }>();
	const detachedSourceLink = $derived(videoFirst && playbackStarted);
	let scrollIndex = $state(0);
	let additionalOpen = $state(false);
	const archiveReturn = $derived(browser && communityArchive && page.url.searchParams.has('archiveSearch') ? base + '/?' + new URLSearchParams(page.url.searchParams.get('archiveSearch') ?? '').toString() : undefined);
	const collectionReturn = $derived.by(() => {
		if (!browser) return undefined;
		const params = page.url.searchParams;
		const collection = getCollection(params.get('from') ?? '');
		if (!collection || !params.has('collectionSearch')) return undefined;
		const query = new URLSearchParams(params.get('collectionSearch') ?? '');
		const match = params.get('collectionMatch') ?? '';
		return `${base}/collections/${collection.slug}/?${query}${match.startsWith('match-') ? '#' + match : ''}`;
	});
	const entryTime = $derived(browser && page.url.searchParams.has('t') ? Number(page.url.searchParams.get('t')) : NaN);
	const entryIndex = $derived(Number.isFinite(entryTime) && entryTime >= 0 ? chapterIndexAt(entryTime) : -1);
	const entryChapter = $derived(report.chapters[entryIndex]);
	let exercisesExpanded = $state(page.url.hash.startsWith('#exercise-'));
	$effect(() => {
		const anchor = selectedSearchAnchor;
		if (!browser || !anchor.startsWith('exercise-')) return;
		exercisesExpanded = true;
		void tick().then(() => requestAnimationFrame(() => document.getElementById(anchor)?.scrollIntoView({ block: 'start' })));
	});
	let activeFocusTab = $state('');

	const hasTranscript = $derived(Boolean(report.has_transcript));
	let transcriptChapters = $state<TranscriptChapter[]>([]);
	let chapterTranscriptLoadState = $state<'idle' | 'loading' | 'ready' | 'error'>('idle');
	let chapterTranscriptPromise: Promise<TranscriptChapter[]> | null = null;
	let openChapterTranscriptIndex = $state<number | null>(null);
	let transcriptReturnTarget: HTMLButtonElement | null = null;
	let readerInitialTime = $state(0);
	let readerAutoplay = $state(false);

	function ensureTranscriptChapters(): Promise<TranscriptChapter[]> {
		if (!browser || !hasTranscript) return Promise.resolve([]);
		if (chapterTranscriptPromise) return chapterTranscriptPromise;
		chapterTranscriptLoadState = 'loading';
		chapterTranscriptPromise = fetch(`${base}/transcripts/${report.slug}.chapters.json`)
			.then((response) => {
				if (!response.ok) throw new Error(`HTTP ${response.status}`);
				return response.json();
			})
			.then((data: { chapters?: TranscriptChapter[] }) => {
				transcriptChapters = Array.isArray(data.chapters) ? data.chapters : [];
				chapterTranscriptLoadState = 'ready';
				return transcriptChapters;
			})
			.catch((error) => {
				chapterTranscriptPromise = null;
				chapterTranscriptLoadState = 'error';
				throw error;
			});
		return chapterTranscriptPromise;
	}

	function openTranscriptReader(
		index: number,
		trigger?: HTMLButtonElement | null,
		start?: number,
		shouldPlay?: boolean
	) {
		if (!report.chapters[index]) return;
		transcriptReturnTarget = trigger ?? document.querySelector<HTMLButtonElement>(`#chapter-transcript-trigger-${index + 1}`);
		const continuesCurrentPlayback = playbackStarted && activeChapterIndex === index;
		readerInitialTime = start ?? (continuesCurrentPlayback ? (playerComp?.currentTime() ?? videoTime) : report.chapters[index].start);
		readerAutoplay = shouldPlay ?? (continuesCurrentPlayback && videoPlaying);
		videoPlaying = readerAutoplay;
		seekTo = readerInitialTime;
		videoTime = readerInitialTime;
		activeChapterIndex = index;
		openChapterTranscriptIndex = index;
		void ensureTranscriptChapters().catch(() => {});
	}

	function closeTranscriptReader(position: number) {
		const returnTarget = transcriptReturnTarget;
		seekTo = position;
		videoTime = position;
		openChapterTranscriptIndex = null;
		void tick().then(() => requestAnimationFrame(() => returnTarget?.focus()));
	}

	function showTranscriptChapter(direction: -1 | 1) {
		if (openChapterTranscriptIndex === null) return;
		const nextIndex = openChapterTranscriptIndex + direction;
		if (!report.chapters[nextIndex]) return;
		openTranscriptReader(nextIndex, undefined, report.chapters[nextIndex].start, videoPlaying);
	}

	function seekFromTranscript(start: number) {
		seekTo = start;
		videoTime = start;
		activeChapterIndex = chapterIndexAt(start);
		playbackStarted = true;
	}

	const reportMaterials = $derived(getReportMaterials(report));
	const reportExercises = $derived(reportMaterials.exercises);
	const exerciseItems = $derived(reportExercises.flatMap((section) => section.items.map((item) => ({ ...item, section: section.title }))).sort((a, b) => a.start - b.start));
	const reportFocusTabs = $derived(report.focus_tabs ?? []);
	const hasStudyMaterials = $derived(
		reportMaterials.notes.length > 0 ||
			reportMaterials.visuals.length > 0 ||
			reportMaterials.glossary.length > 0
	);
	const hasAdditional = $derived(
		reportFocusTabs.length > 0 ||
			hasStudyMaterials ||
			hasTranscript
	);

	$effect(() => {
		if (!reportFocusTabs.length) {
			activeFocusTab = '';
			return;
		}
		if (!reportFocusTabs.some((tab) => tab.id === activeFocusTab)) {
			activeFocusTab = reportFocusTabs[0].id;
		}
	});

	function onVideoTime(t: number) {
		videoTime = t;
		if (!playbackStarted && t > 0.3) playbackStarted = true;
		const idx = chapterIndexAt(t);
		if (idx !== activeChapterIndex) activeChapterIndex = idx;
		if (openChapterTranscriptIndex !== null && videoPlaying && idx !== openChapterTranscriptIndex) {
			openChapterTranscriptIndex = idx;
		}
	}

	function chapterIndexAt(t: number): number {
		const ch = report.chapters;
		let idx = 0;
		for (let i = 0; i < ch.length; i++) {
			if (ch[i].start <= t) idx = i;
			else break;
		}
		return idx;
	}

	// Ссылки из глобального поиска могут сразу открыть нужный блок и таймкод.
	$effect(() => {
		if (!browser || !report.video || !playerComp) return;
		const raw = page.url.searchParams.get('t') ?? '';
		if (!raw || raw === appliedUrlSeek) return;
		const target = Number(raw);
		if (!Number.isFinite(target) || target < 0) return;
		appliedUrlSeek = raw;
		seekTo = target;
		activeChapterIndex = chapterIndexAt(target);
		playbackStarted = true;
		setTimeout(() => playerComp?.seekAndPlay?.(target), 0);
	});

	// Прямая ссылка на дополнительные материалы должна раскрывать свернутый блок.
	$effect(() => {
		if (browser && page.url.hash === '#additional-title') additionalOpen = true;
	});

	// Блок на позиции плеера: держится и на паузе (пока воспроизведение хоть раз начиналось).
	const playingIndex = $derived(playbackStarted ? activeChapterIndex : -1);
	// Активный пункт в «Содержании»: воспроизведение приоритетнее скролла.
	const navActive = $derived(playingIndex >= 0 ? playingIndex : scrollIndex);

	// Скролл-спай: какой блок сейчас в зоне чтения (когда видео не играет).
	$effect(() => {
		const ids = report.chapters.map((_, i) => `ch-${i + 1}`);
		const nodes = ids
			.map((id) => document.getElementById(id))
			.filter((n): n is HTMLElement => Boolean(n));
		if (!nodes.length) return;

		// The reading line sits below everything pinned at the top (header, pinned video, «Главы» bar),
		// so the counter names the chapter the reader actually sees rather than the one hidden under the video.
		let frame = 0;
		const update = () => {
			frame = 0;
			const jump = layoutEl?.querySelector<HTMLElement>('.chapter-jump');
			const jumpBottom = jump && jump.offsetParent ? jump.getBoundingClientRect().bottom : 0;
			const masthead = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--masthead-offset')) || 0;
			const covered = Math.min(Math.max(jumpBottom, masthead, 0), window.innerHeight * 0.6);
			const line = covered + (window.innerHeight - covered) * 0.25;
			let idx = 0;
			for (let i = 0; i < nodes.length; i++) {
				if (nodes[i].getBoundingClientRect().top <= line) idx = i;
				else break;
			}
			if (idx !== scrollIndex) scrollIndex = idx;
		};
		const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };
		window.addEventListener('scroll', schedule, { passive: true });
		window.addEventListener('resize', schedule);
		// Pinning the video or sliding the sticky bars moves the chapters without a scroll event,
		// e.g. right after a search link opens #ch-N and starts playback.
		window.addEventListener('transitionend', schedule);
		const resizes = new ResizeObserver(schedule);
		resizes.observe(document.body);
		const pinned = layoutEl?.querySelector('.video-pin');
		if (pinned) resizes.observe(pinned);
		schedule();

		return () => {
			cancelAnimationFrame(frame);
			resizes.disconnect();
			window.removeEventListener('scroll', schedule);
			window.removeEventListener('resize', schedule);
			window.removeEventListener('transitionend', schedule);
		};
	});

	function seekVideo(start: number) {
		videoTime = start;
		seekTo = start;
		activeChapterIndex = chapterIndexAt(start);
		playbackStarted = true;
		// Синхронно, внутри жеста — иначе на мобильных play() блокируется.
		playerComp?.seekAndPlay?.(start);

	}

	async function selectChapter(index: number) {
		scrollIndex = index;
		await tick();
		const card = document.getElementById(`ch-${index + 1}`);
		card?.querySelector('h3')?.focus({ preventScroll: true });
		card?.scrollIntoView({ block: 'start' });
	}

	async function onSearchHit(hit: SearchHit, seek: boolean, href: string) {
		await goto(href, { reset: false });
		selectedSearchAnchor = fragmentAnchor(hit);
		if (hit.chapterIndex != null) {
			if (hit.kind === 'transcript' && hasTranscript) {
				const target = (hit.start ?? report.chapters[hit.chapterIndex].start);
				openTranscriptReader(hit.chapterIndex, undefined, target, seek);
				return;
			}
			void tick().then(() => {
				const target = document.getElementById(selectedSearchAnchor);
				if (target) { target.tabIndex = -1; target.focus({ preventScroll: true }); }
			});
			const target = seek
				? (hit.start ?? report.chapters[hit.chapterIndex].start)
				: hit.start ?? report.chapters[hit.chapterIndex].start;
			if (seek) seekVideo(target);
			document.getElementById(`ch-${hit.chapterIndex + 1}`)?.scrollIntoView({ block: 'start' });
			return;
		}
		if (hit.zone === 'additional') {
			if (selectedSearchAnchor.startsWith('exercise-')) {
				exercisesExpanded = true;
				if (seek && hit.start != null) seekVideo(hit.start);
				void tick().then(() => requestAnimationFrame(() => {
					const target = document.getElementById(selectedSearchAnchor);
					if (!target) return;
					target.tabIndex = -1;
					target.focus({ preventScroll: true });
					target.scrollIntoView({ block: 'start' });
				}));
				return;
			}
			additionalOpen = true;
			requestAnimationFrame(() => {
				const target = document.getElementById('additional-title');
				target?.focus({ preventScroll: true });
				target?.scrollIntoView({ block: 'start' });
			});
			return;
		}
		void tick().then(() => {
			const target = document.getElementById(selectedSearchAnchor);
			if (target) { target.tabIndex = -1; target.focus({ preventScroll: true }); }
		});
		if (hit.zone === 'theses') {
			document.getElementById('overview-title')?.scrollIntoView({ block: 'start' });
			return;
		}
		document.querySelector('.report-head')?.scrollIntoView({ block: 'start' });
	}
</script>

<PageMetadata cover={shareCover} coverAlt={shareArtwork?.title ?? report.title} title={`${report.title} — ${SITE_NAME}`} description={communityArchive && gate.length ? undefined : report.subtitle} type="article" {language} noindex={communityArchive && gate.length > 0} />

{#if locked}
	{#if !isPrivateReport(report.slug, collections)}
		<ReportPreview {report} targets={gate} collection={returnCollection} {archiveReturn} {collectionReturn} {language} />
	{:else}
		<Lock
			targets={gate} {archiveReturn}
			title={report.title}
			subtitle={language === 'en' ? 'Internal recording. Enter its collection key.' : 'Внутренняя запись. Для просмотра нужен ключ этой коллекции.'}
		/>
	{/if}
{:else}
<article class="report recording-surface container" class:with-presentation={Boolean(presentation)} class:watching-slides={Boolean(presentation) && presentationMode === 'watch'} data-presentation-mode={presentation ? presentationMode : undefined} data-slide-following={presentation ? String(presentationFollowing) : undefined}>
	{#snippet recordingLinks()}
		{#if otherCollections.length && !returnCollection?.isolated}
			<details class="memberships">
				<summary>{language === 'en' ? 'Other collections' : 'Ещё в коллекциях'} · {otherCollections.length}</summary>
				{#each otherCollections as collection, i (collection.slug)}
					<a href="{base}/collections/{collection.slug}/">{collection.title}</a>{i < otherCollections.length - 1 ? ', ' : ''}
				{/each}
			</details>
		{/if}
		<nav class="reading-shortcuts" aria-label={language === 'en' ? 'Recording shortcuts' : 'Переходы по записи'}>
			{#if videoFirst}{:else if narrow.current && report.video}<a href="#recording-video">{language === 'en' ? 'Go to video' : 'К видео'}</a>{:else}<a href={overview ? '#overview-title' : '#chapters-title'}>{language === 'en' ? 'Read notes' : 'К конспекту'}</a>{/if}
			<a href="#report-search" onclick={(event) => { event.preventDefault(); document.querySelector<HTMLInputElement>('#report-search input')?.focus(); }}>{language === 'en' ? 'Search recording' : 'К поиску по записи'}</a>
		</nav>
	{/snippet}
	{#snippet recordingHeading()}
	<RecordingHeader chapter={Boolean(entryChapter)} slug={report.slug} details={!videoFirst} title={entryChapter?.title ?? report.title} duration={report.duration} collection={returnCollection} {collectionReturn} {archiveReturn} searchBar={Boolean(highlightQuery.trim())} {language}>
		{#snippet beforeTitle()}{#if entryChapter}<p class="entry-source">{report.title}</p>{/if}{/snippet}
		{#snippet afterTitle()}
			{#if entryChapter}<p class="entry-label">{language === 'en' ? 'Chapter' : 'Глава'} {entryIndex + 1} / {report.chapters.length} · <time>{formatTime(entryTime)}</time></p>
			{:else if !overview && report.subtitle}<p class="subtitle">{report.subtitle}</p>{/if}
		{/snippet}
		{#if !videoFirst}{@render recordingLinks()}{/if}
	</RecordingHeader>
	{/snippet}
	{#if narrow.current || !report.video || (presentation && presentationMode === 'watch')}{@render recordingHeading()}{/if}

	{#if highlightQuery.trim()}
		<div class="search-context-marker" aria-hidden="true" bind:this={searchContextMarker}></div>
		<div bind:this={searchContextEl} class="search-context" class:search-context-hidden={searchContextHidden} onfocusin={() => { headerState.hidden = false; }} aria-label={language === 'en' ? 'Active search' : 'Активный поиск'}>
			<span class="search-query">{language === 'en' ? 'Search:' : 'Поиск:'} <strong>{highlightQuery}</strong></span>
			<div class="fragment-navigation" role="group" aria-label={language === 'en' ? 'Search match navigation' : 'Навигация по найденным фрагментам'}>
				<Button type="button" aria-label={language === 'en' ? 'Previous match' : 'Предыдущий фрагмент'} disabled={searchBusy || searchFragmentIndex <= 0} onclick={() => stepSearchFragment(-1)}>
					{#snippet render({ props })}
						<button {...props}><span aria-hidden="true">←</span></button>
					{/snippet}
				</Button>
				<span role="status" aria-live="polite"><span class="short-action">{searchBusy ? '…' : searchFragmentIndex >= 0 ? `${language === 'en' ? 'Match' : 'Совп.'} ${searchFragmentIndex + 1}/${searchFragments.length}` : `${language === 'en' ? 'Total' : 'Всего'} ${searchFragments.length}`}</span><span class="long-action">{language === 'en' ? (searchBusy ? 'Searching…' : searchFragmentIndex >= 0 ? `Match ${searchFragmentIndex + 1} of ${searchFragments.length}` : `Matches: ${searchFragments.length}`) : (searchBusy ? 'Ищем…' : searchFragmentIndex >= 0 ? `Фрагмент ${searchFragmentIndex + 1} из ${searchFragments.length}` : `Фрагментов: ${searchFragments.length}`)}</span></span>
				<Button type="button" aria-label={language === 'en' ? 'Next match' : 'Следующий фрагмент'} disabled={searchBusy || !searchFragments.length || searchFragmentIndex >= searchFragments.length - 1} onclick={() => stepSearchFragment(1)}>
					{#snippet render({ props })}
						<button {...props}><span aria-hidden="true">→</span></button>
					{/snippet}
				</Button>
			</div>
			{#if collectionReturn || archiveReturn}
				{@const backLabel = collectionReturn ? (language === 'en' ? 'Collection results' : 'К результатам коллекции') : (language === 'en' ? 'Back to search results' : 'К результатам поиска')}
				<a href={collectionReturn || archiveReturn} aria-label={backLabel}><span class="long-action">{backLabel}</span><span class="short-action">{language === 'en' ? 'Results' : 'К выдаче'}</span></a>
			{:else}<Button type="button" onclick={() => { document.getElementById('report-search')?.scrollIntoView({ block: 'start' }); document.querySelector<HTMLInputElement>('#report-search input')?.focus({ preventScroll: true }); }}>
				{#snippet render({ props })}
					<button {...props}><span class="long-action">{language === 'en' ? 'View results' : 'К результатам'}</span><span class="short-action">{language === 'en' ? 'Results' : 'К выдаче'}</span></button>
				{/snippet}
			</Button>{/if}
			<Button type="button" aria-label={language === 'en' ? 'Remove highlight' : 'Убрать подсветку'} onclick={() => { const url = new URL(page.url.href); url.searchParams.delete('q'); url.searchParams.delete('results'); void goto(url, { replace: true, reset: false }); }}>
				{#snippet render({ props })}
					<button {...props}><span class="long-action">{language === 'en' ? 'Remove highlight' : 'Убрать подсветку'}</span><span class="short-action" aria-hidden="true">×</span></button>
				{/snippet}
			</Button>
		</div>
	{/if}

	{#snippet overviewBlock()}
		<RecordingOverview text={overview} query={highlightQuery} selected={Boolean(highlightQuery) && selectedSearchAnchor === 'overview-title'} {language} related={report.related_reports} />
	{/snippet}
	{#if presentation}
		<div class="presentation-controls">
			<div class="presentation-modes" role="group" aria-label="Режим лекции">
				<Button aria-pressed={presentationMode === 'read'} onclick={() => setPresentationMode('read')}>Читать</Button>
				<Button aria-pressed={presentationMode === 'watch'} onclick={() => setPresentationMode('watch')}>Смотреть</Button>
			</div>
			<Button onclick={() => presentationViewer?.openGallery()}>Презентация · {presentation.slides.length} слайдов</Button>
			<span class="presentation-status">{presentationFollowing ? 'Слайды следуют за видео' : 'Самостоятельный просмотр'}</span>
			{#if presentationMode === 'watch'}<Button class="presentation-emphasis" aria-pressed={slideEmphasis} onclick={() => { slideEmphasis = !slideEmphasis; }}>{slideEmphasis ? 'Увеличить видео' : 'Увеличить слайд'}</Button>{/if}
		</div>
		<PresentationViewer bind:this={presentationViewer} surface="dialogs" deck={presentation} mode={presentationMode} time={videoTime} selectedId={presentationSelectedId} following={presentationFollowing} onSelect={selectPresentationSlide} onFollow={followPresentation} onBrowse={browsePresentation} onSeek={seekPresentation} />
	{:else if presentationError}
		<p class="presentation-error">Не удалось проверить материалы лекции. <Button onclick={() => { presentationRetry += 1; }}>Попробовать снова</Button></p>
	{/if}
	<div class="layout" class:no-video={!report.video} class:watch-layout={Boolean(presentation) && presentationMode === 'watch'} class:video-emphasis={!slideEmphasis} bind:this={layoutEl}>
		<aside class="rail">
			{#if report.video && openChapterTranscriptIndex === null}
				<div id="recording-video" class="video-pin" class:playback-started={playbackStarted && !(presentation && presentationMode === 'read')} bind:this={playerEl}>
					<VideoPlayer
						bind:this={playerComp}
						video={report.video}
						sourceUrl={report.source_url}
						{seekTo}
						autoplay={videoPlaying}
						onTime={onVideoTime}
						onPlaying={(p) => {
							videoPlaying = p;
							if (p) playbackStarted = true;
						}}
						{language}
						detachSourceLink={detachedSourceLink}
						bind:sourceLink
					/>
				</div>
			{/if}
			<!-- На узком экране видео идёт сразу за заголовком; ведущий, подколлекция и переходы — под ним -->
			{#if videoFirst}
				<div class="mobile-details">
					<!-- The pinned player stays compact: its source link stays here and scrolls away. -->
					{#if detachedSourceLink && sourceLink}
						<a class="source-link" href={sourceLink.href} target="_blank" rel="noopener noreferrer"><span>{sourceLink.label}</span><ArrowSquareOut size={14} aria-hidden="true" /></a>
					{/if}
					<RecordingDetails slug={report.slug} chapter={Boolean(entryChapter)} preferredCollection={returnCollection?.slug} {language} />
					{@render recordingLinks()}
				</div>
			{/if}
			<!-- На узком экране видео идёт первым, краткое описание — сразу под ним -->
			{#if narrow.current && overview}<div class="mobile-overview">{@render overviewBlock()}</div>{/if}
			{#if presentation && presentationMode === 'watch'}
				<div class="presentation-slot">
					<PresentationViewer deck={presentation} mode="watch" time={videoTime} selectedId={presentationSelectedId} following={presentationFollowing} onSelect={selectPresentationSlide} onFollow={followPresentation} onBrowse={browsePresentation} onSeek={seekPresentation} onGallery={() => presentationViewer?.openGallery()} onZoom={() => presentationViewer?.openZoom()} />
				</div>
			{/if}
			<div class="nav-scroll">
				<ChapterNav chapters={report.chapters} onSelect={selectChapter} onPlay={report.video ? seekVideo : undefined} active={navActive} {language} />
			</div>
		</aside>

		<div class="content">
			{#if !narrow.current && report.video && (!presentation || presentationMode === 'read')}{@render recordingHeading()}{/if}
			<div class="scoped-search-wrap">
				<ScopedArchiveSearch
					kind="report"
					reportSlug={report.slug}
					reportSlugs={returnCollection?.items ?? [report.slug]}
					collectionSlug={returnCollection?.slug ?? ''}
					{language}
					onHit={onSearchHit}
					onResults={updateSearchResults}
				/>
			</div>

			<div class="top-sections">
			{#snippet exerciseItem(exercise: SeminarExercise & { section: string })}
				<li id={exerciseAnchor(exercise.start)} class:current-search-fragment={Boolean(highlightQuery) && selectedSearchAnchor === exerciseAnchor(exercise.start)}>
					{#if report.video}
						<Button type="button" onclick={() => seekVideo(exercise.start)} title={language === 'en' ? 'Watch exercise from this point' : 'Смотреть упражнение с этого момента'}>
							{#snippet render({ props })}
								<button {...props} class="exercise-time">
							<Play size={11} weight="fill" aria-hidden="true" /><span class="mono">{formatTime(exercise.start)}</span>
						</button>
							{/snippet}
						</Button>
					{:else}
						<span class="exercise-time-static mono">{formatTime(exercise.start)}</span>
					{/if}
					<div><span class="exercise-group">{exercise.section}</span><span>{exercise.text}</span></div>
				</li>
			{/snippet}

			{#if !narrow.current && overview}{@render overviewBlock()}{/if}

			{#if exerciseItems.length > 0}
				<section class="exercise-overview" aria-labelledby="exercises-title">
					<div class="section-heading section-heading--plain"><h2 id="exercises-title">{language === 'en' ? 'Exercises' : 'Упражнения'}</h2></div>
					<ul>{#each exerciseItems.slice(0, exerciseItems.length === 4 ? 4 : 3) as exercise (exercise.start)}{@render exerciseItem(exercise)}{/each}</ul>
					{#if exerciseItems.length > 4}
						<div class="more-exercises"><Collapsible bind:open={exercisesExpanded}>
	<CollapsibleTrigger>
		{#snippet render({ props })}
			<button {...props} class="disclosure-trigger">{language === 'en' ? `All ${exerciseItems.length} exercises` : `Все упражнения · ${exerciseItems.length}`} <CaretDown size={16} /></button>
		{/snippet}
	</CollapsibleTrigger>
	<CollapsiblePanel keepMounted>
							<ul>{#each exerciseItems.slice(3) as exercise (exercise.start)}{@render exerciseItem(exercise)}{/each}</ul>
						</CollapsiblePanel>
</Collapsible></div>
					{/if}
				</section>
			{/if}

			{#if hasAdditional}
				<section class:current-search-fragment={Boolean(highlightQuery) && selectedSearchAnchor === 'additional-title'} class="additional" aria-labelledby="additional-title">
					<div class="additional-disclosure"><Collapsible bind:open={additionalOpen}>
	<CollapsibleTrigger>
		{#snippet render({ props })}
			<button {...props} id="additional-title" class="disclosure-trigger additional-summary">
							<span class="additional-title" role="heading" aria-level="2">{language === 'en' ? 'Lecture Materials' : 'Материалы лекции'}</span>
							<span class="additional-summary-action">
								<span>{language === 'en' ? (additionalOpen ? 'Collapse' : 'Expand') : (additionalOpen ? 'Свернуть' : 'Раскрыть')}</span>
								<CaretDown size={18} aria-hidden="true" />
							</span>
						</button>
		{/snippet}
	</CollapsibleTrigger>
	<CollapsiblePanel keepMounted>
						<div class="additional-content">

			{#if reportFocusTabs.length > 0}
				<section class="focus-section extra-block" aria-label={language === 'en' ? 'Topic views' : 'Тематические срезы'}>
					<h3 class="extra-title">{language === 'en' ? 'Topic Views' : 'Тематические срезы'}</h3>
					<Tabs value={activeFocusTab} onValueChange={(next) => { if (next) activeFocusTab = next; }}>
					<TabsList class="focus-tablist" aria-label={language === 'en' ? 'Topic views' : 'Тематические срезы'}>
						{#each reportFocusTabs as tab (tab.id)}
							<TabsTab value={tab.id}>{tab.title}</TabsTab>
						{/each}
					</TabsList>

					{#each reportFocusTabs as tab (tab.id)}
						{#if activeFocusTab === tab.id}
							<TabsPanel value={tab.id} class="focus-panel">
								{#if tab.intro?.length}
									<div class="focus-intro">
										{#each tab.intro as item, line (line)}
											<p>{item}</p>
										{/each}
									</div>
								{/if}
								<div class="focus-items">
									{#each tab.items as item (item.start)}
										<article class="focus-item">
											<header>
												{#if report.video}
													<Button type="button" onclick={() => seekVideo(item.start)} title={language === 'en' ? 'Watch from this point' : 'Смотреть с этого момента'}>
														{#snippet render({ props })}
															<button {...props} class="focus-time">
													<Play size={11} weight="fill" aria-hidden="true" />
														<span class="mono">{formatTime(item.start)}</span>
													</button>
														{/snippet}
													</Button>
												{:else}
													<span class="focus-time focus-time-static mono">{formatTime(item.start)}</span>
												{/if}
												<h2>{item.title}</h2>
											</header>
											<p>{item.summary}</p>
											{#if item.theses.length}
												<ul>
													{#each item.theses as thesis, line (line)}
														<li>{thesis}</li>
													{/each}
												</ul>
											{/if}
										{#if !communityArchive}<p class="views"><VisitCounter target={{ kind: 'report', slug: report.slug }} suffix={language === 'en' ? 'historical visits' : 'исторических открытий'} /></p>{/if}
</article>
									{/each}
								</div>
							</TabsPanel>
						{/if}
					{/each}
				</Tabs>
				</section>
			{/if}

			{#if hasStudyMaterials || hasTranscript}
				<ReportStudyMaterials slug={report.slug} materials={reportMaterials} {hasTranscript} active={additionalOpen} {language} />
			{/if}
						</div>
					</CollapsiblePanel>
</Collapsible></div>
				</section>
			{/if}
			</div>

			<section class="chapters" aria-labelledby="chapters-title">
				{#if report.chapters.length > 1}
					<div class="chapter-jump">
						<Select value={String(scrollIndex)} onValueChange={(value) => { if (value != null) void selectChapter(Number(value)); }}>
							<SelectTrigger class="chapter-jump-trigger" aria-label={language === 'en' ? 'Choose chapter' : 'Выбрать главу'}>
								{language === 'en' ? 'Chapter' : 'Глава'} {scrollIndex + 1} {language === 'en' ? 'of' : 'из'} {report.chapters.length} ▾
							</SelectTrigger>
							<SelectContent class="chapter-jump-list">
								{#each report.chapters as chapter, index (index)}
									<SelectItem value={String(index)}>{index + 1}. {chapter.title}</SelectItem>
								{/each}
							</SelectContent>
						</Select>
					</div>
				{/if}
				<div class="section-heading section-heading--plain"><h2 id="chapters-title">{language === 'en' ? 'Chapters' : 'Главы'}</h2></div>
				{#each report.chapters as chapter, i (chapter.start)}
					<div>
						<ChapterCard
							{chapter}
							index={i}
							onSeek={report.video ? seekVideo : undefined}
							playing={playingIndex === i}
							live={videoPlaying && playingIndex === i}
							highlight={highlightQuery}
							searchSelected={Boolean(highlightQuery) && selectedSearchAnchor === `ch-${i + 1}`}
							transcriptAvailable={hasTranscript}
							onOpenTranscript={(trigger) => openTranscriptReader(i, trigger)}
							{language}
						/>
						{#if presentation && chapterPresentationSlides(i + 1).length}
							<div class="chapter-slides">
								<p>Слайды к этой главе · {chapterPresentationSlides(i + 1).length}</p>
								<div class="chapter-slide-grid" id={`chapter-slides-${i + 1}`}>
									{#each visibleChapterSlides(i + 1) as slide (slide.id)}
										<Button class="chapter-slide" aria-pressed={selectedPresentationSlide?.id === slide.id} onclick={(event) => openChapterSlide(slide, i + 1, event.currentTarget as HTMLElement)} aria-label={`Открыть слайд ${slide.number}. ${slide.title}`}><img src={slide.thumbnail} alt="" width="200" height="113" loading="lazy" /><span>{slide.number}. {slide.title}</span>{#if selectedPresentationSlide?.id === slide.id}<span class="selected-slide-label">Выбран</span>{/if}</Button>
									{/each}
								</div>
								{#if chapterPresentationSlides(i + 1).length > slidePreviewCount}<Button class="chapter-slides-toggle" aria-expanded={Boolean(expandedSlideChapters[i + 1])} aria-controls={`chapter-slides-${i + 1}`} onclick={() => { expandedSlideChapters[i + 1] = !expandedSlideChapters[i + 1]; }}>{expandedSlideChapters[i + 1] ? 'Свернуть слайды главы' : `Все слайды главы · ${chapterPresentationSlides(i + 1).length}`}</Button>{/if}
							</div>
						{/if}
						{#if presentation && presentationMode === 'read' && presentationReadingChapter === i + 1}
							<div class="reading-slide-panel" id="presentation-reading" data-chapter={i + 1}>
								<PresentationViewer deck={presentation} mode="read" time={videoTime} selectedId={presentationSelectedId} following={presentationFollowing} onSelect={selectPresentationSlide} onFollow={followPresentation} onBrowse={browsePresentation} onSeek={seekPresentation} onGallery={() => presentationViewer?.openGallery()} onZoom={() => presentationViewer?.openZoom()} onClose={closePresentationPanel} />
							</div>
						{/if}
					</div>
				{/each}
			</section>

			<!-- A raw upload name («… [videoId].mp4») is a technical trace, not a credit for the reader. -->
			{#if report.source_name && !/\.(mp4|mkv|webm|mov|avi|m4a|mp3|wav|ogg)$|\[[\w-]{6,}\]/i.test(report.source_name)}<p class="source label">{report.source_name}</p>{/if}
			<nav class="recording-end" aria-label={language === 'en' ? 'Continue reading' : 'Продолжить чтение'}>
				{#if nextLesson}
					<a data-sveltekit-reload href={nextLesson.href}>
						<span>{language === 'en' ? 'Next in collection' : 'Следующая запись в коллекции'} →</span>
						{nextLesson.title}
					</a>
				{:else if returnCollection}
					<a href={base + '/collections/' + returnCollection.slug + '/'}>← {returnCollection.title}</a>
				{:else}
					<a href={base + '/'}>← {language === 'en' ? 'Archive' : 'К архиву'}</a>
				{/if}
			</nav>
		</div>
	</div>
</article>
	{#if openChapterTranscriptIndex !== null}
		<TranscriptReader
			chapter={report.chapters[openChapterTranscriptIndex]}
			chapterIndex={openChapterTranscriptIndex}
			chapterCount={report.chapters.length}
			transcriptChapter={transcriptChapters[openChapterTranscriptIndex]}
			video={report.video}
			sourceUrl={report.source_url}
			initialTime={readerInitialTime}
			autoplay={readerAutoplay}
			loadState={chapterTranscriptLoadState}
			highlight={highlightQuery}
			{language}
			onClose={closeTranscriptReader}
			onPrevious={openChapterTranscriptIndex > 0 ? () => showTranscriptChapter(-1) : undefined}
			onNext={openChapterTranscriptIndex < report.chapters.length - 1 ? () => showTranscriptChapter(1) : undefined}
			onRetry={() => ensureTranscriptChapters().catch(() => {})}
			onSeek={report.video ? seekFromTranscript : undefined}
			onTime={onVideoTime}
			onPlaying={(playing) => {
				videoPlaying = playing;
				if (playing) playbackStarted = true;
			}}
		/>
	{/if}
{/if}

<style>
	.presentation-controls { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; padding: 12px 0; border-bottom: 1px solid var(--line); margin-bottom: 24px; }
	.presentation-controls :global(button), .presentation-error :global(button) { min-height: 44px; border: 1px solid transparent; border-radius: var(--radius); padding: 8px 14px; color: var(--accent-ink); background: transparent; cursor: pointer; font: 16px/1.4 var(--font-ui); }
	.presentation-controls :global(button:hover), .presentation-error :global(button:hover) { background: var(--paper-2); }
	.presentation-controls :global(button:focus-visible), .chapter-slides :global(button:focus-visible), .presentation-error :global(button:focus-visible) { outline: 3px solid var(--focus); outline-offset: 3px; }
	.presentation-modes { display: inline-flex; gap: 4px; border: 1px solid var(--edge); border-radius: var(--radius); padding: 3px; }
	.presentation-modes :global(button[aria-pressed=true]) { color: var(--paper); background: var(--accent-ink); }
	.presentation-controls :global(.presentation-emphasis) { margin-left: auto; }
	.presentation-status { font: 14px/1.45 var(--font-ui); color: var(--ink-soft); }
	.presentation-slot { min-width: 0; scroll-margin-top: calc(var(--recording-header-offset, 0px) + var(--search-context-height, 0px) + var(--mobile-sticky-h, 0px) + 20px); }
	.chapter-slides { margin: -8px 0 28px; padding-left: 54px; }
	.chapter-slides > p { color: var(--ink-soft); font: 14px/1.4 var(--font-ui); margin: 0 0 12px; }
	.chapter-slide-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); align-items: start; gap: 16px; }
	.chapter-slides :global(.chapter-slide) { min-width: 0; width: 100%; display: flex; flex-direction: column; gap: 8px; padding: 4px; text-align: left; background: transparent; border: 2px solid transparent; border-radius: var(--radius); color: var(--accent-ink); cursor: pointer; font: 14px/1.4 var(--font-ui); overflow-wrap: anywhere; }
	.chapter-slides :global(.chapter-slide[aria-pressed=true]) { border-color: var(--accent-ink); background: var(--paper-2); }
	.chapter-slides img { display: block; width: 100%; height: auto; }
	.selected-slide-label { color: var(--ink); font-weight: 600; }
	.chapter-slides :global(.chapter-slide:hover span) { text-decoration: underline; text-underline-offset: .2em; }
	.chapter-slides :global(.chapter-slides-toggle) { min-height: 44px; padding: 8px 0; margin-top: 8px; color: var(--accent-ink); background: transparent; border: 0; cursor: pointer; font: 14px/1.4 var(--font-ui); text-decoration: underline; text-underline-offset: .2em; }
	.reading-slide-panel { min-width: 0; margin: 0 0 32px; padding: 12px 0 24px; border-top: 1px solid var(--line-strong); border-bottom: 1px solid var(--line-strong); scroll-margin-top: calc(var(--recording-header-offset, 0px) + var(--search-context-height, 0px) + var(--mobile-sticky-h, 0px) + 60px); }
	.presentation-error { color: var(--ink-soft); font: 16px/1.5 var(--font-ui); }
	@media (min-width: 961px) {
		.watch-layout { grid-template-columns: minmax(280px, .8fr) minmax(0, 1.2fr); gap: 24px 32px; }
		.watch-layout.video-emphasis { grid-template-columns: minmax(0, 1.2fr) minmax(280px, .8fr); }
		.watch-layout .rail { display: contents; }
		.watch-layout .video-pin { grid-column: 1; grid-row: 1; position: sticky; top: calc(var(--recording-header-offset, 0px) + 12px); }
		.watch-layout .presentation-slot { grid-column: 2; grid-row: 1; overflow: visible; }
		.watch-layout .nav-scroll { grid-column: 1; grid-row: 2; position: sticky; top: calc(var(--recording-header-offset, 0px) + 12px); max-height: calc(100dvh - var(--recording-header-offset, 0px) - 24px); }
		.watch-layout .content { grid-column: 2; grid-row: 2; }
	}
	@media (max-width: 960px) {
		.presentation-controls { gap: 8px; margin-top: 20px; margin-bottom: 12px; }
		.presentation-controls :global(button) { padding: 8px 10px; }
		.presentation-controls :global(.presentation-emphasis) { display: none; }
		.presentation-slot { overflow: visible; }
		.watch-layout .video-pin { order: 0; }
		.watch-layout .presentation-slot { order: 1; }
		.watch-layout .nav-scroll { order: 2; }
		.watch-layout .content { order: 3; }
		.chapter-slides { padding-left: 0; }
		.chapter-slide-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
	}
	.mobile-overview { min-width: 0; }
	.mobile-details { min-width: 0; margin: 0 0 8px; }
	.mobile-details :global(.recording-details) { margin-top: 0; }
	.reading-shortcuts { display: flex; gap: 16px; flex-wrap: wrap; }
	.reading-shortcuts a { display: inline-flex; align-items: center; min-height: 44px; color: var(--accent-ink); text-decoration: underline; font: var(--text-control)/1.4 var(--font-ui); }
	.chapter-jump { display: none; }
	.short-action { display: none; }
	@media (min-width: 961px) {
		.reading-shortcuts:not(:focus-within) { position: absolute; clip-path: inset(50%); width: 1px; height: 1px; overflow: hidden; }
	}
	@media (max-width: 960px) {
		.chapter-jump { display: block; position: sticky; top: calc(var(--masthead-offset, 0px) + var(--search-context-height, 0px) + var(--mobile-sticky-h, 0px)); transition: top .2s ease; background: var(--paper); z-index: 4; border-bottom: 1px solid var(--line); }
		:global(.chapter-jump-trigger) { width: 100%; text-align: start; background: var(--paper); border: none; color: var(--accent-ink); min-height: 44px; cursor: pointer; font: var(--text-control)/1.4 var(--font-ui); }
		:global(.chapter-jump-list) { width: min(92vw, 440px); max-height: min(48dvh, var(--available-height)); overflow: auto; background: var(--paper); color: var(--ink); border: 1px solid var(--edge); }
		:global(.chapter-jump-list [role=option]) { padding: 10px; min-height: 44px; font: var(--text-control)/1.45 var(--font-ui); cursor: pointer; }
		:global(.chapter-jump-list [data-highlighted]), :global(.chapter-jump-list [aria-selected=true]) { background: var(--surface); color: var(--accent-ink); }
		:global(body:has(.chapter-jump) .to-top) { display: none; }
	}

	.disclosure-trigger { text-align: start; font: inherit; color: inherit; background: transparent; border: 0; padding: 0; cursor: pointer; }
	h2 { overflow-wrap: anywhere; }
	.entry-source, .entry-label { color: var(--ink-soft); margin: 8px 0; font: 16px/1.5 var(--font-ui); }
	.entry-label time { font-family: var(--font-mono); color: var(--accent-ink); }
	.current-search-fragment { outline: 3px solid var(--focus); outline-offset: 8px; }
	:global(#report-search), :global(#overview-title), :global(#exercises-title), :global(#additional-title) { scroll-margin-top: calc(var(--recording-header-offset, 0px) + var(--search-context-height, 0px) + 20px); }
	.fragment-navigation { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
	.fragment-navigation [role="status"] { min-width: 130px; text-align: center; font-family: var(--font-ui); font-size: var(--text-label); }
	.search-context .search-query { flex: 1 1 180px; }
	.search-context button:disabled { opacity: .45; cursor: default; }
	@media (max-width: 760px) {
		.search-context { gap: 6px !important; padding: 8px !important; }
		.search-context .search-query { position: absolute; clip-path: inset(50%); width: 1px; height: 1px; overflow: hidden; }
		.search-context .long-action { display: none; }
		.short-action { display: inline; }
		.search-context { padding: 0 2px !important; column-gap: 4px !important; }
		.search-context a { font-size: var(--text-label); }
		.fragment-navigation { flex: 1; width: auto; flex-wrap: nowrap; gap: 2px; }
		.fragment-navigation [role="status"] { min-width: 0; font: 13px/1.3 var(--font-ui); font-variant-numeric: tabular-nums; }
		.report .search-context { flex-wrap: nowrap; }
		.search-context > a { flex-shrink: 0; white-space: nowrap; font: 14px/1.4 var(--font-ui); }
		.fragment-navigation button { flex-shrink: 0; }
		.search-context > button { flex-shrink: 0; }
		.search-context button { font-size: var(--text-label) !important; padding: 6px !important; min-width: 44px; }
	}
	@media (max-height: 500px) { .search-context { position: static !important; } .report { --search-context-height: 0px !important; } }

	.mobile-details .source-link { display: inline-flex; align-items: center; min-height: 44px; gap: 6px; color: var(--ink-soft); font: 14px/1.4 var(--font-ui); }
	.mobile-details .source-link:hover { color: var(--accent-ink); text-decoration: underline; }
	.mobile-details .source-link:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
	.search-context-marker { height: 0; }
	.search-context-hidden { transform: translateY(-100%); visibility: hidden; transition: top .2s ease, transform .2s ease, visibility 0s .2s !important; }
	.search-context { position: sticky; top: var(--masthead-offset, 0px); transition: top .2s ease, transform .2s ease; z-index: 30; display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px; margin-top: 20px; padding: 8px 0; background: var(--paper); border-bottom: 1px solid var(--line); font-size: 14px; }
	.search-context span { overflow-wrap: anywhere; min-width: 0; }
	.search-context button { min-height: 44px; padding: 6px 10px; color: var(--ink-soft); background: transparent; border: 0; font: var(--text-control)/1.4 var(--font-ui); cursor: pointer; }
	/* A full-height target: the bar is 45px tall, the text link alone was 24px. */
	.search-context a { display: inline-flex; align-items: center; min-height: 44px; color: var(--ink-soft); }
	.fragment-navigation button { min-width: 44px; }
	.fragment-navigation button span { font-size: 18px; }
	.search-context button:hover:not(:disabled) { background: color-mix(in srgb, var(--accent) 8%, var(--paper)); }
	.search-context button:focus-visible { outline: 3px solid var(--focus); outline-offset: 2px; }
	.report {
		padding-top: clamp(24px, 4vw, 52px);
		padding-bottom: 64px;
		max-width: 1320px;
	}

	.layout {
		display: grid;
		grid-template-columns: minmax(300px, 36%) minmax(0, 1fr);
		gap: clamp(32px, 4vw, 56px);
		align-items: start;
		margin-top: 38px;
	}

	.layout.no-video {
		grid-template-columns: minmax(240px, 28%) minmax(0, 1fr);
	}

	@media (min-width: 961px) {
		.report:has(.layout:not(.no-video)) { padding-top: 12px; }
		.report .search-context { top: var(--recording-header-offset, 0px); margin-top: 0; }
		.layout:not(.no-video) { margin-top: 0; }
		.search-context + .layout:not(.no-video) { margin-top: 12px; }
		.content :global(.report-head) { margin-bottom: 24px; }
	}

	.rail {
		position: sticky;
		top: calc(var(--recording-header-offset, 0px) + var(--search-context-height, 0px) + 12px);
		align-self: start;
		display: flex;
		flex-direction: column;
		gap: 14px;
		max-height: calc(100dvh - var(--recording-header-offset, 0px) - var(--search-context-height, 0px) - 24px);
		min-height: 0;
	}

	.video-pin {
		flex-shrink: 0;
		scroll-margin-top: calc(var(--recording-header-offset, 0px) + var(--search-context-height, 0px) + 12px);
	}

	.nav-scroll {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		overflow-x: hidden;
		overscroll-behavior: contain;
		-webkit-overflow-scrolling: touch;
		display: flex;
		flex-direction: column;
		gap: 12px;
		/* Тонкий скроллбар «под бумагу» */
		scrollbar-width: thin;
		scrollbar-color: var(--line-strong) transparent;
	}

	.nav-scroll::-webkit-scrollbar {
		width: 8px;
	}

	.nav-scroll::-webkit-scrollbar-track {
		background: transparent;
	}

	.nav-scroll::-webkit-scrollbar-thumb {
		background: var(--line-strong);
		border-radius: 999px;
		border: 2px solid var(--paper);
	}

	.nav-scroll::-webkit-scrollbar-thumb:hover {
		background: var(--ink-faint);
	}

	.subtitle {
		font-size: clamp(18px, 1.8vw, 22px);
		color: var(--ink-soft);
		max-width: 64ch;
		margin: 0;
		line-height: 1.55;
	}
	.views { margin: 24px 0 0; color: var(--ink-soft); font-size: 14px; }
	.memberships { margin: 4px 0 0; color: var(--ink-soft); font: 14px/1.45 var(--font-ui); }
	.memberships summary { padding-block: 12px; min-height: 44px; width: fit-content; cursor: pointer; }
	.recording-end { margin: 32px 0 12px; text-align: center; }
	.recording-end::before {
		content: '';
		display: block;
		margin: 0 auto 14px;
		width: 112px;
		height: 18px;
		background: var(--ornament);
		mask: var(--fleuron) center / contain no-repeat;
	}
	.recording-end a { display: inline-block; max-width: 42ch; padding-block: 10px; font: 22px/1.35 var(--font-display); color: var(--accent-ink); text-wrap: balance; text-decoration: none; }
	.recording-end a:hover { text-decoration: underline; text-underline-offset: 4px; }
	.recording-end span { display: block; margin-bottom: 6px; font: 14px/1.4 var(--font-ui); color: var(--ink-soft); }
	.memberships a { color: var(--accent); text-transform: none; letter-spacing: 0; }

	.exercise-overview {
		max-width: 920px;
		padding: 0;
	}
	.top-sections {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: clamp(34px, 4vw, 48px);
		align-items: start;
		margin-top: 40px;
	}
	.top-sections > .exercise-overview,
	.top-sections > .additional { min-width: 0; max-width: 920px; }
	.top-sections .section-heading h2 { font-size: clamp(24px, 2.8vw, 32px); }
	.section-heading { display: grid; grid-template-columns: 42px minmax(0, 1fr); gap: 12px; align-items: baseline; }
	.section-heading--plain { grid-template-columns: minmax(0, 1fr); }
	.section-heading h2 { margin: 0; font-size: clamp(24px, 3vw, 32px); font-weight: 500; line-height: 1.1; }


	.exercise-overview ul { display: grid; gap: 12px; margin: 20px 0 0; padding: 0; list-style: none; }
	.exercise-overview li { display: grid; grid-template-columns: auto minmax(0, 1fr); align-items: start; gap: 10px; font-size: 17px; line-height: 1.5; scroll-margin-top: calc(var(--recording-header-offset, 0px) + var(--search-context-height, 0px) + var(--mobile-sticky-h, 0px) + 20px); }
	.exercise-overview li > div { min-width: 0; }
	.exercise-group { display: block; margin-bottom: 2px; color: var(--accent-ink); font: 600 13px var(--font-ui); line-height: 1.4; }
	.more-exercises { margin-top: 14px; }
	.more-exercises .disclosure-trigger { min-height: var(--hit); display: inline-flex; align-items: center; gap: 7px; color: var(--accent); cursor: pointer; font-family: var(--font-mono); font-size: var(--text-label); letter-spacing: 0.06em; text-transform: uppercase; list-style: none; }

	.more-exercises .disclosure-trigger:focus-visible { outline: 3px solid var(--focus); outline-offset: 4px; }
	.more-exercises .disclosure-trigger :global(svg) { transition: transform 0.2s ease; }
	.more-exercises .disclosure-trigger[data-open] :global(svg) { transform: rotate(180deg); }
	.more-exercises ul { margin-top: 14px; }

	.chapters { margin-top: 56px; }

	.chapters > .section-heading { margin-bottom: 10px; }
	.chapters > .section-heading + div :global(.chapter) { border-top: 0; }
	.additional { margin-top: 0; }
	.additional-disclosure { border: 0; }
	.additional-summary {
		min-height: 58px;
		padding: 8px 0 12px;
		list-style: none;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 20px;
		cursor: pointer;
	}

	.additional-summary:focus-visible {
		outline: 3px solid var(--focus);
		outline-offset: 5px;
		border-radius: 4px;
	}
	.additional-title {
		font-size: clamp(24px, 2.8vw, 32px);
		font-weight: 500;
		line-height: 1.1;
	}
	.additional-summary-action {
		flex: 0 0 auto;
		display: inline-flex;
		align-items: center;
		gap: 8px;
		color: var(--accent);
		font-family: var(--font-mono);
		font-size: var(--text-label);
		letter-spacing: 0.06em;
		text-transform: uppercase;
	}
	.additional-summary-action :global(svg) { transition: transform 0.2s ease; }
	.additional-summary[data-open] .additional-summary-action :global(svg) { transform: rotate(180deg); }
	.additional-content { padding-top: 2px; }
	.extra-block { margin-top: 0; }
	.extra-title { margin: 0 0 14px; font-size: 20px; font-weight: 500; }

	.focus-section {
		margin-top: 0;
		border-top: 1px solid var(--line-strong);
		border-bottom: 1px solid var(--line);
		padding: 18px 0 24px;
	}

	:global(.focus-tablist) {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		margin-bottom: 18px;
	}

	:global(.focus-tablist button) {
		border: 1px solid var(--line-strong);
		border-radius: 999px;
		padding: 6px 14px;
		background: transparent;
		color: var(--ink-soft);
		font: inherit;
		font-size: 13px;
		cursor: pointer;
		transition:
			color 0.2s ease,
			background 0.2s ease,
			border-color 0.2s ease;
	}

	:global(.focus-tablist button:hover),
	:global(.focus-tablist button[aria-selected=true]) {
		color: var(--paper);
		background: var(--accent);
		border-color: var(--accent);
	}

	:global(.focus-panel) {
		max-width: var(--measure);
	}

	.focus-intro {
		display: grid;
		gap: 8px;
		margin-bottom: 18px;
		color: var(--ink-soft);
		font-size: 16px;
		line-height: 1.6;
	}

	.focus-intro p {
		margin: 0;
	}

	.focus-items {
		display: grid;
		gap: 18px;
	}

	.focus-item {
		padding-top: 18px;
		border-top: 1px solid var(--line);
	}

	.focus-item header {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		align-items: baseline;
		gap: 10px;
		margin-bottom: 8px;
	}

	.focus-item h2 {
		margin: 0;
		color: var(--ink);
		font-size: 20px;
		line-height: 1.25;
	}

	.focus-item p {
		margin: 0 0 10px;
		color: var(--ink-soft);
		font-size: 16px;
		line-height: 1.6;
	}

	.focus-item ul {
		display: grid;
		gap: 6px;
		margin: 0;
		padding-left: 20px;
		color: var(--ink-soft);
		font-size: 15px;
		line-height: 1.55;
	}

	.focus-item li::marker {
		color: var(--accent);
	}

	.focus-time {
		min-height: var(--hit);
		display: inline-flex;
		align-items: center;
		gap: 6px;
		width: max-content;
		border: 1px solid var(--line-strong);
		border-radius: 2px;
		font-variant-numeric: tabular-nums;
		padding: 3px 9px;
		color: var(--ink-soft);
		background: transparent;
		font-size: var(--text-label);
		line-height: 1.35;
		cursor: pointer;
		transition:
			color 0.2s ease,
			background 0.2s ease,
			border-color 0.2s ease;
	}

	.focus-time:hover {
		color: var(--paper);
		background: var(--accent);
		border-color: var(--accent);
	}

	.focus-time :global(svg) {
		color: var(--accent);
		transition: color 0.2s ease;
	}

	.focus-time:hover :global(svg) {
		color: var(--paper);
	}

	.focus-time-static {
		cursor: default;
	}

	.exercise-time,
	.exercise-time-static {
		min-height: var(--hit);
		display: inline-flex;
		align-items: center;
		gap: 5px;
		width: max-content;
		border: 1px solid var(--line-strong);
		border-radius: 999px;
		padding: 2px 8px;
		font-size: var(--text-label);
		line-height: 1.35;
		color: var(--ink-soft);
		background: transparent;
	}

	.exercise-time {
		cursor: pointer;
		transition:
			color 0.2s ease,
			background 0.2s ease,
			border-color 0.2s ease;
	}

	.exercise-time:hover {
		color: var(--paper);
		background: var(--accent);
		border-color: var(--accent);
	}

	.exercise-time :global(svg) {
		color: var(--accent);
		transition: color 0.2s ease;
	}

	.exercise-time:hover :global(svg) {
		color: var(--paper);
	}

	.source {
		margin: 32px 0 0;
		color: var(--ink-faint);
		overflow-wrap: anywhere;
		text-wrap: pretty;
	}

	@media (max-width: 960px) {
		.top-sections { grid-template-columns: minmax(0, 1fr); }
		.report { padding-top: 22px; }
		/* справа плавает кнопка темы — не пускаем под неё текст крошек */
		.layout { margin-top: 16px; }
		.chapters { margin-top: 32px; }
		.layout,
		.layout.no-video {
			grid-template-columns: minmax(0, 1fr);
			gap: 24px;
		}

		.rail {
			display: contents;
			max-height: none;
		}

		.nav-scroll {
			overflow: visible;
			max-height: none;
		}

		.video-pin {
			position: static;
			background: var(--paper);
			padding-bottom: 4px;
		}

		.video-pin.playback-started {
			position: sticky;
			top: calc(var(--masthead-offset, 0px) + var(--search-context-height, 0px) + 8px);
			transition: top .2s ease;
			z-index: 5;
			/* Paint the 8px offset above too, so text never shows between the bar and the video. */
			box-shadow: 0 10px 0 var(--paper), 0 -8px 0 var(--paper);
		}
		@media (orientation: landscape), (max-height: 500px) {
			.video-pin.playback-started :global(.player) { max-height: 32dvh; }
		}

		.chapters :global(.chapter),
		#exercises-title,
		#additional-title {
			scroll-margin-top: calc(var(--search-context-height, 0px) + var(--mobile-sticky-h, 0px) + 60px);
		}

	}

	@media (max-width: 520px) {
		.additional-summary { gap: 12px; }
		.additional-summary-action > span { display: none; }
		.section-heading:not(.section-heading--plain) { grid-template-columns: 30px minmax(0, 1fr); gap: 8px; }
		
		.exercise-overview li { gap: 8px; font-size: 15px; }
		.exercise-group { font-size: var(--text-label); }
		.focus-item header { grid-template-columns: 1fr; }
	}
</style>
