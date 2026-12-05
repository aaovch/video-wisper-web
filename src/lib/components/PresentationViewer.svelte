<script lang="ts">
	import { Button } from '@ui-sdk/svelte/button';
	import { Dialog, DialogContent, DialogTitle, DialogClose } from '@ui-sdk/svelte/dialog';
	import ArrowLeft from 'phosphor-svelte/lib/ArrowLeft';
	import ArrowRight from 'phosphor-svelte/lib/ArrowRight';
	import X from 'phosphor-svelte/lib/X';
	import Play from 'phosphor-svelte/lib/Play';
	import PresentationSlideImage from './PresentationSlideImage.svelte';
	import { formatTime } from '#lib/utils.ts';
	import { filterPresentationSlides, presentationExplanations, presentationSlideAt, type PresentationManifest, type PresentationSlide } from '#lib/presentation.ts';

	let { deck, mode, time, selectedId, following, surface = 'panel', onSelect, onFollow, onBrowse, onSeek, onGallery, onZoom, onClose }: {
		deck: PresentationManifest;
		mode: 'read' | 'watch';
		time: number;
		selectedId: string;
		following: boolean;
		surface?: 'panel' | 'dialogs';
		onSelect: (id: string) => void;
		onFollow: () => void;
		onBrowse: () => void;
		onSeek: (time: number) => void;
		onGallery?: () => void;
		onZoom?: () => void;
		onClose?: () => void;
	} = $props();
	let galleryOpen = $state(false);
	let zoomOpen = $state(false);
	let zoomed = $state(false);
	let query = $state('');
	let zoomImageElement = $state<HTMLDivElement | null>(null);
	const current = $derived(presentationSlideAt(deck.slides, time));
	const selected = $derived((following ? current : deck.slides.find(slide => slide.id === selectedId)) ?? (following ? undefined : deck.slides[0]));
	const index = $derived(selected ? deck.slides.findIndex(slide => slide.id === selected.id) : -1);
	const results = $derived(filterPresentationSlides(deck.slides, query));
	$effect(() => {
		const source = selected ? `${selected.id}:${selected.image}` : '';
		// Synchronize the DOM viewport only when its source changes. The element
		// keeps keyboard focus, and the user's chosen magnification is preserved.
		if (source && zoomImageElement) zoomImageElement.scrollTo({ left: 0, top: 0, behavior: 'instant' });
	});

	export function openGallery() {
		if (surface === 'panel') onGallery?.();
		else galleryOpen = true;
	}
	export function openZoom() {
		if (surface === 'panel') onZoom?.();
		else { zoomed = false; zoomOpen = true; }
	}
	function step(direction: -1 | 1) {
		const slide = deck.slides[index < 0 ? 0 : index + direction];
		if (slide) onSelect(slide.id);
	}
	function keydown(event: KeyboardEvent) {
		if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement || event.altKey || event.ctrlKey || event.metaKey) return;
		if (event.target instanceof HTMLElement && event.target.closest('.zoom-image.zoomed')) return;
		if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
			event.preventDefault();
			event.stopPropagation();
			step(event.key === 'ArrowLeft' ? -1 : 1);
		}
	}
	function explain(start: number) {
		galleryOpen = false;
		zoomOpen = false;
		onSeek(start);
	}
	function zoomReturnFocus() {
		return galleryOpen
			? document.querySelector<HTMLElement>('.presentation-gallery .gallery-slide[aria-pressed=true]') ?? document.querySelector<HTMLElement>('.presentation-gallery .presentation-search')
			: document.querySelector<HTMLElement>('.reading-slide-panel .slide-image-button:not(:disabled), .presentation-slot .slide-image-button:not(:disabled)') ?? document.querySelector<HTMLElement>('.presentation-viewer .slide-title') ?? document.querySelector<HTMLElement>('.presentation-viewer');
	}
</script>

