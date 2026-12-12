import {researchIndexFiles} from '../../scripts/search-enrichment/research-index.mjs';
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { accessTargetToken, collections } from '#lib/data/collections.ts';
import { hiddenTopicReportSlugs } from '#lib/catalog-visibility.js';
import { catalogReportSlugs, searchableReportSlugs } from '#lib/search-visibility.ts';
import { groupByReport, resetSearchIndex, searchScoped, whenSearchComplete } from '#lib/search-core.ts';
import type { SearchScope } from '#lib/search-types.ts';
import { searchHitKey } from './search-hit-key';
import cases from './search-quality-cases.json';

const historical = JSON.parse(readFileSync('scripts/test-fixtures/research/quality.json', 'utf8'));
const hiddenTopics = hiddenTopicReportSlugs(collections);
const published = new Set(collections.flatMap(c => c.items));
const activeCases = cases.filter(item => published.has(item.reportSlug) && !hiddenTopics.has(item.reportSlug));

// Actual build artifacts: same shards, loader, ranking and grouping as the UI.
// Run npm run test:search-quality to rebuild them before evaluation.
async function installIndex(files: Map<string, string>) {
	resetSearchIndex();
	vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
		const name = String(input).split('/').pop()!;
		const body = files.get(name);
		return new Response(body ?? '', { status: body === undefined ? 404 : 200 });
	}));
	await whenSearchComplete();
}
beforeAll(async () => installIndex(await researchIndexFiles(true)), 60000);

afterAll(() => { resetSearchIndex(); vi.unstubAllGlobals(); });

it('returns whole recordings for a topic in the archive recordings view', async () => {
	const scope: SearchScope = {
		kind: 'archive', label: 'Архив', reportSlugs: searchableReportSlugs([], 'all'), zones: ['reports']
	};
	const { hits, total } = await searchScoped('укол', [scope], 30, true);
	expect(total).toBeGreaterThan(0);
	expect(new Set(hits.map(hit => hit.reportSlug)).size).toBe(total);
	for (const hit of hits) {
		expect(hit.kind).toBe('report');
		expect(hit.href).toBe(`/reports/${hit.reportSlug}/`);
		expect(scope.reportSlugs).toContain(hit.reportSlug);
	}
});

it('prioritizes safety lectures and ignores a leading format request in recordings view', async () => {
	const scope: SearchScope = { kind: 'archive', label: 'Каталог', reportSlugs: catalogReportSlugs('main'), zones: ['reports'] };
	const search = (query: string) => searchScoped(query, [scope], 30, true);
	const safety = await search('техника безопасности на тренировке');
	expect(safety.hits.slice(0, 2).map(hit => hit.reportSlug).sort()).toEqual([
		'kurs-dlya-trenerov-noname-4-tehnika-bezopasnosti', 'trenerskiy-kurs-4-tekhnika-bezopasnosti'
	]);
	const plain = await search('уколу');
	expect(plain.total).toBeGreaterThan(0);
	expect((await search('лекции по уколу')).hits).toEqual(plain.hits);
});

