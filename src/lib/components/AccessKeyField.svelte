<script lang="ts">
	import { Input } from '@ui-sdk/svelte/input';
	import Eye from 'phosphor-svelte/lib/Eye';
	import EyeSlash from 'phosphor-svelte/lib/EyeSlash';
	let { value = $bindable(''), id, label, describedBy, placeholder, invalid = false, language = 'ru', onedit }: {
		value?: string; id?: string; label?: string; describedBy?: string; placeholder?: string; invalid?: boolean;
		language?: 'ru' | 'en'; onedit?: () => void;
	} = $props();
	let visible = $state(false);
	const toggleLabel = $derived(language === 'en' ? (visible ? 'Hide key' : 'Show key') : (visible ? 'Скрыть ключ' : 'Показать ключ'));
</script>

<div class="key-field">
	<Input {id} type={visible ? 'text' : 'password'} bind:value {placeholder} aria-label={label} aria-describedby={describedBy}
		aria-invalid={invalid} required autocomplete="off" autocapitalize="none" spellcheck={false}
		onValueChange={onedit} data-agent-secret>
		{#snippet render({ props })}<input {...props} />{/snippet}
	</Input>
	<button type="button" aria-label={toggleLabel} title={toggleLabel} onclick={() => (visible = !visible)}>
		{#if visible}<EyeSlash size={18} />{:else}<Eye size={18} />{/if}
	</button>
</div>

<style>
	.key-field { min-width: 0; flex: 1 1 auto; display: grid; grid-template-columns: minmax(0,1fr) 44px; background: var(--paper); color: var(--ink); border: 1px solid var(--edge); border-radius: var(--radius-sm); }
	.key-field:focus-within { outline: 2px solid var(--accent); outline-offset: 2px; }
	.key-field:has([aria-invalid=true]) { border-color: var(--danger); }
	.key-field input { min-width: 0; width: 100%; margin: 0; padding: 9px 0 9px 10px; font: 16px/1.4 var(--font-ui); color: inherit; border: 0; background: transparent; outline: none; }
	.key-field button { display: grid; place-items: center; min-height: 44px; padding: 0; border: 0; background: transparent; color: var(--ink-soft); cursor: pointer; }
</style>
