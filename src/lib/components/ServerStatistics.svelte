<script lang="ts">
	import StatisticsSelect from './StatisticsSelect.svelte';
	import DailyOpenings from './DailyOpenings.svelte';
	import { Collapsible, CollapsibleTrigger, CollapsiblePanel } from '@ui-sdk/svelte/collapsible';
	import { Toggle } from '@ui-sdk/svelte/toggle';
	import { Button } from '@ui-sdk/svelte/button';
	import { Input } from '@ui-sdk/svelte/input';
	import { onMount } from 'svelte';
	import { archiveBase } from '#lib/archive-base.ts';
	const base = archiveBase();
	import { collections } from '#lib/data/collections.ts';
	import { getAllReportSummaries } from '#lib/data/report-meta.ts';
	import {
		compareOpeningWeeks, parseReaderWeeks, parseSnapshot, periodStart, periodVisits, csvCell,
		type AnalyticsSnapshot, type ReaderWeeks, type SearchTransitionScope, type SearchTransitionTarget
	} from '#lib/analytics.ts';

	import { inPublicStatistics } from '#lib/data/report-access.js';
	const visibleCollections = collections.filter(inPublicStatistics);
	const catalogSlugs = new Set(visibleCollections.flatMap(c => c.items));
	const reports = getAllReportSummaries().filter(r => catalogSlugs.has(r.slug));
	let snapshot = $state<AnalyticsSnapshot | null>(null);
	let loading = $state(false);
	let failed = $state(false);
	let excluded = $state<boolean | null>(null);
	let savingPreference = $state(false);
	let preferenceError = $state('');
	async function preference(next?: boolean) {
		savingPreference = true;
		preferenceError = '';
		try {
			const response = await fetch('/api/statistics/preference' + (next === undefined ? '' : `?excluded=${Number(next)}`), {
				method: next === undefined ? 'GET' : 'POST', cache: 'no-store', signal: AbortSignal.timeout(10000)
			});
			if (!response.ok) throw new Error();
			excluded = (await response.json()).excluded;
		} catch { preferenceError = 'Не удалось обновить настройку. Попробуйте ещё раз.'; }
		finally { savingPreference = false; }
	}
	let period = $state('30');
	let query = $state('');
	let collection = $state('');
	const searchScopes = [
		{ id: 'archive', label: 'По архиву' },
		{ id: 'collection', label: 'По коллекции' },
		{ id: 'report', label: 'По записи' }
	] satisfies { id: SearchTransitionScope; label: string }[];
	const from = $derived(snapshot ? period === 'all' ? snapshot.startDate : [snapshot.startDate, periodStart(snapshot.endDate, Number(period))].sort().at(-1)! : '');
	const selectedReports = $derived(reports.filter(r =>
		(!query.trim() || r.title.toLocaleLowerCase('ru').includes(query.trim().toLocaleLowerCase('ru'))) &&
		(!collection || collections.find(c => c.slug === collection)?.items.includes(r.slug))
	));
	const selectedSlugs = $derived(new Set(selectedReports.map(r => r.slug)));
	const weekComparison = $derived(snapshot ? compareOpeningWeeks(snapshot, selectedSlugs) : null);
	const readerRequest = $derived(JSON.stringify([...selectedSlugs]));
	let loadedReaders = $state<(ReaderWeeks & { request: string }) | null>(null);
	const readerWeeks = $derived(loadedReaders?.request === readerRequest && loadedReaders?.endDate === snapshot?.endDate ? loadedReaders : null);
	$effect(() => {
		if (!snapshot) return;
		const request = readerRequest;
		const controller = new AbortController();
		const timer = setTimeout(async () => {
			try {
				const response = await fetch('/api/statistics/readers', {
					method: 'POST', headers: { 'Content-Type': 'application/json' }, body: request,
					referrerPolicy: 'no-referrer', signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)])
				});
				if (!response.ok) return;
				const weeks = parseReaderWeeks(await response.json());
				if (!controller.signal.aborted) loadedReaders = { request, ...weeks };
			} catch { /* A missing count is displayed as a dash. */ }
		}, 180);
		return () => { clearTimeout(timer); controller.abort(); };
	});
	const rows = $derived(selectedReports.map(r => ({
		...r, visits: snapshot ? periodVisits(snapshot.rows.find(s => s.slug === r.slug), from, snapshot.endDate) ?? 0 : null
	})).sort((a, b) => (b.visits ?? 0) - (a.visits ?? 0) || a.title.localeCompare(b.title, 'ru')));
	// The table lists every recording; on a phone that was 20 screens, mostly the zero-visit tail. The CSV keeps all rows.
	const ROW_STEP = 25;
	let rowLimit = $state(ROW_STEP);
	$effect(() => { void [query, collection, period]; rowLimit = ROW_STEP; });
	const visibleRows = $derived(rows.slice(0, rowLimit));
	const total = $derived(snapshot ? rows.reduce((sum, row) => sum + (row.visits ?? 0), 0) : null);
	const viewed = $derived(snapshot ? rows.filter(r => r.visits).length : null);
	const number = (n: number | null) => n === null ? '—' : n.toLocaleString('ru-RU');
	const date = (day: string) => day.split('-').reverse().join('.');
	const signedNumber = new Intl.NumberFormat('ru-RU', { signDisplay: 'exceptZero' });
	const percentage = new Intl.NumberFormat('ru-RU', { style: 'percent', maximumFractionDigits: 1 });
	const searchQuality = $derived(snapshot?.searchQuality);
	function searchCount(scope: SearchTransitionScope, target: SearchTransitionTarget) {
		return snapshot?.searchTransitions?.rows.find(row => row.scope === scope && row.target === target)?.count ?? 0;
	}
	async function load() {
		if (loading) return;
		loading = true;
		failed = false;
		try {
			const response = await fetch('/api/statistics', { cache: 'no-store', signal: AbortSignal.timeout(15000) });
			if (!response.ok) throw new Error('Statistics unavailable');
			snapshot = parseSnapshot(await response.json());
		} catch { failed = true; }
		finally { loading = false; }
	}
	function download() {
		const data = [['Запись', 'Открытия', 'С', 'По'], ...rows.map(r => [r.title, r.visits ?? '', from, snapshot?.endDate ?? ''])];
		const url = URL.createObjectURL(new Blob(['\uFEFF' + data.map(row => row.map(csvCell).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' }));
		const a = document.createElement('a');
		a.href = url;
		a.download = 'hema-statistics.csv';
		a.click();
		setTimeout(() => URL.revokeObjectURL(url), 1000);
	}
	onMount(() => { void load(); void preference(); });
</script>

<div class="container statistics">
	<a href="{base}/">← На главную</a>
	<header><h1>Статистика архива</h1><Button onclick={load} disabled={loading}>
		{#snippet render({ props })}
			<button {...props}>{loading ? 'Обновляем…' : 'Обновить'}</button>
		{/snippet}
	</Button></header>
	
	<p class="status" role="status">
		{#if failed}Не удалось загрузить статистику.{#if snapshot} Показаны последние полученные данные.{/if}
		{:else if snapshot}{date(from)} — {date(snapshot.endDate)}
		{:else}Загружаем статистику…{/if}
	</p>
	<div class="filters">
		<label>Период<StatisticsSelect bind:value={period} label="Период" items={[{ value: '7', label: '7 дней' }, { value: '30', label: '30 дней' }, { value: 'all', label: 'С начала учёта' }]} /></label>
		<label>Коллекция<StatisticsSelect bind:value={collection} label="Коллекция" items={[{ value: '', label: 'Все коллекции' }, ...visibleCollections.map(c => ({ value: c.slug, label: c.title }))]} /></label>
		<label>Поиск<Input type="search" bind:value={query} placeholder="Найти запись">
			{#snippet render({ props })}
				<input {...props} />
			{/snippet}
		</Input></label>
	</div>
	<div class="summary" aria-live="polite">
		<div><span>Открытия</span><strong>{number(total)}</strong></div>
		<div><span>Записей открыто</span><strong>{number(viewed)}</strong></div>
		<div><span>{collection || query.trim() ? 'В выборке' : 'Всего записей'}</span><strong>{rows.length}</strong></div>
	</div>
	{#if snapshot && total === 0}<p class="intro">За выбранный период открытий пока нет.</p>{/if}
	{#if snapshot && total}
		<DailyOpenings {from} to={snapshot.endDate} reports={selectedReports} rows={snapshot.rows} />
	{/if}
	{#if snapshot}
		<section class="statistics-section" aria-labelledby="week-title">
			<h2 id="week-title">Сравнение недель</h2>
			{#if readerWeeks?.partial}
				<div class="reader-partial" role="status">
					<p>Читатели с начала учёта <strong>{number(readerWeeks.partial.count)}</strong></p>
					<p>
						Неполная неделя · <time datetime={readerWeeks.partial.startDate}>{date(readerWeeks.partial.startDate)}</time>{#if readerWeeks.partial.startDate !== readerWeeks.endDate}{' – '}<time datetime={readerWeeks.endDate}>{date(readerWeeks.endDate)}</time>{/if}
					</p>
				</div>
			{/if}
			{#if weekComparison}
				<p>Два последних периода по 7 полных дней с учётом коллекции и названия записи.</p>
				<table class="week-comparison" aria-labelledby="week-title" aria-describedby="reader-note">
					<thead>
						<tr>
							<th scope="col">Период</th><th scope="col" class="numeric">Открытия</th>
							<th scope="col" class="numeric">Читатели</th><th scope="col" class="numeric">Записей открыто</th>
						</tr>
					</thead>
					<tbody>
						{#each ['previous', 'latest'] as const as key (key)}
							{@const week = weekComparison[key]}
							<tr>
								<th scope="row"><time datetime={week.from}>{date(week.from)}</time> – <time datetime={week.to}>{date(week.to)}</time></th>
								<td class="numeric">{number(week.visits)}</td>
								<td class="numeric">{number(readerWeeks?.[key] ?? null)}</td>
								<td class="numeric">{number(week.records)}</td>
							</tr>
						{/each}
						<tr>
							<th scope="row">Изменение</th>
							<td class="numeric">{signedNumber.format(weekComparison.latest.visits - weekComparison.previous.visits)}</td>
							<td class="numeric">{readerWeeks?.latest != null && readerWeeks.previous != null ? signedNumber.format(readerWeeks.latest - readerWeeks.previous) : '—'}</td>
							<td class="numeric">{signedNumber.format(weekComparison.latest.records - weekComparison.previous.records)}</td>
						</tr>
					</tbody>
				</table>
				<p id="reader-note">Каждый браузер, из которого открыли хотя бы одну запись, учитывается один раз за неделю. Телефон и компьютер учитываются отдельно.{#if readerWeeks?.previous == null || readerWeeks.latest == null} Прочерк означает, что число за неделю пока недоступно.{/if}</p>
			{:else}
				<p>Сравнение появится после 14 полных дней учёта.</p>
			{/if}
		</section>
		{#if snapshot.searchTransitions}
			<section class="statistics-section" aria-labelledby="search-transitions-title">
				<h2 id="search-transitions-title">Переходы из поиска</h2>
				<p>Переходы с {date(snapshot.searchTransitions.startDate)}.{#if snapshot.searchViews} Показы непустых выдач с {date(snapshot.searchViews.startDate)}.{/if} Данные по всему архиву доступны владельцу.</p>
				<table aria-labelledby="search-transitions-title">
					<thead><tr><th scope="col">Где искали</th>{#if snapshot.searchViews}<th scope="col" class="numeric">Показы</th>{/if}<th scope="col" class="numeric">К записи</th><th scope="col" class="numeric">К главе</th></tr></thead>
					<tbody>
						{#each searchScopes as scope (scope.id)}
							<tr>
								<th scope="row">{scope.label}</th>
								{#if snapshot.searchViews}<td class="numeric">{number(snapshot.searchViews.rows.find(row => row.scope === scope.id)?.count ?? 0)}</td>{/if}
								<td class="numeric">{number(searchCount(scope.id, 'report'))}</td>
								<td class="numeric">{number(searchCount(scope.id, 'chapter'))}</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</section>
		{/if}
		{#if searchQuality}
			<section class="statistics-section" aria-labelledby="search-quality-title">
				<h2 id="search-quality-title">Качество поиска</h2>
				<p>С {date(searchQuality.startDate)}. Доля рассчитана от непустых выдач. Сбой загрузки может произойти и при показе доступных результатов.</p>
				<table aria-labelledby="search-quality-title">
					<thead>
						<tr>
							<th scope="col">Где искали</th><th scope="col" class="numeric">С переходом</th>
							<th scope="col" class="numeric">Пустые выдачи</th><th scope="col" class="numeric">Ошибки</th>
						</tr>
					</thead>
					<tbody>
						{#each searchScopes as scope (scope.id)}
							{@const row = searchQuality.rows.find(row => row.scope === scope.id)}
							<tr>
								<th scope="row">{scope.label}</th>
								<td class="numeric">
									{#if row?.shown}
										{percentage.format(row.withTransition / row.shown)}
										<span class="quality-fraction">{number(row.withTransition)} из {number(row.shown)}</span>
									{:else}—{/if}
								</td>
								<td class="numeric">{number(row?.empty ?? 0)}</td>
								<td class="numeric">{number(row?.errors ?? 0)}</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</section>
		{/if}
	{/if}
	<div class="settings"><Collapsible>
	<CollapsibleTrigger>
		{#snippet render({ props })}
			<button {...props} class="disclosure-trigger">Правила и настройки учёта</button>
		{/snippet}
	</CollapsibleTrigger>
	<CollapsiblePanel keepMounted>
		<p>Запись засчитывается после 10 секунд в видимой вкладке. Повторные открытия в этом браузере учитываются раз в 30 минут для каждой записи. Настройка исключает открытия, учёт читателей и события поиска.</p>
		{#if excluded === null}
			<Button onclick={() => preference()} disabled={savingPreference}>
				{#snippet render({ props })}<button {...props}>Загрузить настройку</button>{/snippet}
			</Button>
		{:else}
			<Toggle pressed={excluded} disabled={savingPreference} onPressedChange={(next, details) => {
				details.cancel();
				void preference(next);
			}}>
				{#snippet render({ props })}<button {...props}>Исключить мои посещения</button>{/snippet}
			</Toggle>
		{/if}
		{#if preferenceError}<p role="alert">{preferenceError}</p>{/if}
	</CollapsiblePanel>
</Collapsible></div>	<div class="table-heading"><h2>Записи</h2><Button onclick={download} disabled={!snapshot || !rows.length}>
		{#snippet render({ props })}
			<button {...props}>Экспорт CSV</button>
		{/snippet}
	</Button></div>
	<table>
		<thead><tr><th scope="col">Название</th><th scope="col" class="numeric">Открытия</th></tr></thead>
		<tbody>{#each visibleRows as row (row.slug)}<tr><td><a href="{base}/reports/{row.slug}/">{row.title}</a></td><td class="numeric">{number(row.visits)}</td></tr>{/each}</tbody>
	</table>
	{#if rows.length > rowLimit}
		<Button onclick={() => { rowLimit += ROW_STEP; }}>
			{#snippet render({ props })}
				<button {...props} class="more-rows">Показать ещё {Math.min(ROW_STEP, rows.length - rowLimit)} из {rows.length - rowLimit}</button>
			{/snippet}
		</Button>
	{/if}
	{#if snapshot && !rows.length}<p>Записей с таким названием в выбранной коллекции нет.</p>{/if}
</div>

<style>
	.disclosure-trigger { text-align: start; font: inherit; color: inherit; background: transparent; border: 0; padding: 0; cursor: pointer; }
	.statistics { padding-block: 32px 64px; max-width: 1100px; }
	.more-rows { margin-top: 12px; min-height: 44px; }
	.statistics > a, td a { display: inline-flex; align-items: center; min-height: 44px; }
	.settings { margin-block: 12px 24px; font: 14px/1.5 var(--font-ui); color: var(--ink-soft); } .settings p { max-width: 65ch; }
	.settings .disclosure-trigger { min-height: var(--hit); padding-block: var(--space-2); font: var(--text-control)/1.5 var(--font-ui); cursor: pointer; color: var(--ink-soft); }
	header, .table-heading { display: flex; align-items: center; justify-content: space-between; gap: 16px; flex-wrap: wrap; margin-block: 16px; }
	h1 { font-size: clamp(30px, 4vw, 48px); margin: 0; }
	h2 { margin: 0; font-size: 26px; }
	.status { color: var(--ink-soft); max-width: 72ch; font: 15px/1.55 var(--font-ui); }
	.status { margin-block: -8px 18px; font-variant-numeric: tabular-nums; }
	button, input { font: 16px/1.4 var(--font-ui); color: var(--ink); background: var(--paper); min-height: 44px; border: 1px solid var(--edge); border-radius: var(--radius); padding: 8px 10px; }
	button { cursor: pointer; }
	button[data-pressed] { background: var(--accent); color: var(--on-action); }
	button:disabled { opacity: .55; cursor: default; }
	.filters { display: grid; grid-template-columns: 150px minmax(0, 1fr) minmax(0, 1fr); gap: 16px; margin-block: 16px; }
	label { display: grid; gap: 6px; font: 14px/1.4 var(--font-ui); color: var(--ink-soft); }
	input { width: 100%; min-width: 0; }
	.summary { display: grid; grid-template-columns: repeat(3, 1fr); gap: 1px; background: var(--line); border-block: 1px solid var(--line); margin-block: 24px 16px; }
	.summary > div { background: var(--paper-2); padding: 16px clamp(8px, 2vw, 24px); display: flex; flex-direction: column-reverse; justify-content: end; } .summary > div:first-child strong { color: var(--accent); } .summary span { display: block; color: var(--ink-soft); font: 14px/1.5 var(--font-ui); }
	.summary strong { font: 42px/1.1 var(--font-display); font-variant-numeric: tabular-nums; }
	.statistics-section { margin-block: 24px; }
	.statistics-section p { color: var(--ink-soft); font: 14px/1.5 var(--font-ui); margin-block: 6px 10px; }
	.statistics-section th[scope="row"] { color: var(--ink); }
	.statistics-section time { font-variant-numeric: tabular-nums; white-space: nowrap; }
	.statistics-section .numeric { padding-inline-start: 8px; }
	.reader-partial { border-inline-start: 2px solid var(--line-strong); padding-inline-start: var(--space-3); margin-block: 12px; }
	.reader-partial p { margin-block: 3px; }
	.reader-partial strong { color: var(--ink); font-variant-numeric: tabular-nums; margin-inline-start: var(--space-2); }
	.quality-fraction { display: block; color: var(--ink-soft); font: 13px/1.4 var(--font-ui); }
	.week-comparison .numeric { padding-inline-start: clamp(10px, 3vw, 24px); }
	@media (max-width: 420px) {
		.week-comparison th { font-size: 13px; }
		.week-comparison .numeric { padding-inline-start: 7px; }
	}
	.week-comparison th:first-child { overflow-wrap: anywhere; }
	table { width: 100%; border-collapse: collapse; }
	th, td { padding: 14px 0; border-bottom: 1px solid var(--line); text-align: left; }
	th { font: 14px/1.5 var(--font-ui); color: var(--ink-soft); }
	td a { color: var(--ink); }
	td:first-child { padding-block: 2px; }
	td a:hover { text-decoration: underline; }
	.numeric { text-align: right; padding-left: 16px; font-variant-numeric: tabular-nums; }
	@media(max-width: 600px) { .filters { grid-template-columns: 1fr; } .summary span { font-size: 12px; } .summary strong { font-size: 30px; } }
	@media (max-width: 360px) { .summary span { min-height: 3em; } }
</style>