it('evaluates the frozen question corpus across report, collection and archive', async () => {
 await installIndex(await researchIndexFiles());
 try {
	const visible = searchableReportSlugs([], 'all');
	const rows = [];
	const alternativeRaw = readFileSync('scripts/search-enrichment/quality-alternatives.json', 'utf8');
	expect(createHash('sha256').update(alternativeRaw).digest('hex')).toBe(readFileSync('scripts/search-enrichment/quality-alternatives.sha256','utf8').trim());
	const alternativeReview = JSON.parse(alternativeRaw);
	for (const item of activeCases) {
		const report = JSON.parse(readFileSync(`src/lib/data/reports/${item.reportSlug}.json`, 'utf8'));
		for (const evidence of item.evidence) {
			expect(createHash('sha256').update(JSON.stringify(historical[item.id].chapters)).digest('hex')).toBe(historical[item.id].sha256);
			expect(report.chapters[evidence.chapterIndex].title).toBe(evidence.title);
			expect(historical[item.id].chapters[evidence.chapterIndex].theses).toContain(evidence.quote);
		}
		const alternatives = alternativeReview.cases.find((q: any) => q.id === item.id)?.alternatives ?? [];
		for (const alternative of alternatives) {
			const sourceReport = JSON.parse(readFileSync(`src/lib/data/reports/${alternative.reportSlug}.json`, 'utf8'));
			const source = alternative.sourcePath.reduce((value: any, key: string | number) => value[key], sourceReport);
			expect(createHash('sha256').update(JSON.stringify(source)).digest('hex')).toBe(alternative.sourceHash);
			expect(source.definition).toBe(alternative.evidence);
		}
		expect(visible).toContain(item.reportSlug);
		const collection = collections.find(c => c.items.includes(item.reportSlug) && !c.access?.master)!;
		expect(collection).toBeDefined();
		const scopes: SearchScope[] = [
			{ kind: 'report', label: item.reportSlug, reportSlug: item.reportSlug },
			{ kind: 'collection', label: collection.slug, reportSlugs: collection.items.filter(s => visible.includes(s)) },
			{ kind: 'archive', label: 'public archive', reportSlugs: visible }
		];
		for (const scope of scopes) {
			const response = await searchScoped(item.query, [scope], 120);
			expect(response.pending).toBe(false);
			expect(response.hits.every(h => scope.kind === 'report'
				? h.reportSlug === scope.reportSlug : scope.reportSlugs.includes(h.reportSlug))).toBe(true);
			const groups = groupByReport(response.hits);
			const reportRank = groups.findIndex(g => g.reportSlug === item.reportSlug) + 1;
			const rawPassageRank = response.hits.findIndex(h => h.reportSlug === item.reportSlug
				&& h.chapterIndex !== undefined && item.chapters.includes(h.chapterIndex)) + 1;
			// Rank the same distinct destinations shown by the UI, retaining the raw
			// rank for diagnosis. Repeated theses must not consume visible positions.
			const seen = new Set<string>();
			const visibleHits = response.hits.filter(h => {
				const key = searchHitKey(h); if (seen.has(key)) return false; seen.add(key); return true;
			});
			const passageRank = visibleHits.findIndex(h => h.reportSlug === item.reportSlug
				&& h.chapterIndex !== undefined && item.chapters.includes(h.chapterIndex)) + 1;
			const sourceRank = visibleHits.findIndex(h =>
				(h.reportSlug === item.reportSlug && h.chapterIndex !== undefined && item.chapters.includes(h.chapterIndex)) ||
				alternatives.some((a: any) => a.grade === 3 && h.reportSlug === a.reportSlug && h.kind === a.kind && h.title === a.title)) + 1;
			rows.push({ id: item.id, query: item.query, scope: scope.kind, scopeLabel: scope.label,
				matchKind: response.matchKind, reportRank, passageRank, rawPassageRank, sourceRank,
				top: visibleHits.slice(0, 5).map(h => ({ slug: h.reportSlug, chapter: h.chapterIndex, title: h.title, start: h.start })) });
		}
	}
	const metrics = scopesMetrics(rows);
	console.log(JSON.stringify(metrics, null, 2));
	if (process.env.SEARCH_EVAL_OUTPUT) writeFileSync(process.env.SEARCH_EVAL_OUTPUT, JSON.stringify({ metrics, rows }, null, 2) + '\n');
	expect(rows).toHaveLength(activeCases.length * 3);
	// Incomplete relevance judgments: these questions remain visible in the
	// report, but are not a license to regress any currently successful case.
	const knownMisses = new Set(['q11:collection', 'q11:archive']);
	for (const row of rows) {
		if (knownMisses.has(`${row.id}:${row.scope}`)) continue;
		expect(row.sourceRank, `${row.id} ${row.scope}: ${row.query}`).toBeGreaterThan(0);
		expect(row.sourceRank, `${row.id} ${row.scope}: ${row.query}`).toBeLessThanOrEqual(5);
	}
	for (const [index, floor] of [24, 23, 21].entries()) {
		// The historical corpus also contains eight questions from unpublished topics.
		// Retain the same allowed misses for the remaining HEMA questions.
		expect(metrics[index].reportHit3).toBeGreaterThanOrEqual(floor - (cases.length - activeCases.length));
	}
 } finally { await installIndex(await researchIndexFiles(true)); }
}, 120000);

