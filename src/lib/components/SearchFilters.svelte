<script lang="ts">
	import SearchFilterPopover from './SearchFilterPopover.svelte';
	import type { Snippet } from 'svelte';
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
				<div class="facet" class:chosen={selections[group.id]?.length}>
					<SearchFilterPopover {group} showCount={!sidebar} values={selections[group.id] ?? []} open={open === group.id}
						onOpenChange={(next) => { if (next) open = group.id; else if (open === group.id) open = ''; }} {onToggle} {language} />
					{#if sidebar}
						<SearchFilterChips filters={selected.filter(item => item.groupId === group.id)} onRemove={onToggle} onEmpty={focusGroup} {language} />
					{/if}
				</div>
			{/each}
			{@render children?.()}
			{#if !inline && selected.length + additionalSelectedCount > 1}<Button type="button" class="clear" onclick={() => { open = ''; onClear(); }}>{language === 'en' ? 'Clear all' : 'Снять все'}</Button>{/if}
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
	.categories :global(.clear) { flex: none; min-height: 44px; padding: 0 8px; border: 0; color: inherit; background: transparent; font: inherit; font-size: var(--text-label); cursor: pointer; }
	.inline { padding-block: 0; }
	.inline .categories { gap: 0 12px; }
	@media (max-width: 600px) {
		.inline .categories { justify-content: space-between; gap: 0 4px; }
	}

	.sidebar .facet { display:block; }
	.sidebar .chosen { padding-block:2px 8px; }
	.sidebar .chosen :global(.category) { min-height:30px; color:var(--ink-soft); font-size:var(--text-label); }
	.sidebar .chosen :global(.chips) { display:grid; gap:2px; margin-left:1px; padding-left:10px; border-left:2px solid var(--accent); }
	.sidebar .chosen :global(.chips button) { width:100%; min-height:28px; padding:2px 0; gap:6px; border:0; border-radius:0; background:transparent; color:var(--ink); justify-content:space-between; font-size:var(--text-control); }
	.sidebar .chosen :global(.chips svg) { color:var(--ink-faint); flex:none; }
	.sidebar .chosen :global(.chips button:hover), .sidebar .chosen :global(.chips button:hover svg) { color:var(--accent-ink); }
	.sidebar .categories :global(.clear) { justify-self:start; margin-top:6px; padding-inline:0; color:var(--ink-soft); font-weight:400; }
	@media(max-width:840px) {
		.sidebar .chosen :global(.category), .sidebar .chosen :global(.chips button) { min-height:44px; }
	}
</style>
