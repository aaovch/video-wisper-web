<script lang="ts">
	import { browser } from '$app/env';
	import { archiveBase } from '#lib/archive-base.ts';
	const base = archiveBase();
	import type { VideoSource } from '#lib/types.ts';
	import { formatTime, getVideoSourceUrl } from '#lib/utils.ts';
	import ArrowSquareOut from 'phosphor-svelte/lib/ArrowSquareOut';
	import { untrack } from 'svelte';

	let {
		video,
		sourceUrl,
		seekTo = 0,
		autoplay = false,
		onTime,
		onPlaying,
		language = 'ru',
		detachSourceLink = false,
		sourceLink = $bindable()
	}: {
		video: VideoSource;
		sourceUrl?: string;
		seekTo?: number;
		autoplay?: boolean;
		onTime?: (time: number) => void;
		onPlaying?: (playing: boolean) => void;
		language?: 'ru' | 'en';
		/** The parent renders the source link itself (outside a pinned player), using `sourceLink`. */
		detachSourceLink?: boolean;
		sourceLink?: { href: string; label: string };
	} = $props();

	const position = $derived(Math.max(0, seekTo));
	const start = $derived(Math.floor(position));
	const source = $derived(getVideoSourceUrl(video, sourceUrl, base));
	const externalUrl = $derived.by(() => {
		if (!source || !start) return source;
		if (video.provider === 'file' || video.provider === 'url') return source.split('#')[0] + '#t=' + start;
		if (!URL.canParse(source)) return source;
		const url = new URL(source);
		switch (video.provider) {
			case 'youtube':
			case 'rutube':
			case 'vk':
				url.searchParams.set('t', String(start));
				break;
			case 'vimeo':
				url.hash = 't=' + start + 's';
				break;
			default: return source;
		}
		return url.href;
	});
	const externalLabel = $derived.by(() => {
		switch (video.provider) {
			case 'youtube': return language === 'en' ? 'Open on YouTube' : 'Открыть на YouTube';
			case 'vk': return language === 'en' ? 'Open on VK Video' : 'Открыть в VK Видео';
			case 'rutube': return language === 'en' ? 'Open on Rutube' : 'Открыть на Rutube';
			case 'vimeo': return language === 'en' ? 'Open on Vimeo' : 'Открыть на Vimeo';
			case 'yadisk': return language === 'en' ? 'Open on Yandex Disk' : 'Открыть на Яндекс Диске';
			case 'file': return language === 'en' ? 'Open video separately' : 'Открыть видео отдельно';
			case 'url': return language === 'en' ? 'Open source video' : 'Открыть исходное видео';
		}
	});

	const sourceLinkText = $derived(externalLabel + (start && externalUrl !== source ? ' · ' + formatTime(start) : ''));
	$effect(() => {
		sourceLink = externalUrl && externalLabel ? { href: externalUrl, label: sourceLinkText } : undefined;
	});

	const isNative = $derived(video.provider === 'file' || video.provider === 'yadisk' || video.provider === 'url');
	const seekSourceKey = $derived.by(() => {
		switch (video.provider) {
			case 'youtube':
			case 'vk':
			case 'rutube':
			case 'vimeo':
				return `${video.provider}:${video.id}`;
			case 'yadisk':
				return `${video.provider}:${video.publicKey}`;
			case 'file':
			case 'url':
				return `${video.provider}:${video.src}`;
		}
	});
	// Клик одновременно вызывает seekAndPlay и обновляет seekTo. Запоминаем уже
	// выполненную команду, чтобы реактивная синхронизация не перематывала повторно.
	let appliedSeekKey = '';
	let playRequested = false;

	function seekKey(t: number) {
		return `${seekSourceKey}:${Math.max(0, t)}`;
	}

	function claimSeek(t: number) {
		const key = seekKey(t);
		if (key === appliedSeekKey) return false;
		appliedSeekKey = key;
		return true;
	}

	function rememberSeek(t: number) {
		appliedSeekKey = seekKey(t);
	}

	const vkOrigin = 'https://vkvideo.ru';

	// --- Встраиваемые провайдеры iframe (rutube/vimeo пересоздаём, VK управляем через JS API) ---
	const iframeSrc = $derived.by(() => {
		const s = start;
		if (video.provider === 'rutube') {
			const privateToken = video.privateToken
				? `&p=${encodeURIComponent(video.privateToken)}`
				: '';
			return `https://rutube.ru/play/embed/${video.id}/?t=${s}${privateToken}`;
		}
		if (video.provider === 'vimeo') {
			return `https://player.vimeo.com/video/${video.id}#t=${s}s`;
		}
		if (video.provider === 'vk') {
			const separator = video.id.indexOf('_');
			if (separator <= 0) return '';
			const ownerId = video.id.slice(0, separator);
			const videoId = video.id.slice(separator + 1);
			return `${vkOrigin}/video_ext.php?oid=${encodeURIComponent(ownerId)}` +
				`&id=${encodeURIComponent(videoId)}&hd=2&js_api=1`;
		}
		return '';
	});

	let vkFrame = $state<HTMLIFrameElement | null>(null);
	let vkReady = $state(false);

	function postVk(method: 'play' | 'pause' | 'seek', params: Record<string, unknown> = {}) {
		if (video.provider !== 'vk' || !vkReady) return;
		vkFrame?.contentWindow?.postMessage({ method, ...params }, vkOrigin);
	}

	function seekVk(t: number, shouldPlay: boolean) {
		postVk('seek', { time: Math.max(0, t) });
		if (shouldPlay) postVk('play');
	}

	$effect(() => {
		if (video.provider !== 'vk' || typeof window === 'undefined') return;
		const handleMessage = (event: MessageEvent) => {
			if (event.origin !== vkOrigin || event.source !== vkFrame?.contentWindow) return;
			const data = event.data;
			if (!data || typeof data !== 'object') return;
			if (data.event === 'inited') {
				vkReady = true;
				rememberSeek(position);
				seekVk(position, playRequested || untrack(() => autoplay));
				playRequested = false;
			} else if (data.event === 'started' || data.event === 'resumed' || data.state === 'playing') {
				onPlaying?.(true);
			} else if (data.event === 'paused' || data.event === 'ended' || data.state === 'paused') {
				onPlaying?.(false);
			}
			if (typeof data.time === 'number') onTime?.(data.time);
		};
		window.addEventListener('message', handleMessage);
		return () => {
			window.removeEventListener('message', handleMessage);
			vkReady = false;
		};
	});

	$effect(() => {
		const t = position;
		if (video.provider === 'vk' && vkReady && claimSeek(t)) {
			seekVk(t, untrack(() => autoplay));
		}
	});

	// --- YouTube: стабильный iframe + IFrame API (читаем время, перематываем через API) ---
	// id детерминирован (одинаков на SSR и клиенте), иначе YT.Player не найдёт iframe.
	const ytId = $derived(video.provider === 'youtube' ? `yt-${video.id}` : 'yt-player');
	// Адрес не зависит от seekTo: перемотка идёт через API, без перезагрузки плеера.
	const ytSrc = $derived(
		video.provider === 'youtube'
			? `https://www.youtube-nocookie.com/embed/${video.id}` +
					`?rel=0&playsinline=1&enablejsapi=1` +
					(browser ? `&origin=${encodeURIComponent(location.origin)}` : '')
			: ''
	);

	let ytPlayer = $state<any>(null);
	let ytReady = $state(false);
	let pauseAfterSeek = false;
	let pollTimer: ReturnType<typeof setInterval> | null = null;
	let ytAutoplayTimer: ReturnType<typeof setTimeout> | null = null;
	let ytApiPromise: Promise<void> | null = null;

	function loadYouTubeApi(): Promise<void> {
		const w = window as any;
		if (w.YT?.Player) return Promise.resolve();
		if (ytApiPromise) return ytApiPromise;
		ytApiPromise = new Promise<void>((resolve) => {
			const prev = w.onYouTubeIframeAPIReady;
			w.onYouTubeIframeAPIReady = () => {
				prev?.();
				resolve();
			};
			const tag = document.createElement('script');
			tag.src = 'https://www.youtube.com/iframe_api';
			document.head.appendChild(tag);
		});
		return ytApiPromise;
	}

	function emitYtTime() {
		try {
			const t = ytPlayer?.getCurrentTime?.();
			if (typeof t === 'number' && !Number.isNaN(t)) onTime?.(t);
		} catch {
			/* плеер ещё не готов */
		}
	}

	function startPoll() {
		if (pollTimer) return;
		pollTimer = setInterval(emitYtTime, 500);
	}

	function stopPoll() {
		if (pollTimer) {
			clearInterval(pollTimer);
			pollTimer = null;
		}
	}

	function playYoutubeWithFallback() {
		ytPlayer?.playVideo?.();
		if (ytAutoplayTimer) clearTimeout(ytAutoplayTimer);
		ytAutoplayTimer = setTimeout(() => {
			const YT = (window as any).YT;
			const state = ytPlayer?.getPlayerState?.();
			if (state === YT?.PlayerState?.PLAYING || state === YT?.PlayerState?.BUFFERING) return;
			ytPlayer?.mute?.();
			ytPlayer?.playVideo?.();
		}, 750);
	}

	$effect(() => {
		if (video.provider !== 'youtube' || typeof window === 'undefined') return;
		let cancelled = false;
		loadYouTubeApi().then(() => {
			if (cancelled) return;
			const YT = (window as any).YT;
			ytPlayer = new YT.Player(ytId, {
				events: {
					onReady: (e: any) => {
						ytPlayer = e.target;
						ytReady = true;
					},
					onStateChange: (e: any) => {
						if (e.data === YT.PlayerState.PLAYING) {
							if (pauseAfterSeek) {
								pauseAfterSeek = false;
								e.target.pauseVideo();
								return;
							}
							onPlaying?.(true);
							startPoll();
						} else {
							onPlaying?.(false);
							stopPoll();
							emitYtTime(); // зафиксировать позицию на паузе/перемотке
						}
					}
				}
			});
		});
		return () => {
			cancelled = true;
			ytReady = false;
			stopPoll();
			if (ytAutoplayTimer) clearTimeout(ytAutoplayTimer);
			try {
				ytPlayer?.destroy?.();
			} catch {
				/* noop */
			}
			ytPlayer = null;
		};
	});

	// Перемотка YouTube по клику на блок (через API, без пересоздания iframe).
	$effect(() => {
		const t = position;
		if (video.provider === 'youtube' && ytReady && ytPlayer?.seekTo && claimSeek(t)) {
			const shouldPlay = playRequested || untrack(() => autoplay);
			if (t > 0 || shouldPlay) {
				pauseAfterSeek = !shouldPlay;
				ytPlayer.seekTo(t, true);
				if (shouldPlay) playYoutubeWithFallback();
			}
			playRequested = false;
		}
	});

	// --- Нативное видео (file / url / yadisk) ---
	let videoEl = $state<HTMLVideoElement | null>(null);
	let directSrc = $state<string | null>(null);
	let poster = $state<string | null>(null);
	let failed = $state(false);

	function playNativeWithFallback(el: HTMLVideoElement) {
		void el.play().catch((error: unknown) => {
			const name = typeof error === 'object' && error && 'name' in error ? String(error.name) : '';
			if (name !== 'NotAllowedError') return;
			el.muted = true;
			void el.play().catch(() => {});
		});
	}

	// Локальный файл — путь известен сразу.
	$effect(() => {
		if (video.provider !== 'file') return;
		directSrc = `${base}/${video.src}`;
		poster = video.poster ? `${base}/${video.poster}` : null;
		failed = false;
	});

	$effect(() => {
		if (video.provider !== 'url') return;
		directSrc = /^https:\/\//i.test(video.src) ? video.src : null;
		poster = video.poster ? `${base}/${video.poster}` : null;
		failed = !directSrc;
	});

	// Яндекс.Диск — берём поток из метаданных: ссылка /download у публичных видео может отвечать 403.
	type YaSize = { url: string; name: string };
	function pickPoster(sizes?: YaSize[], preview?: string): string | null {
		if (sizes?.length) {
			for (const name of ['XXXL', 'XXL', 'XL', 'L', 'M']) {
				const hit = sizes.find((s) => s.name === name);
				if (hit) return hit.url;
			}
		}
		return preview ?? null;
	}

	$effect(() => {
		if (video.provider !== 'yadisk') return;
		const publicKey = video.publicKey;
		let cancelled = false;
		failed = false;
		directSrc = null;
		poster = null;

		const apiBase = 'https://cloud-api.yandex.net/v1/disk/public/resources';
		const key = encodeURIComponent(publicKey);

		fetch(`${apiBase}?public_key=${key}`)
			.then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
			.then((data: { file?: string; sizes?: YaSize[]; preview?: string }) => {
				if (cancelled) return;
				poster = pickPoster(data.sizes, data.preview);
				if (data.file) directSrc = data.file;
				else failed = true;
			})
			.catch(() => {
				if (!cancelled) failed = true;
			});

		return () => {
			cancelled = true;
		};
	});

	const fallbackUrl = $derived(video.provider === 'yadisk' ? video.publicKey : video.provider === 'url' ? video.src : '');

	// Перемотка нативного видео по тайм-коду блока.
	$effect(() => {
		const t = position;
		if (isNative && videoEl && directSrc && t >= 0 && claimSeek(t)) {
			const el = videoEl;
			const seek = () => {
				try {
					el.currentTime = t;
					if (playRequested || untrack(() => autoplay)) playNativeWithFallback(el);
					playRequested = false;
				} catch {
					/* перемотаем, когда появятся метаданные */
				}
			};
			if (el.readyState >= 1) seek();
			else el.addEventListener('loadedmetadata', seek, { once: true });
		}
	});

	export function currentTime(): number | undefined {
		if (isNative && videoEl && videoEl.readyState >= 1) return videoEl.currentTime;
		if (ytReady && ytPlayer?.getPlayerState?.() >= 1) return ytPlayer.getCurrentTime();
		return undefined;
	}

	// Императивная перемотка прямо в обработчике клика. Это важно для мобильных:
	// play() должен вызываться синхронно внутри жеста пользователя, иначе браузер
	// блокирует запуск (через отложенный $effect он бы не сработал).
	export function seekAndPlay(t: number) {
		const s = Math.max(0, t);
		if (isNative) {
			const el = videoEl;
			if (!el) { playRequested = true; return; }
			rememberSeek(s);
			const go = () => {
				try {
					el.currentTime = s;
					playNativeWithFallback(el);
				} catch {
					/* применится по loadedmetadata */
				}
			};
			if (el.readyState >= 1) go();
			else el.addEventListener('loadedmetadata', go, { once: true });
		} else if (video.provider === 'youtube' && ytReady && ytPlayer?.seekTo) {
			pauseAfterSeek = false;
			rememberSeek(s);
			ytPlayer.seekTo(s, true);
			playYoutubeWithFallback();
		} else if (video.provider === 'vk' && vkReady) {
			rememberSeek(s);
			seekVk(s, true);
		} else if (video.provider === 'youtube' || video.provider === 'vk') {
			playRequested = true;
		}
	}

	// An embedded player never matches :focus-visible, so the frame is outlined only when Tab brought focus here,
	// not when a finger tapped the video.
	// Focus moving into a cross-origin frame reaches this page only as a window blur.
	let tabbedAt = 0;
	let keyboardFocus = $state(false);
	let playerEl = $state<HTMLDivElement>();