it('returns no results for unpublished topics even when their report is explicitly requested', async () => {
	for (const item of cases.filter(item => !published.has(item.reportSlug) || hiddenTopics.has(item.reportSlug))) {
		const response = await searchScoped(item.query, [{
			kind: 'report', label: item.reportSlug, reportSlug: item.reportSlug
		}], 30);
		expect(response.hits, item.id).toEqual([]);
	}
});

function scopesMetrics(rows: { scope: string; reportRank: number; passageRank: number; sourceRank: number }[]) {
	return ['report', 'collection', 'archive'].map(scope => {
		const subset = rows.filter(r => r.scope === scope);
		return { scope, questions: subset.length,
			reportHit3: subset.filter(r => r.reportRank > 0 && r.reportRank <= 3).length,
			passageHit5: subset.filter(r => r.passageRank > 0 && r.passageRank <= 5).length,
			reviewedSourceHit5: subset.filter(r => r.sourceRank > 0 && r.sourceRank <= 5).length,
			passageMRR: Number((subset.reduce((sum, r) => sum + (r.passageRank ? 1 / r.passageRank : 0), 0) / subset.length).toFixed(3)) };
	});
}

it('keeps opposite attack conditions distinct and rejects an unsupported two-word topic', async () => {
	const camp = collections.find(c => c.slug === 'noname')!;
	const scope: SearchScope = {kind: 'archive', label: 'Archive', reportSlugs: searchableReportSlugs([accessTargetToken(camp.access!.master!)], 'all')};
	for (const condition of ['без подготовки', 'с подготовкой']) {
		const result = await searchScoped('атака ' + condition, [scope]);
		expect(result.hits.length).toBeGreaterThan(0);
		const hit = result.hits[0];
		expect(hit.title + ' ' + hit.snippet).toContain(condition);
	}
	expect((await searchScoped('квантовая телепортация', [scope])).hits).toEqual([]);
});
it('finds an explicit testing interval in a club progress question', async () => {
	const scope: SearchScope = { kind: 'report', reportSlug: 'retention-club', label: 'Клуб' };
	for (const question of ['Как часто проверяют прогресс учеников в клубе?', 'Какой интервал между проверками уровня в клубе?']) {
		const { hits } = await searchScoped(question, [scope], 3);
		expect(hits[0]?.title).toBe('Ежемесячное тестирование');
		expect(hits[0]?.snippet).toContain('мезоцикла');
	}
	const { hits } = await searchScoped('Как часто проверяют прогресс учеников 96318?', [scope], 3);
	expect(hits).toEqual([]);
});

it('requires evidence for the object of a how-to question even when the leading verb is indexed', async () => {
	const scope: SearchScope = { kind: 'archive', reportSlugs: searchableReportSlugs([], 'all'), label: 'Архив' };
	const { hits } = await searchScoped('Как настроить флюмбор зилток варлум?', [scope]);
	expect(hits).toHaveLength(0);
});

it('keeps a warm-up question on joint pain even with an unrelated modifier', async () => {
	const scope: SearchScope = { kind: 'report', reportSlug: 'fehtovat-dolgo-ne-travmirovatsya', label: 'Запись' };
	const result = await searchScoped('Почему обычная разминка не снимает суставную боль?', [scope]);
	expect(result.hits.slice(0, 3).map(hit => hit.title)).toContain('Разогрев ≠ лечение');
});
