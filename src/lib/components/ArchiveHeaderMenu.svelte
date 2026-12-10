<script lang="ts">
	import { Menu, MenuCheckboxItem, MenuContent, MenuItem, MenuItemIndicator, MenuSeparator, MenuTrigger } from '@ui-sdk/svelte/menu';
	import DotsThree from 'phosphor-svelte/lib/DotsThree';
	import Check from 'phosphor-svelte/lib/Check';
	import { theme } from '#lib/theme.svelte.ts';

	let { language, intakeEnabled, owner, statsHref, onKey }: {
		language: 'ru' | 'en'; intakeEnabled: boolean; owner: boolean; statsHref: string; onKey: () => void
	} = $props();
	const en = $derived(language === 'en');
	const isDark = $derived(theme.current === 'dark');
</script>

<!-- Narrow screens keep only the two sections in the header; everything else lives here. -->
<div class="header-menu">
	<Menu>
		<MenuTrigger class="header-menu-trigger" aria-label={en ? 'More' : 'Ещё'} title={en ? 'More' : 'Ещё'}>
			<DotsThree size={24} weight="bold" aria-hidden="true" />
		</MenuTrigger>
		<MenuContent class="header-menu-list" side="bottom" align="end" sideOffset={2} collisionPadding={8}>
			{#if intakeEnabled}
				<MenuItem>
					{#snippet render({ props })}<a {...props} class="accent" href="/submit/" data-sveltekit-reload>{en ? 'Add video' : 'Добавить видео'}</a>{/snippet}
				</MenuItem>
			{/if}
			{#if owner}
				<MenuItem>
					{#snippet render({ props })}<a {...props} href="/admin/">Админка</a>{/snippet}
				</MenuItem>
			{:else}
				<!-- Let the menu return focus to its trigger first: the dialog then hands it back there. -->
				<MenuItem onSelect={() => requestAnimationFrame(onKey)}>{en ? 'Enter access key' : 'Ввести ключ доступа'}</MenuItem>
			{/if}
			<MenuCheckboxItem value="dark-theme" bind:checked={() => isDark, (checked) => theme.set(checked ? 'dark' : 'light')}>
				{en ? 'Dark theme' : 'Тёмная тема'}
				<MenuItemIndicator><Check size={16} aria-hidden="true" /></MenuItemIndicator>
			</MenuCheckboxItem>
			<MenuSeparator />
			<MenuItem>
				{#snippet render({ props })}<a {...props} href={statsHref}>{en ? 'Archive statistics' : 'Статистика архива'}</a>{/snippet}
			</MenuItem>
		</MenuContent>
	</Menu>
</div>
