<script lang="ts">
	import SearchFilterPopover from './SearchFilterPopover.svelte';
	import { onDestroy, type Snippet } from 'svelte';
	import { Button } from '@ui-sdk/svelte/button';
	import SearchFilterChips from './SearchFilterChips.svelte';
	import { activeSearchFilters, type SearchFilterGroup, type SearchFilterSelections } from '#lib/search-filters.ts';

	interface Props {
		groups: SearchFilterGroup[];
		selections: SearchFilterSelections;
		onToggle: (groupId: string, value: string) => void;
		onClear: () => void;
		language?: 'ru' | 'en';
		inline?: boolean;
		sidebar?: boolean;
		additionalSelectedCount?: number;
		collapsed?: boolean;
		onCollapsedEmpty?: () => void;
		children?: Snippet;
	}
	let { groups, selections, onToggle, onClear, language = 'ru', inline = false, sidebar = false, additionalSelectedCount = 0, collapsed = false, onCollapsedEmpty, children }: Props = $props();

	let open = $state('');
	let root = $state<HTMLElement>();
	const visible = $derived(groups.filter(group => group.options.length > (group.showSingleOption ? 0 : 1) || selections[group.id]?.length));
	const selected = $derived(activeSearchFilters(groups, selections));

	// Keep enough page height for a short result list, even after "Done".
	let releaseHeight: (() => void) | undefined;
	function toggleOption(groupId: string, value: string) {
		if (sidebar && window.scrollY > 0) reserveHeight(window.scrollY);
		onToggle(groupId, value);
	}
	function reserveHeight(offset: number) {
		const sheet = root?.closest<HTMLElement>('.sheet');
		if (!sheet) return;
		releaseHeight?.();
		const previous = sheet.style.minHeight;
		sheet.style.minHeight = `calc(100vh + ${offset}px)`;
		const releaseAtTop = () => { if (!window.scrollY) releaseHeight?.(); };
		window.addEventListener('scroll', releaseAtTop);
		releaseHeight = () => {
			window.removeEventListener('scroll', releaseAtTop);
			sheet.style.minHeight = previous;
			releaseHeight = undefined;
		};
	}
	onDestroy(() => releaseHeight?.());

	export function focusGroup(groupId: string) {
		const buttons = root?.querySelectorAll<HTMLButtonElement>('.category');
		const button = Array.from(buttons ?? []).find(button => button.dataset.group === groupId) ?? buttons?.[0];
		button?.focus({ preventScroll: true });
	}
</script>

{#if (!collapsed && (visible.length || children)) || selected.length}
	<section bind:this={root} class="filters" class:inline class:sidebar aria-label={language === 'en' ? 'Filters' : 'Фильтры'}>
		{#if !collapsed}<div class="categories">
			{#each visible as group (group.id)}
				<div class="facet">
					<SearchFilterPopover {group} showCount={!sidebar} values={selections[group.id] ?? []} open={open === group.id}
						onOpenChange={(next) => { if (next) open = group.id; else if (open === group.id) open = ''; }} onToggle={toggleOption} {language} />
				</div>
			{/each}
			{@render children?.()}
			{#if !inline}
				<div class="selection">
					{#if sidebar}
						<SearchFilterChips filters={selected} onRemove={toggleOption} onEmpty={focusGroup} {language} />
					{/if}
					{#if selected.length + additionalSelectedCount > 1}<Button type="button" class="clear" onclick={() => { open = ''; onClear(); }}>{language === 'en' ? 'Clear all' : 'Снять все'}</Button>{/if}
				</div>
			{/if}
		</div>{/if}
		{#if !inline && !sidebar}<SearchFilterChips filters={selected} onRemove={(groupId, value) => {
			open = '';
			onToggle(groupId, value);
		}} onEmpty={collapsed ? onCollapsedEmpty : focusGroup} {language} />{/if}
	</section>
{/if}

<style>
	.filters { font: var(--text-control)/1.4 var(--font-ui); color: var(--ink-soft); min-width: 0; padding-block: var(--space-2); }
	.categories { display: flex; align-items: center; flex-wrap: wrap; gap: 0 var(--space-4); }
	.facet { display: flex; align-items: center; flex-shrink: 0; }
	.selection { display: contents; }
	.categories :global(.clear) { flex: none; min-height: 44px; padding: 0 8px; border: 0; color: inherit; background: transparent; font: inherit; font-size: var(--text-label); cursor: pointer; }
	.inline { padding-block: 0; }
	.inline .categories { gap: 0 12px; }
	@media (max-width: 600px) {
		.inline .categories { justify-content: space-between; gap: 0 4px; }
	}

	.sidebar .facet { display:block; }
	.sidebar :global(.chips) { display:grid; gap:2px; margin:6px 0 8px 1px; padding-left:10px; border-left:2px solid var(--accent); }
	.sidebar :global(.chips button) { width:100%; min-height:28px; padding:2px 0; gap:6px; border:0; border-radius:0; background:transparent; color:var(--ink); justify-content:space-between; font-size:var(--text-control); }
	.sidebar :global(.chips svg) { color:var(--ink-faint); flex:none; }
	.sidebar :global(.chips button:hover), .sidebar :global(.chips button:hover svg) { color:var(--accent-ink); }
	.sidebar .categories :global(.clear) { justify-self:start; margin-top:6px; padding-inline:0; color:var(--ink-soft); font-weight:400; }
	@media(max-width:840px) {
		.sidebar .selection { display:flex; min-width:0; min-height:var(--hit); align-items:center; gap:12px; }
		.sidebar .selection :global(.chips) { display:flex; flex-wrap:nowrap; overflow-x:auto; scrollbar-width:none; margin:0; gap:16px; }
		.sidebar .selection :global(.chips button) { flex:none; width:auto; min-height:var(--hit); white-space:nowrap; }
		.sidebar .selection :global(.chips button span) { overflow:hidden; text-overflow:ellipsis; }
		.sidebar .selection :global(.clear) { margin:0; margin-left:auto; }
	}
</style>
