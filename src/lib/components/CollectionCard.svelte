<script lang="ts">
	import WeaponIcon from './WeaponIcon.svelte';
	import CollectionCover from './CollectionCover.svelte';
	import { cardDescription, cardFacets, cardMetadata } from '#lib/catalog-card.js';
	import '#lib/styles/collection.css';
	import { Button } from '@ui-sdk/svelte/button';
	import AccessKeyField from './AccessKeyField.svelte';
	import { communityArchive } from '#lib/site.ts';
	import { accessibleRecordingCount } from '#lib/data/collections.ts';
	import { archiveBase } from '#lib/archive-base.ts';
	const base = archiveBase();
	import { goto } from '$app/navigation';
	import LockKey from 'phosphor-svelte/lib/LockKey';
	import LockKeyOpen from 'phosphor-svelte/lib/LockKeyOpen';
	import {
		canEnterCollection,
		collections,
		isPrivateReport,
		collectionGate,
		reportGate,
		collectionMasterTarget,
		collectionStats,
		hasFullCollectionAccess,
		type Collection
	} from '#lib/data/collections.ts';
	import { accessServiceMessage, lock } from '#lib/lock.svelte.ts';

	let { collection, onUnlock, sortNote, lockedOnly = false, accessQuery = '' }: {
		collection: Collection;
		sortNote?: string;
		lockedOnly?: boolean;
		accessQuery?: string;
		onUnlock?: () => void;
	} = $props();

	const stats = $derived(collectionStats(collection));
	const materialForm = $derived(new Intl.PluralRules('ru').select(stats.videos));
	const openCount = $derived(communityArchive ? accessibleRecordingCount(collection.items, lock.unlocked) : stats.videos);
	const gate = $derived(collectionGate(collection));
	const master = $derived(collectionMasterTarget(collection));
	const fullAccess = $derived(hasFullCollectionAccess(collection, lock.unlocked));
	const locked = $derived(!canEnterCollection(collection, lock.unlocked));
	const unlockedItems = $derived(communityArchive && lock.unlocked.length > 0 &&
		collection.items.some(slug => reportGate(slug).some(target => lock.isUnlocked(target))));
	const partiallyUnlocked = $derived(Boolean(master) && !locked && !fullAccess);
	const accessCaption = $derived.by(() => {
		if (!communityArchive || !gate.length) return '';
		if (onUnlock || locked) return 'Коллекция по ключу';
		if (openCount >= stats.videos) return '';
		if (openCount > 0) return (lockedOnly ? `По ключу ${stats.videos - openCount}` : `Доступно ${openCount}`) + ` из ${stats.videos}`;
		return collection.items.every(slug => !isPrivateReport(slug, collections))
			? 'Видео по ключу'
			: 'Полные материалы по ключу';
	});
	const href = $derived(`${base}/collections/${collection.slug}/${accessQuery}`);
	const facets = $derived(communityArchive
		? cardMetadata(collection, Boolean(onUnlock))
		: { details: cardFacets(collection, Boolean(onUnlock)), weapons: [] });
	const subtitle = $derived(cardDescription(collection));

	let value = $state('');
	let failed = $state('');
	let busy = $state(false);

	async function submit(e: Event) {
		e.preventDefault();
		if (busy) return;
		busy = true;
		try {
			if (await lock.tryUnlock(gate, value.trim(), href)) {
				value = '';
				failed = '';
				if (!import.meta.env.VITE_HEMA_SERVER) void goto(href);
			} else {
				failed = 'Ключ не подошёл. Проверьте его и попробуйте ещё раз.';
			}
		} catch {
			failed = accessServiceMessage();
		} finally { busy = false; }
	}
</script>

