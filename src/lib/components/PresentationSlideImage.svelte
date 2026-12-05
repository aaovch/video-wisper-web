<script lang="ts">
	import { Button } from '@ui-sdk/svelte/button';
	import ArrowsOut from 'phosphor-svelte/lib/ArrowsOut';
	import type { PresentationSlide } from '#lib/presentation.ts';

	// The caller keys this small component by slide ID + source URL. Only the
	// image request is replaced; the viewer, focus and video player stay mounted.
	let { slide, enlarged = false, onEnlarge }: {
		slide: PresentationSlide;
		enlarged?: boolean;
		onEnlarge?: () => void;
	} = $props();
	let imageState = $state<'loading' | 'loaded' | 'error'>('loading');
	let attempt = $state(0);
	const requestUrl = $derived(slide.image + (attempt ? `${slide.image.includes('?') ? '&' : '?'}retry=${attempt}` : ''));
	function retry() {
		attempt += 1;
		imageState = 'loading';
	}
</script>

{#snippet frame()}
	<div class="slide-image-frame" aria-busy={imageState === 'loading'}>
		{#if imageState !== 'error'}
			{#key requestUrl}
				{@const requestAttempt = attempt}
				<img src={requestUrl} class:loaded={imageState === 'loaded'} alt={`Слайд ${slide.number}. ${slide.title}. Полный текст доступен ниже.`} width="1600" height="900"
					onload={() => { if (requestAttempt === attempt) imageState = 'loaded'; }}
					onerror={() => { if (requestAttempt === attempt) imageState = 'error'; }} />
			{/key}
		{/if}
		{#if imageState === 'loading'}
			<div class="image-status slide-image-loading" role="status">Загружаем слайд {slide.number}…</div>
		{:else if imageState === 'error'}
			<div class="image-status image-error" role="status"><p>Не удалось загрузить слайд {slide.number}.</p><Button onclick={retry}>Загрузить снова</Button></div>
		{/if}
	</div>
{/snippet}

<div class="presentation-slide-image" class:enlarged data-slide-id={slide.id} data-state={imageState}>
	{#if onEnlarge && imageState !== 'error'}
		<Button class="slide-image-button" disabled={imageState !== 'loaded'} onclick={onEnlarge} aria-label={`Увеличить слайд ${slide.number}`}>
			{@render frame()}
			<span class="enlarge"><ArrowsOut size={16} aria-hidden="true" /> Увеличить</span>
		</Button>
	{:else}
		{@render frame()}
		{#if onEnlarge}<span class="enlarge reserved-caption" aria-hidden="true"><ArrowsOut size={16} /> Увеличить</span>{/if}
	{/if}
</div>

<style>
	.presentation-slide-image { width: 100%; min-width: 0; }
	.presentation-slide-image.enlarged { width: 200%; max-width: none; }
	.slide-image-frame { position: relative; width: 100%; aspect-ratio: 16 / 9; max-height: var(--slide-image-max-height, none); background: var(--paper-2); }
	.enlarged .slide-image-frame { max-height: none; }
	img { position: absolute; inset: 0; width: 100%; height: 100%; display: block; object-fit: contain; visibility: hidden; }
	img.loaded { visibility: visible; }
	.image-status { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12px; padding: 16px; box-sizing: border-box; color: var(--ink-soft); text-align: center; font: 16px/1.5 var(--font-ui); }
	.image-status p { margin: 0; }
	.enlarged .image-status { right: auto; bottom: auto; width: 50%; height: min(100%, var(--slide-image-max-height, 100%)); }
	:global(.presentation-slide-image .slide-image-button) { display: block; width: 100%; border: 0; padding: 0; text-align: right; }
	:global(.presentation-slide-image[data-state='loading'] .slide-image-button:disabled) { opacity: 1; }
	.enlarge { display: inline-flex; align-items: center; gap: 6px; min-height: 38px; color: var(--accent-ink); }
	.reserved-caption { visibility: hidden; }
	:global(.presentation-slide-image .slide-image-button:disabled) .enlarge { visibility: hidden; }
</style>
