<script lang="ts">
	import KeyDisclosure from './KeyDisclosure.svelte';
	import { Input } from '@ui-sdk/svelte/input';
	import { Button } from '@ui-sdk/svelte/button';
	import { archiveBase } from '#lib/archive-base.ts';
	import ArrowLeft from 'phosphor-svelte/lib/ArrowLeft';
	import ArrowRight from 'phosphor-svelte/lib/ArrowRight';
	import LockKey from 'phosphor-svelte/lib/LockKey';
	import { lock } from '#lib/lock.svelte.ts';
	import type { AccessTarget } from '#lib/data/collections.ts';
	const base = archiveBase();

	let {
		targets, archiveReturn,
		embedded = false, language = 'ru',
		title = 'Закрытая коллекция',
		subtitle = 'Введите ключ, чтобы открыть доступ.'
	}: { targets: AccessTarget[]; archiveReturn?: string; title?: string; subtitle?: string; language?: 'ru' | 'en'; embedded?: boolean } = $props();

	const hintTargets = $derived(targets.filter((target, i) => target.passwordHint && targets.findIndex(other =>
		other.passwordHint === target.passwordHint && other.passwordContact?.url === target.passwordContact?.url) === i));

	const keyLabel = $derived(language === 'en' ? 'Access key' : 'Ключ доступа');
	const inputId = $props.id();
	let value = $state('');
	let failed = $state(false);
	let busy = $state(false);

	async function submit(e: Event) {
		e.preventDefault();
		if (busy) return;
		busy = true;
		try {
		if (await lock.tryUnlock(targets, value.trim())) {
			failed = false;
			value = '';
		} else {
			failed = true;
		}
		} finally { busy = false; }
	}
</script>

<section class="gate-wrap" class:container={!embedded} class:embedded>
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
		{#if embedded}<h2><LockKey size={22} aria-hidden="true" />{title}</h2><label for={inputId}>{subtitle}</label>{/if}
		<form onsubmit={submit}>
			<Input id={inputId} type="text" bind:value placeholder={keyLabel} required autocomplete="off" autocapitalize="none" spellcheck={false} aria-label={embedded ? undefined : keyLabel} aria-invalid={failed} onValueChange={() => (failed = false)} data-agent-secret>
				{#snippet render({ props })}
					<input {...props} />
				{/snippet}
			</Input>
			<Button type="submit" disabled={busy}>
				{#snippet render({ props })}
					<button {...props}>{busy ? (language === 'en' ? 'Checking…' : 'Проверяем…') : (language === 'en' ? 'Unlock' : 'Открыть доступ')} <ArrowRight size={16} /></button>
				{/snippet}
			</Button>
		</form>
		{#if failed}
			<p class="err label" role="alert">{language === 'en' ? 'This key did not work. Check it and try again.' : 'Ключ не подошёл. Проверьте его и попробуйте ещё раз.'}</p>
		{/if}
		{#each hintTargets as target (target.id)}
			<p class="hint">
				{#if hintTargets.length > 1}<span class="hint-label">{target.kind === 'master' ? 'Вся коллекция' : target.title}:</span>{/if}
				{target.passwordHint}
				{#if target.passwordContact}
					<a href={target.passwordContact.url} target="_blank" rel="noopener noreferrer">{target.passwordContact.label}</a>
				{/if}
			</p>
		{/each}
		{/snippet}
		{#if embedded}
			{@render fields()}
		{:else}
			<KeyDisclosure {language}>{@render fields()}</KeyDisclosure>
		{/if}
	</div>
</section>

<style>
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

	input {
		flex: 1;
		min-width: 0;
		font-family: var(--font-body);
		font-size: 17px;
		padding: 10px 12px;
		background: var(--paper);
		border: 1px solid var(--line-strong);
		border-radius: var(--radius-sm);
		color: var(--ink);
	}

	input[aria-invalid='true'] {
		border-color: var(--accent);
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
