<script lang="ts">
	import KeyDisclosure from './KeyDisclosure.svelte';
	import AccessKeyField from './AccessKeyField.svelte';
	import { Button } from '@ui-sdk/svelte/button';
	import { archiveBase } from '#lib/archive-base.ts';
	const base = archiveBase();
	import ArrowLeft from 'phosphor-svelte/lib/ArrowLeft';
	import ArrowRight from 'phosphor-svelte/lib/ArrowRight';
	import LockKey from 'phosphor-svelte/lib/LockKey';
	import { accessServiceMessage, lock } from '#lib/lock.svelte.ts';
	import type { AccessTarget } from '#lib/data/collections.ts';

	let {
		targets, archiveReturn,
		embedded = false, compact = false, describedBy, destination, language = 'ru',
		title = 'Закрытая коллекция',
		subtitle = 'Введите ключ, чтобы открыть доступ.'
	}: { targets: AccessTarget[]; archiveReturn?: string; title?: string; subtitle?: string; language?: 'ru' | 'en'; embedded?: boolean; compact?: boolean; describedBy?: string; destination?: string } = $props();

	const hintTargets = $derived(targets.filter((target, i) => (target.passwordHint || target.passwordContact) && targets.findIndex(other =>
		other.passwordHint === target.passwordHint && other.passwordContact?.url === target.passwordContact?.url) === i));

	const keyLabel = $derived(language === 'en' ? 'Access key' : 'Ключ доступа');
	const inputId = $props.id();
	let value = $state('');
	let failed = $state('');
	let busy = $state(false);

	async function submit(e: Event) {
		e.preventDefault();
		if (busy) return;
		busy = true;
		try {
			if (await lock.tryUnlock(targets, value.trim(), destination)) {
				failed = '';
				value = '';
				if (destination && !import.meta.env.VITE_HEMA_SERVER) location.assign(destination);
			} else {
				failed = language === 'en' ? 'This key did not work. Check it and try again.' : 'Ключ не подошёл. Проверьте его и попробуйте ещё раз.';
			}
		} catch {
			failed = accessServiceMessage(language);
		} finally { busy = false; }
	}
</script>

