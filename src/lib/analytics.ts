/** Canonical paths never contain search queries, fragment anchors or access keys. */
export function analyticsPath(pathname: string): string {
	return pathname.split(/[?#]/, 1)[0].replace(/\/{2,}/g, '/').replace(/\/$/, '') || '/';
}

export function analyticsReferrer(url: URL, referrer: string): string {
	const campaign = url.searchParams.get('utm_source');
	if (campaign && /^[\w.-]{1,80}$/.test(campaign)) return `campaign:${campaign}`;
	try { return referrer ? new URL(referrer).origin : ''; } catch { return ''; }
}

export type SearchTransitionScope = 'archive' | 'collection' | 'report';
export type SearchTransitionTarget = 'report' | 'chapter';

type SearchTransitionTotals = {
	startDate: string;
	rows: { scope: SearchTransitionScope; target: SearchTransitionTarget; count: number }[];
};

type SearchViewTotals = {
	startDate: string;
	rows: { scope: SearchTransitionScope; count: number }[];
};

type SearchQualityTotals = {
	startDate: string;
	rows: { scope: SearchTransitionScope; shown: number; withTransition: number; empty: number; errors: number }[];
};

export type ReaderWeeks = {
	endDate: string;
	previous: number | null;
	latest: number | null;
	partial?: { startDate: string; count: number };
};

const isDay = (day: string) => /^\d{4}-\d{2}-\d{2}$/.test(day) && new Date(`${day}T00:00:00Z`).toISOString().slice(0,10) === day;

export type AnalyticsSnapshot = {
	version: 1;
	generatedAt: string;
	startDate: string;
	endDate: string;
	timezone: string;
	rows: { slug: string; visits: number; daily: { day: string; visits: number }[] }[];
	searchTransitions?: SearchTransitionTotals;
	searchViews?: SearchViewTotals;
	searchQuality?: SearchQualityTotals;
};

export function parseSnapshot(value: unknown): AnalyticsSnapshot {
	const data = value as AnalyticsSnapshot;
	if (data?.version !== 1 || !Number.isFinite(Date.parse(data.generatedAt)) ||
		!isDay(data.startDate) || !isDay(data.endDate) || data.timezone !== 'Asia/Qyzylorda' ||
		data.startDate > data.endDate || !Array.isArray(data.rows)) throw new Error('Invalid analytics snapshot');
	const slugs = new Set<string>();
	for (const row of data.rows) {
		if (typeof row.slug !== 'string' || !/^[A-Za-z0-9_-]+$/.test(row.slug) || slugs.has(row.slug) || !Number.isSafeInteger(row.visits) || row.visits < 0 || !Array.isArray(row.daily))
			throw new Error('Invalid analytics row');
		slugs.add(row.slug);
		const days = new Set<string>();
		for (const item of row.daily) {
			if (!isDay(item.day) || item.day < data.startDate || item.day > data.endDate ||
				days.has(item.day) || !Number.isSafeInteger(item.visits) || item.visits < 0) throw new Error('Invalid daily count');
			days.add(item.day);
		}
		if (row.daily.reduce((sum,item) => sum+item.visits,0) !== row.visits) throw new Error('Inconsistent daily counts');
	}
	const transitions = data.searchTransitions;
	if (transitions !== undefined) {
		if (!transitions || !isDay(transitions.startDate) || transitions.startDate < data.startDate ||
			transitions.startDate > data.endDate || !Array.isArray(transitions.rows)) throw new Error('Invalid search totals');
		const groups = new Set<string>();
		for (const row of transitions.rows) {
			if (!row || !['archive', 'collection', 'report'].includes(row.scope) ||
				!['report', 'chapter'].includes(row.target) || !Number.isSafeInteger(row.count) || row.count < 1)
				throw new Error('Invalid search total');
			const group = `${row.scope}:${row.target}`;
			if (groups.has(group)) throw new Error('Duplicate search total');
			groups.add(group);
		}
	}
	const views = data.searchViews;
	if (views !== undefined) {
		if (!views || !isDay(views.startDate) || views.startDate < data.startDate ||
			views.startDate > data.endDate || !Array.isArray(views.rows)) throw new Error('Invalid search views');
		const scopes = new Set<string>();
		for (const row of views.rows) {
			if (!row || !['archive', 'collection', 'report'].includes(row.scope) || scopes.has(row.scope) ||
				!Number.isSafeInteger(row.count) || row.count < 1) throw new Error('Invalid search view count');
			scopes.add(row.scope);
		}
	}
	const quality = data.searchQuality;
	if (quality !== undefined) {
		if (!quality || !isDay(quality.startDate) || quality.startDate < data.startDate ||
			quality.startDate > data.endDate || !Array.isArray(quality.rows)) throw new Error('Invalid search quality totals');
		const scopes = new Set<string>();
		for (const row of quality.rows) {
			if (!row || !['archive', 'collection', 'report'].includes(row.scope) || scopes.has(row.scope) ||
				![row.shown, row.withTransition, row.empty, row.errors].every(count => Number.isSafeInteger(count) && count >= 0) ||
				row.withTransition > row.shown) throw new Error('Invalid search quality row');
			scopes.add(row.scope);
		}
	}
	return data;
}

export function parseReaderWeeks(value: unknown): ReaderWeeks {
	const weeks = value as ReaderWeeks;
	if (!weeks || !isDay(weeks.endDate) || [weeks.previous, weeks.latest].some(count =>
		count !== null && (!Number.isSafeInteger(count) || count < 0))) throw new Error('Invalid reader totals');
	const partial = weeks.partial;
	if (partial !== undefined && (!partial || weeks.latest !== null || !isDay(partial.startDate) || partial.startDate > weeks.endDate ||
		!Number.isSafeInteger(partial.count) || partial.count < 0)) throw new Error('Invalid partial reader totals');
	return weeks;
}

export async function loadMonthlyRecordingVisits(signal: AbortSignal): Promise<Map<string, number>> {
	const response = await fetch('/api/statistics', {
		cache: 'no-store', signal: AbortSignal.any([signal, AbortSignal.timeout(15000)])
	});
	if (!response.ok) throw new Error('Statistics unavailable');
	const snapshot = parseSnapshot(await response.json());
	const from = periodStart(snapshot.endDate, 30);
	return new Map(snapshot.rows.map(row => [row.slug, periodVisits(row, from, snapshot.endDate) ?? 0]));
}

export function periodStart(end: string, days: number): string {
	const date = new Date(`${end}T00:00:00Z`);
	date.setUTCDate(date.getUTCDate() - days + 1);
	return date.toISOString().slice(0, 10);
}

export function periodVisits(row: AnalyticsSnapshot['rows'][number] | undefined, from: string, to: string): number | null {
	if (!row) return null;
	return row.daily.filter((item) => item.day >= from && item.day <= to).reduce((sum, item) => sum + item.visits, 0);
}

export function compareOpeningWeeks(snapshot: AnalyticsSnapshot, slugs: ReadonlySet<string>) {
	const latestEnd = periodStart(snapshot.endDate, 2);
	const previousEnd = periodStart(latestEnd, 8);
	const previousStart = periodStart(previousEnd, 7);
	// Both the initialization day and the current day can be partial.
	if (previousStart <= snapshot.startDate) return null;
	const rows = snapshot.rows.filter(row => slugs.has(row.slug));
	const summarize = (from: string, to: string) => {
		const opens = rows.map(row => periodVisits(row, from, to) ?? 0);
		return { from, to, visits: opens.reduce((sum, n) => sum + n, 0), records: opens.filter(n => n > 0).length };
	};
	return { previous: summarize(previousStart, previousEnd), latest: summarize(periodStart(latestEnd, 7), latestEnd) };
}

export function csvCell(value: string | number): string {
	const text = String(value);
	// Spreadsheet applications must not execute report titles as formulas.
	return `"${(/^[=+@-]/.test(text) ? `'${text}` : text).replace(/"/g, '""')}"`;
}