</script>

<svelte:window
	onkeydown={(event) => { if (event.key === 'Tab') tabbedAt = Date.now(); }}
	onblur={() => { keyboardFocus = Boolean(playerEl?.contains(document.activeElement)) && Date.now() - tabbedAt < 1000; }}
	onfocus={() => { keyboardFocus = false; }}
/>

<div class="video-player">
	<div class="player" class:keyboard-focus={keyboardFocus} bind:this={playerEl}
		onfocusout={() => { keyboardFocus = false; }}>
		{#if isNative}
			{#if directSrc}
				<!-- svelte-ignore a11y_media_has_caption -->
				<video
					bind:this={videoEl}
					src={directSrc}
					poster={poster ?? undefined}
					controls
					preload="metadata"
					ontimeupdate={() => onTime?.(videoEl?.currentTime ?? 0)}
					onplay={() => onPlaying?.(true)}
					onpause={() => onPlaying?.(false)}
					onended={() => onPlaying?.(false)}
					onerror={() => {
					failed = true;
					directSrc = null;
				}}
				></video>
			{:else if failed}
				<div class="state">
					<p>{language === 'en' ? 'The video could not be loaded in the player.' : 'Не удалось загрузить видео в плеере.'}</p>
					{#if fallbackUrl}
						<a href={fallbackUrl} target="_blank" rel="noopener noreferrer"
							>{video.provider === 'yadisk'
								? (language === 'en' ? 'Open on Yandex Disk →' : 'Открыть на Яндекс.Диске →')
								: (language === 'en' ? 'Open source video →' : 'Открыть исходное видео →')}</a
						>
					{/if}
				</div>
			{:else}
				<div class="state"><p>{language === 'en' ? 'Loading video…' : 'Загрузка видео…'}</p></div>
			{/if}
		{:else if video.provider === 'youtube'}
			<iframe
				id={ytId}
				src={ytSrc}
				title={language === 'en' ? 'Video' : 'Видео'}
				allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
				allowfullscreen
			></iframe>
		{:else}
			{#key iframeSrc}
				<iframe
					bind:this={vkFrame}
					src={iframeSrc}
					title={language === 'en' ? 'Video' : 'Видео'}
					loading="lazy"
					onload={() => {
						if (video.provider === 'vk') vkReady = true;
					}}
					allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
					allowfullscreen
				></iframe>
			{/key}
		{/if}
	</div>
	{#if externalUrl && !detachSourceLink}
		<a class="source-link" href={externalUrl} target="_blank" rel="noopener noreferrer">
			<span>{sourceLinkText}</span>
			<ArrowSquareOut size={14} aria-hidden="true" />
		</a>
	{/if}
</div>

<style>
	.video-player {
		width: 100%;
	}

	.player {
		position: relative;
		width: 100%;
		aspect-ratio: 16 / 9;
		border-radius: var(--radius);
		overflow: hidden;
		background: var(--screen);
		border: 1px solid var(--screen-edge);
		box-shadow: var(--shadow);
	}

	.player.keyboard-focus { outline: 3px solid var(--focus); outline-offset: 3px; }

	iframe,
	video {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		border: 0;
	}

	.state {
		position: absolute;
		inset: 0;
		display: flex;
		flex-direction: column;
		gap: 10px;
		align-items: center;
		justify-content: center;
		color: #b8b0a0;
		font-family: var(--font-mono);
		font-size: 12px;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		text-align: center;
		padding: 16px;
	}

	.state a {
		color: var(--accent-2);
	}

	.source-link { display: inline-flex; align-items: center; min-height: 44px; gap: 6px; color: var(--ink-soft); font: 14px/1.4 var(--font-ui); }
	.source-link:hover { color: var(--accent-ink); text-decoration: underline; }
	.source-link:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
</style>
