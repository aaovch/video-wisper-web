<script lang="ts">
	import { communityArchive } from '#lib/site.ts';
	import { subjectIcon } from '#lib/archive-artwork.ts';

	let { name, heading = false, size = 'option', tooltip = false }: {
		name?: string;
		heading?: boolean;
		size?: 'option' | 'chip' | 'label' | 'title';
		tooltip?: boolean;
	} = $props();
	const icon = $derived(communityArchive && subjectIcon(name));
</script>

{#if icon}
	<span class="subject-art" data-size={heading ? 'heading' : size} data-artwork={icon}
		aria-hidden="true" title={tooltip ? name : undefined}
		style:--day={`url("/artwork/${icon}-light.webp")`}
		style:--night={`url("/artwork/${icon}-dark.webp")`}></span>
{/if}
