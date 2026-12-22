<script lang="ts">
	import { resolve } from '$app/paths';
	import {
		Drawer, DrawerBackdrop, DrawerClose, DrawerContent, DrawerTitle, DrawerTrigger,
		type DrawerContentState
	} from '@ui-sdk/svelte/drawer';
	import { periodStart, type AnalyticsSnapshot } from '#lib/analytics.ts';

	type Recording = { slug: string; title: string };
	type Day = { date: string; total: number; recordings: (Recording & { visits: number })[] };
	let { from, to, reports, rows }: {
		from: string; to: string; reports: Recording[]; rows: AnalyticsSnapshot['rows'];
	} = $props();

	let viewportWidth = $state(0);
	let chartWidth = $state(0);
	const days = $derived.by(() => {
		const byDate = new Map<string, Day>();
		for (let date = from; date <= to; date = periodStart(date, 0)) {
			byDate.set(date, { date, total: 0, recordings: [] });
		}
		const titles = new Map(reports.map(report => [report.slug, report.title]));
		for (const { slug, daily } of rows) {
			const title = titles.get(slug);
			if (title === undefined) continue;
			for (const { day, visits } of daily) {
				const bucket = byDate.get(day);
				if (bucket && visits > 0) {
					bucket.total += visits;
					bucket.recordings.push({ slug, title, visits });
				}
			}
		}
		for (const day of byDate.values()) {
			day.recordings.sort((a, b) => b.visits - a.visits || a.title.localeCompare(b.title, 'ru'));
		}
		return [...byDate.values()];
	});
	const maximum = $derived(Math.max(1, ...days.map(day => day.total)));
	const fullDate = (date: string) => date.split('-').reverse().join('.');
</script>

<section aria-labelledby="daily-openings">
	<h2 id="daily-openings">Открытия по дням</h2>
	<p class="hint">Выберите дату, чтобы увидеть записи.{#if chartWidth > viewportWidth && viewportWidth > 0} <span class="scroll-hint">Листайте график по горизонтали, чтобы увидеть другие даты.</span>{/if}</p>
	<Drawer side="right">
		<div class="chart-scroll" bind:clientWidth={viewportWidth}>
			<div class="chart" bind:clientWidth={chartWidth}>
				{#each days as day (day.date)}
					{@const label = `${fullDate(day.date)} · Открытий: ${day.total}`}
					<DrawerTrigger payload={day} aria-label={label} title={label}>
						{#snippet render({ props })}
							<button {...props} class="day">
								<span class="plot"><span class="bar" style:height={day.total / maximum * 100 + '%'}></span></span>
								<time datetime={day.date}>{fullDate(day.date).slice(0, 5)}</time>
							</button>
						{/snippet}
					</DrawerTrigger>
				{/each}
			</div>
		</div>
		<DrawerBackdrop class="openings-backdrop" />
		<DrawerContent class="openings-panel">
			{#snippet children(state: DrawerContentState<Day>)}
				{#if state.payload}
					{@const day = state.payload}
					<div class="panel-heading">
						<DrawerTitle>Открытия за {fullDate(day.date)}</DrawerTitle>
						<DrawerClose class="close" aria-label="Закрыть">×</DrawerClose>
					</div>
					{#if day.total}
						<p class="summary">Всего открытий <strong>{day.total.toLocaleString('ru-RU')}</strong></p>
						<div class="recordings">
							<table aria-label="Открытые записи">
								<thead><tr><th scope="col">Запись</th><th scope="col">Открытия</th></tr></thead>
								<tbody>
									{#each day.recordings as recording (recording.slug)}
										<tr>
											<td><a href={resolve('/reports/[slug]', { slug: recording.slug }).replace(/\/?$/, '/')}>{recording.title}</a></td>
											<td>{recording.visits.toLocaleString('ru-RU')}</td>
										</tr>
									{/each}
								</tbody>
							</table>
						</div>
					{:else}
						<p>За этот день открытий нет.</p>
					{/if}
				{/if}
			{/snippet}
		</DrawerContent>
	</Drawer>
</section>

<style>
	h2, .panel-heading :global(h2) { margin: 0; font: 26px/1.2 var(--font-display); }
	.hint, .summary { margin: 6px 0 12px; color: var(--ink-soft); font: 14px/1.5 var(--font-ui); }
	.scroll-hint { color: var(--accent-ink); }
	.chart-scroll { overflow-x: auto; direction: rtl; }
	.chart { display: flex; direction: ltr; width: max-content; min-width: 100%; }
	.day { flex: 1; min-width: var(--hit); padding: 3px 2px; border: 0; border-radius: var(--radius-sm); background: transparent; color: var(--ink-soft); cursor: pointer; font: 12px/1.6 var(--font-ui); }
	.day:hover, .day[aria-expanded="true"] { background: var(--paper-2); color: var(--ink); }
	.day:focus-visible { outline: 2px solid var(--focus); outline-offset: -2px; }
	.plot { display: flex; height: 84px; justify-content: center; align-items: end; border-bottom: 1px solid var(--line-strong); }
	.bar { display: block; width: 100%; max-width: 64px; background: var(--accent); }
	time { display: block; padding-top: 4px; font-variant-numeric: tabular-nums; }
	:global(.openings-backdrop) { background: #19151066; }
	:global(.openings-panel) { box-sizing: border-box; display: flex; flex-direction: column; width: min(100vw, 460px); height: 100dvh; padding: clamp(16px, 4vw, 32px); background: var(--surface); color: var(--ink); border-inline-start: 1px solid var(--line); }
	.panel-heading { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
	.panel-heading :global(.close) { flex: none; width: var(--hit); height: var(--hit); background: transparent; border: 1px solid var(--edge); border-radius: var(--radius); color: var(--ink); cursor: pointer; font-size: 24px; }
	.summary strong { margin-inline-start: 4px; color: var(--ink); }
	.recordings { overflow-y: auto; }
	table { width: 100%; border-collapse: collapse; }
	th, td { padding: 8px 0; border-bottom: 1px solid var(--line); text-align: start; }
	th { color: var(--ink-soft); font: 14px/1.5 var(--font-ui); }
	th:last-child, td:last-child { text-align: end; padding-inline-start: 12px; font-variant-numeric: tabular-nums; }
	td a { display: inline-flex; align-items: center; min-height: var(--hit); color: var(--ink); overflow-wrap: anywhere; }
</style>