<section class="gate-wrap" class:container={!embedded} class:embedded class:compact>
	{#if !embedded}
		<nav aria-label="Навигация">
			<a class="back label" href="{base}/"><ArrowLeft size={16} /> На главную</a>
			{#if archiveReturn}<a class="back label" href={archiveReturn}>К результатам поиска</a>{/if}
		</nav>
	{/if}
	<div class="gate">
		{#if !embedded}<span class="lock-mark" aria-hidden="true"><LockKey size={34} /></span>{/if}
		{#if !embedded}<h1>{title}</h1><p class="subtitle">{subtitle}</p>{/if}
		{#snippet fields()}
		{#if compact}<label class="card-label" for={inputId}><LockKey size={16} aria-hidden="true" />{keyLabel}</label>{:else if embedded}<h2><LockKey size={22} aria-hidden="true" />{title}</h2><label for={inputId}>{subtitle}</label>{/if}
		<form onsubmit={submit}>
			<AccessKeyField id={inputId} bind:value {describedBy} placeholder={compact ? (language === 'en' ? 'Enter key' : 'Введите ключ') : keyLabel} label={compact ? undefined : keyLabel} invalid={!!failed} {language} onedit={() => (failed = '')} />
			<Button type="submit" disabled={busy}>
				{#snippet render({ props })}
					<button {...props}>{busy ? (language === 'en' ? 'Checking…' : 'Проверяем…') : (language === 'en' ? 'Unlock' : compact ? 'Открыть' : 'Открыть доступ')} <ArrowRight size={16} /></button>
				{/snippet}
			</Button>
		</form>
		{#if failed}
			<p class="err label" role="alert">{failed}</p>
		{/if}
		{#snippet hints()}
		{#each hintTargets as target (target.id)}
			<p class="hint">
				{#if hintTargets.length > 1}<span class="hint-label">{target.kind === 'master' ? 'Вся коллекция' : target.title}:</span>{/if}
				{target.passwordHint ?? ''}
				{#if target.passwordContact}
					<a href={target.passwordContact.url} target="_blank" rel="noopener noreferrer">{target.passwordContact.label}</a>
				{/if}
			</p>
		{/each}
		{#if !hintTargets.some(target => target.passwordContact)}<p class="hint">{language === 'en' ? 'Ask the person who shared the link with you for the key.' : 'За ключом обратитесь к тому, кто поделился ссылкой.'}</p>{/if}
		{/snippet}
		{#if compact}<details class="key-help"><summary>{language === 'en' ? 'How to get a key' : 'Где взять ключ?'}</summary>{@render hints()}</details>{:else}{@render hints()}{/if}
		{/snippet}
		{#if embedded && !compact}
			{@render fields()}
		{:else}
			<KeyDisclosure {language} {describedBy}>{@render fields()}</KeyDisclosure>
		{/if}
	</div>
</section>

<style>
	.key-help summary { cursor: pointer; width: fit-content; min-height: 44px; align-content: center; color: var(--accent-ink); font: 14px/1.4 var(--font-ui); }
	.embedded.compact .gate { margin: 0; padding: 10px 12px; }
	.compact .card-label { display: flex; align-items: center; gap: 6px; margin: 0 0 6px; color: var(--ink); }
	.compact .gate { container-type: inline-size; }
	.compact form { display: grid; grid-template-columns: minmax(0, 1fr) auto; }
	@container (max-width: 270px) { .compact form { grid-template-columns: 1fr; } }
	.compact button { padding-inline: 10px; }
	label { display: block; margin: 6px 0 14px; color: var(--ink-soft); font: 16px/1.4 var(--font-ui); }
	.gate-wrap.embedded { padding-top: 0; }
	.embedded .gate { max-width: none; margin: 20px 0 0; text-align: left; padding: clamp(16px, 3vw, 24px); background: var(--surface); border: 1px solid var(--line-strong); border-radius: var(--radius-sm); }
	.embedded h2 { display: flex; align-items: center; gap: 10px; margin: 0; font-size: 24px; }
	.embedded button { min-height: 44px; font: 600 16px/1.3 var(--font-ui); text-transform: none; letter-spacing: normal; }

	@media (max-width: 520px) { form { flex-direction: column; } button { min-height: 44px; justify-content: center; } }
	.gate-wrap {
		padding-top: 24px;
	}

	nav { display: flex; flex-wrap: wrap; gap: 0 16px; }
	.back {
		display: inline-flex;
		align-items: center;
		gap: 7px;
		margin-bottom: 18px;
		color: var(--ink-soft);
		border-bottom: 1px solid transparent;
		padding-bottom: 2px;
		transition: border-color 0.2s ease;
	}

	.back:hover {
		border-color: var(--accent);
	}

	.gate {
		max-width: 520px;
		margin: 8vh auto 0;
		text-align: center;
		padding: 38px 28px 34px;
		border-top: 1px solid var(--line-strong);
		border-bottom: 1px solid var(--line);
	}

	.lock-mark {
		width: 60px;
		height: 60px;
		display: grid;
		place-items: center;
		margin-bottom: 14px;
		margin-inline: auto;
		color: var(--accent);
		border: 1px solid var(--line-strong);
		border-radius: 50%;
	}

	.gate h1 {
		font-size: clamp(24px, 3vw, 32px);
		font-weight: 500;
		margin: 0 0 10px;
		line-height: 1.1;
	}

	.subtitle {
		font-size: 17px;
		color: var(--ink-soft);
		margin: 0 0 22px;
		line-height: 1.45;
	}

	form {
		display: flex;
		gap: 10px;
	}



	button {
		display: inline-flex;
		align-items: center;
		gap: 7px;
		font-family: var(--font-mono);
		font-size: 12px;
		letter-spacing: 0.06em;
		text-transform: uppercase;
		padding: 0 18px;
		background: var(--accent);
		color: var(--paper);
		border: none;
		border-radius: var(--radius-sm);
		cursor: pointer;
		white-space: nowrap;
	}

	button:hover {
		background: var(--accent-ink);
	}

	.err {
		margin: 12px 0 0;
		color: var(--accent);
	}

	.hint {
		margin: 14px 0 0;
		font-size: 14px;
		color: var(--ink-faint);
		line-height: 1.45;
	}

	.hint-label { display: block; color: var(--ink-soft); }
	.hint a { display: flex; align-items: center; width: fit-content; min-height: 44px; margin-top: 6px; color: var(--accent-ink); font: 16px/1.4 var(--font-ui); text-decoration: underline; text-underline-offset: 3px; }
</style>