{#snippet content()}
	<div class="copy">
		<div class="title-line">
			<h3>{#if onUnlock}<Button onclick={onUnlock}>
				{#snippet render({ props })}
					<button {...props} class="title-button" aria-haspopup="dialog" aria-label={collection.title + ' — ввести ключ'}>{collection.title}</button>
				{/snippet}
			</Button>{:else}{collection.title}{/if}</h3>
			{#if !accessCaption && (gate.length || unlockedItems) && !communityArchive}
				<span class="lock-state" role="img" aria-hidden={accessCaption ? true : undefined} aria-label={locked ? 'Закрытая коллекция' : openCount < stats.videos || partiallyUnlocked ? 'Полные материалы по ключу' : 'Доступ открыт'}>
					{#if locked || openCount === 0}<LockKey size={16} weight="regular" />{:else}<LockKeyOpen size={16} weight="regular" />{/if}
				</span>
			{/if}
		</div>
		{#if accessCaption && openCount > 0}<p class="access-caption">{accessCaption}</p>{/if}
		{#if !onUnlock && subtitle}<p class="subtitle">{subtitle}</p>{/if}
	</div>
	<div class="meta" >
		<span>{stats.videos} {materialForm === 'one' ? 'материал' : materialForm === 'few' ? 'материала' : 'материалов'}</span>
		{#if facets.details.length}<span>{facets.details.join(' · ')}</span>{/if}
		{#if facets.weapons.length}
			<span class="card-weapons">
				{#each facets.weapons as weapon, i (i)}
					<span class="weapon-label"><WeaponIcon name={weapon} size="label" />{weapon}</span>
				{/each}
			</span>
		{/if}
		{#if sortNote}<span>{sortNote}</span>{/if}
		{#if accessCaption && !openCount}<span class="access-caption">{accessCaption}</span>{/if}
		{#if partiallyUnlocked && !communityArchive}<span class="partial label">частичный доступ</span>{/if}
	</div>
{/snippet}

{#if onUnlock}
	<article class="collection key-card">
		{@render content()}
	</article>
{:else if locked}
	<div class="collection collection--locked">
		{@render content()}
		<form class="lock-form" onsubmit={submit}>
			<AccessKeyField bind:value placeholder="Ключ доступа" label={'Ключ для «' + collection.title + '»'} invalid={!!failed} onedit={() => (failed = '')} />
			<Button type="submit" disabled={busy}>
				{#snippet render({ props })}
					<button {...props}>{busy ? 'Проверяем…' : 'Открыть'}</button>
				{/snippet}
			</Button>
		</form>
		{#if failed}
			<p class="message error" role="alert">{failed}</p>
		{/if}
		{#each gate.filter((target) => target.passwordHint) as target (target.id)}
			<p class="message">
				{#if gate.length > 1}<span class="hint-label">{target.kind === 'master' ? 'Вся коллекция' : target.title}:</span>{/if}
				{target.passwordHint}
				{#if target.passwordContact}
					<a href={target.passwordContact.url} target="_blank" rel="noopener noreferrer">{target.passwordContact.label}</a>
				{/if}
			</p>
		{/each}
	</div>
{:else}
	<a class="collection" href={href}>
		{#if !collection.private}<CollectionCover {collection} />{/if}
		{@render content()}
	</a>
{/if}

<style>
	.collection {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 7px;
		align-items: start;
		min-height: 0;
		padding: 22px 14px 22px 0;
		color: var(--ink);
		transition:
			color 0.2s ease,
			background 0.2s ease,
			padding 0.2s ease;
	}

	a.collection:hover {
		padding-left: 14px;
		background: color-mix(in srgb, var(--paper-2) 70%, transparent);
		color: var(--accent-ink);
	}

	.copy {
		min-width: 0;
	}

	.title-line {
		display: flex;
		align-items: center;
		gap: 9px;
	}

	h3 {
		font-size: clamp(23px, 2.3vw, 32px);
		line-height: 1.08;
	}

	.lock-state {
		display: inline-flex;
		color: var(--accent);
	}

	.subtitle {
		max-width: 50ch;
		margin: 8px 0 0;
		font-size: 16px;
		line-height: 1.45;
		color: var(--ink-soft);
	}

	.meta {
		display: flex;
		align-items: center;
		gap: 10px;
		padding-top: 6px;
		font: 14px/1.45 var(--font-ui);
		color: var(--ink-faint);
		flex-wrap: wrap;
	}
	.meta > span + span::before { content: "·"; margin-inline-end: 8px; }
	.access-caption { color: var(--ink-soft); font: 14px/1.4 var(--font-ui); }

	.partial {
		color: var(--accent);
		font-size: 13px;
		letter-spacing: 0.08em;
	}

	.collection--locked {
		grid-template-columns: minmax(0, 1fr);
	}

	.lock-form {
		grid-column: 1 / -1;
		display: flex;
		gap: 8px;
		max-width: 360px;
	}



	.lock-form button {
		border: 1px solid var(--accent);
		border-radius: var(--radius-sm);
		background: var(--accent);
		padding: 0 15px;
		font: inherit;
		font-size: 14px;
		color: var(--paper);
		cursor: pointer;
	}

	.message {
		grid-column: 1 / -1;
		margin: -6px 0 0;
		font-size: 13px;
		line-height: 1.4;
		color: var(--ink-faint);
	}

	.message.error {
		color: var(--accent);
	}

	.hint-label {
		display: block;
		color: var(--ink-soft);
	}

	@media (max-width: 1100px) {
		.collection,
		.collection--locked {
			grid-template-columns: minmax(0, 1fr);
			gap: 10px;
			padding-right: 0;
		}

		a.collection:hover {
			padding-left: 10px;
		}

		.meta {
			flex-wrap: wrap;
			justify-content: flex-start;
			padding-top: 0;
		}
	}
	@media (max-width: 760px) {
		.collection { border-top: 1px solid var(--line-strong); }
	}
	.key-card { position: relative; }
	.title-button::after { content: ""; position: absolute; inset: 0; }
	.key-card:focus-within { outline: 2px solid var(--accent-ink); outline-offset: 2px; }
	.title-button { padding: 0; background: none; border: 0; font: inherit; color: inherit; text-align: left; cursor: pointer; }
	.title-button:hover { color: var(--accent-ink); }
	a.collection:has(.copy):has(:global(.collection-cover)) { grid-template-columns: minmax(0, 1fr) clamp(88px, 10vw, 144px); }
	.collection :global(.collection-cover) { grid-column: 2; grid-row: 1; align-self: start; }
	.copy { grid-column: 1; grid-row: 1; }
	.meta { grid-column: 1 / -1; }
</style>