{#snippet explanationLinks(slide: PresentationSlide)}
	{@const links = presentationExplanations(slide)}
	{#if links.length}
		<div class="explain-links" role="group" aria-label="Объяснение слайда в видео">
			{#each links as link (link.time)}
				<Button onclick={() => explain(link.time)}><Play size={14} weight="fill" aria-hidden="true" /> К объяснению · {formatTime(link.time)}</Button>
			{/each}
		</div>
	{/if}
{/snippet}

{#snippet slideBody()}
	<div class="slide-toolbar">
		<div class="slide-stepper" role="group" aria-label="Перелистывание слайдов">
			<Button aria-label="Предыдущий слайд" disabled={index <= 0} onclick={() => step(-1)} onkeydown={keydown}><ArrowLeft size={18} aria-hidden="true" /></Button>
			<span class="slide-count" aria-label={`Слайд ${selected?.number ?? 'не показан'} из ${deck.slides.length}`}>{selected?.number ?? '—'} / {deck.slides.length}</span>
			<Button aria-label="Следующий слайд" disabled={index >= deck.slides.length - 1} onclick={() => step(1)} onkeydown={keydown}><ArrowRight size={18} aria-hidden="true" /></Button>
		</div>
		<Button onclick={openGallery}>Все слайды</Button>
		{#if mode === 'read' && onClose}<Button aria-label="Свернуть слайд" onclick={onClose}><span>Свернуть</span><X size={18} aria-hidden="true" /></Button>{/if}
	</div>
		<div class="slide-follow">
			{#if following}<span>{current ? 'Текущий слайд видео' : 'Слайды следуют за видео'}</span><Button onclick={onBrowse}>Листать самостоятельно</Button>
			{:else}<span>Самостоятельный просмотр</span><Button onclick={onFollow}>Вернуться к текущему слайду</Button>{/if}
		</div>
	{#if selected}
		<h3 class="slide-title" tabindex="-1">{selected.title}</h3>
		{#key `${selected.id}:${selected.image}`}<PresentationSlideImage slide={selected} onEnlarge={openZoom} />{/key}
		{#if selected.note}<p class="slide-note">{selected.note.text} <Button onclick={() => explain(selected!.note!.time)}>Слушать уточнение · {formatTime(selected.note.time)}</Button></p>{/if}
		{@render explanationLinks(selected)}
	{:else}
		<div class="slide-gap"><h3>Слайды к лекции</h3><p>В этом месте записи нет связанного слайда. Можно открыть презентацию целиком.</p><Button onclick={openGallery}>Открыть презентацию</Button></div>
	{/if}
{/snippet}

{#if surface === 'panel'}
	<section class="presentation-viewer" class:watch={mode === 'watch'} aria-label="Презентация к лекции" tabindex="-1" data-slide-id={selected?.id ?? ''} data-following={following}>
		{@render slideBody()}
	</section>
{:else}
<Dialog bind:open={galleryOpen}>
	<DialogContent class="presentation-dialog presentation-gallery" initialFocus=".presentation-search">
		<header class="gallery-heading"><DialogTitle>Презентация к лекции</DialogTitle><DialogClose class="gallery-close" aria-label="Закрыть презентацию"><span>Закрыть</span><X size={22} aria-hidden="true" /></DialogClose></header>
		<div class="gallery-tools"><label>Поиск по слайдам<input class="presentation-search" type="search" bind:value={query} placeholder="Тема, термин или номер слайда" /></label><a class="download" href={deck.original.url} download={deck.original.name}>Скачать PPTX</a></div>
		<p class="gallery-count" role="status">{query.trim() ? `Найдено: ${results.length} из ${deck.slides.length}` : `${deck.slides.length} слайдов · ${deck.title}`}</p>
		<p class="gallery-count">Слайды показаны целиком; последовательность появления элементов видна в видео.</p>
		<div class="slide-grid">
			{#each results as slide (slide.id)}
				<Button class="gallery-slide" aria-pressed={selected?.id === slide.id} onclick={() => { onSelect(slide.id); zoomed = false; zoomOpen = true; }} aria-label={`Открыть слайд ${slide.number}. ${slide.title}`}>
					<img src={slide.thumbnail} alt="" loading="lazy" width="320" height="180" /><span><span class="gallery-number">{slide.number}</span> {slide.title}</span>
				</Button>
			{:else}<p class="no-slides">Таких слов в презентации нет. Попробуйте другой запрос.</p>{/each}
		</div>
	</DialogContent>
</Dialog>

<Dialog bind:open={zoomOpen}>
	<DialogContent class="presentation-dialog presentation-zoom" aria-label="Увеличенный слайд" finalFocus={zoomReturnFocus} onkeydown={keydown}>
		<header class="zoom-heading"><div class="slide-stepper"><Button aria-label="Предыдущий слайд" disabled={index <= 0} onclick={() => step(-1)}><ArrowLeft size={18} aria-hidden="true" /></Button><span>{selected?.number ?? '—'} / {deck.slides.length}</span><Button aria-label="Следующий слайд" disabled={index >= deck.slides.length - 1} onclick={() => step(1)}><ArrowRight size={18} aria-hidden="true" /></Button></div><Button class="zoom-toggle" aria-pressed={zoomed} onclick={() => { zoomed = !zoomed; }}>{zoomed ? 'Вписать в экран' : 'Увеличить 2×'}</Button><DialogClose class="zoom-close" aria-label="Закрыть увеличенный слайд"><span>Закрыть</span><X size={22} aria-hidden="true" /></DialogClose></header>
			<h2 class="zoom-title">{selected?.title ?? 'Слайды к лекции'}</h2>
			<!-- A magnified slide must keep its focusable scroll viewport across image changes. -->
			<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
			<div bind:this={zoomImageElement} class="zoom-image" class:zoomed tabindex={zoomed ? 0 : -1} role="region" aria-label="Слайд, область прокрутки">{#if selected}{#key `${selected.id}:${selected.image}`}<PresentationSlideImage slide={selected} enlarged={zoomed} />{/key}{:else}<div class="slide-gap"><p>В этом месте записи нет связанного слайда.</p></div>{/if}</div>
		{#if selected}
			{#if selected.note}<p class="slide-note">{selected.note.text} <Button onclick={() => explain(selected!.note!.time)}>Слушать уточнение · {formatTime(selected.note.time)}</Button></p>{/if}
			{@render explanationLinks(selected)}
		{/if}
	</DialogContent>
</Dialog>
{/if}

<style>
	.presentation-viewer { color: var(--ink); background: var(--paper); min-width: 0; }
	.slide-toolbar, .slide-stepper, .gallery-heading, .zoom-heading { display: flex; align-items: center; gap: 8px; }
	.slide-toolbar { flex-wrap: wrap; justify-content: space-between; padding: 8px 0; border-bottom: 1px solid var(--line); }
	.slide-stepper { flex-shrink: 0; }
	.slide-count, .gallery-number, .slide-stepper > span { font: var(--text-label)/1.4 var(--font-mono); font-variant-numeric: tabular-nums; }
	.slide-title { margin: 14px 0; font-size: clamp(19px, 2vw, 26px); font-weight: 500; line-height: 1.2; overflow-wrap: anywhere; }
	.presentation-viewer :global(button), :global(.presentation-dialog button) { min-height: 44px; color: var(--accent-ink); background: transparent; border: 1px solid transparent; border-radius: var(--radius); padding: 6px 10px; display: inline-flex; align-items: center; justify-content: center; gap: 6px; font: var(--text-label)/1.35 var(--font-ui); cursor: pointer; }
	.presentation-viewer :global(button:hover:not(:disabled)), :global(.presentation-dialog button:hover:not(:disabled)) { background: var(--paper-2); border-color: var(--line-strong); }
	.presentation-viewer :global(button:disabled), :global(.presentation-dialog button:disabled) { opacity: .45; cursor: default; }
	.presentation-viewer :global(button:focus-visible), :global(.presentation-dialog :is(button, a, input):focus-visible), .zoom-image:focus-visible { outline: 3px solid var(--focus); outline-offset: 2px; }
	.presentation-viewer :global(.slide-image-button), :global(.presentation-dialog .slide-image-button) { display: block; width: 100%; border: 0; padding: 0; text-align: right; }
	img { display: block; width: 100%; height: auto; object-fit: contain; background: var(--paper-2); }
	.slide-note { font: 16px/1.55 var(--font-ui); background: var(--paper-2); padding: 14px; margin: 12px 0; }
	.explain-links { display: flex; flex-wrap: wrap; gap: 4px 8px; margin: 4px 0 8px; min-width: 0; }
	.explain-links :global(button) { max-width: 100%; white-space: normal; }
	.slide-follow { padding: 8px 0; display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 4px 12px; font: var(--text-label)/1.5 var(--font-ui); }
	.slide-follow > span { color: var(--ink-soft); }
	.slide-gap { padding: 32px 16px; text-align: center; background: var(--paper-2); }
	.slide-gap h3 { margin: 0 0 12px; font-size: 26px; font-weight: 500; }
	.slide-gap p { margin: 0 auto 12px; font: 16px/1.55 var(--font-ui); max-width: 40ch; }
	:global(.presentation-dialog) { position: fixed; inset: 3vh 3vw; width: 94vw; height: 94dvh; max-width: none; max-height: none; margin: 0; box-sizing: border-box; border: 1px solid var(--edge); border-radius: var(--radius); background: var(--paper); color: var(--ink); padding: 24px; overflow: auto; scrollbar-color: var(--edge) var(--paper); scrollbar-width: thin; }
	:global(.presentation-dialog::backdrop) { background: rgb(0 0 0 / .6); }
	.gallery-heading, .zoom-heading { justify-content: space-between; gap: 16px; }
	.gallery-heading, .zoom-heading { position: sticky; top: 0; z-index: 2; margin: -24px -24px 0; padding: 20px 24px 12px; background: var(--paper); border-bottom: 1px solid var(--line); }
	.zoom-heading { display: grid; grid-template-columns: minmax(0, 1fr) auto auto; }
	.zoom-heading :global(.zoom-close) { border-color: var(--edge); }
	.gallery-heading :global(.gallery-close) { flex: 0 0 auto; border-color: var(--edge); }
	.gallery-heading :global(h2) { font-size: clamp(24px, 3vw, 36px); margin: 0; font-weight: 500; }
	.gallery-tools { display: flex; gap: 24px; align-items: end; flex-wrap: wrap; margin-top: 24px; }
	.gallery-tools label { display: grid; gap: 8px; flex: 1 1 300px; max-width: 600px; font: 15px/1.4 var(--font-ui); }
	.gallery-tools input { width: 100%; min-height: 46px; padding: 8px 12px; border: 1px solid var(--edge); border-radius: var(--radius); color: var(--ink); background: var(--surface); font: 16px/1.4 var(--font-ui); }
	.gallery-tools input::placeholder { color: var(--ink-faint); }
	.download { color: var(--accent-ink); display: inline-flex; align-items: center; min-height: 44px; font: 16px/1.4 var(--font-ui); text-underline-offset: .2em; }
	.gallery-count { color: var(--ink-soft); font: 14px/1.5 var(--font-ui); margin: 18px 0; }
	.slide-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 240px), 1fr)); gap: 24px; }
	:global(.presentation-dialog .gallery-slide) { display: flex; flex-direction: column; align-items: stretch; padding: 0 0 8px; border: 0; text-align: left; overflow: hidden; justify-content: start; }
	:global(.gallery-slide > span) { display: block; padding: 10px 4px 0; color: var(--ink); }
	:global(.gallery-slide[aria-pressed=true]) { outline: 2px solid var(--accent-ink); outline-offset: 3px; }
	.gallery-number { display: inline-block; color: var(--accent-ink); min-width: 28px; }
	.no-slides { grid-column: 1 / -1; font-size: 18px; }
	.zoom-title { margin: 16px 0; font-size: 24px; font-weight: 500; }
	.zoom-image { overflow: auto; max-height: 70dvh; background: var(--screen); --slide-image-max-height: 70dvh; }
	@media (max-width: 960px) {
		:global(.presentation-dialog) { inset: 0; width: 100vw; height: 100dvh; border: 0; border-radius: 0; padding: 16px; }
		.gallery-tools { gap: 12px; margin-top: 18px; }
		.gallery-heading, .zoom-heading { margin: -16px -16px 0; padding: 12px 16px; gap: 12px; }
		.slide-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 18px 12px; }
		.zoom-image { max-height: 60dvh; --slide-image-max-height: 60dvh; }
	}
	@media (max-width: 600px) {
		.zoom-heading { grid-template-columns: minmax(0, 1fr) auto; gap: 8px; }
		.zoom-heading > .slide-stepper { grid-column: 1; grid-row: 1; }
		.zoom-heading :global(.zoom-close) { grid-column: 2; grid-row: 1; }
		.zoom-heading :global(.zoom-toggle) { grid-column: 1 / -1; grid-row: 2; justify-self: start; }
	}
	@media (max-width: 390px) { .slide-grid { grid-template-columns: 1fr; } }
</style>
