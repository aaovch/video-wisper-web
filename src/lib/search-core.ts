import { evidenceCount, questionEvidence } from './search-question-evidence';
import { searchSnippet } from '$lib/search-snippet';
import MiniSearch, { type AsPlainObject, type SearchOptions, type SearchResult } from 'minisearch';
import type {
	SearchHitKind,
	SearchMatchKind,
	SearchResponse,
	SearchScope,
	SearchZone
} from '$lib/search-types';
import { stemRu } from '$lib/stem-ru';
import { STOP_WORDS, normalizeSearchText as norm, searchWords as queryWords, hasSearchQuery } from './search-tokenizer.js';
import { searchIndexOptions as miniSearchOptions } from './search-index-schema.js';
import { getReportSummary } from '$lib/data/report-meta';
import { exerciseAnchor } from '$lib/report-materials';
import { techniqueAliases, normalizeTechnique, requiredSourcePhrases, matchesSourcePhrases } from '$lib/search-techniques';
import { orderSearchPassages } from '$lib/search-passage-order';
import { uniqueSearchHits } from '$lib/search-hit-key';
import { weaponMatchMultiplier } from '$lib/search-weapon-match';
import { loadSearchAsset, resetSearchTransport } from './search-transport';
import { unpackSearchIndex, SEARCH_INDEX_MEDIA_TYPE } from './search-index-codec.js';
import type { SearchReportMetadata } from './search-worker-protocol';

// Supplied by the browser bridge. Keeping the engine free of $app imports
// also keeps SvelteKit's window-based runtime out of the worker bundle.
let base = '';
export function configureSearchBase(value: string): void { base = value; }
let workerReports: Map<string, SearchReportMetadata> | undefined;
export function configureSearchReportMetadata(reports: SearchReportMetadata[] | undefined): void {
	workerReports = reports ? new Map(reports.map(report => [report.slug, report])) : undefined;
}
const reportMetadata = (slug: string) => workerReports?.get(slug) ?? getReportSummary(slug);

export type {
	SearchHitKind,
	SearchMatchKind,
	SearchResultKind,
	SearchScope,
	SearchResponse,
	SearchZone,
	SearchHit,
	ReportGroup,
	ChapterGroup
} from '$lib/search-types';
export { groupByReport, groupByChapter } from '$lib/search-group';

interface IndexedDoc {
	id: string | number;
	kind: SearchHitKind;
	/** Не хранится в индексе v3 — вычисляется из kind (фолбэк для старых фикстур). */
	zone?: SearchZone;
	materialKind?: 'exercise' | 'note' | 'glossary' | 'visual' | 'focus';
	reportSlug: string;
	/** Не хранится в индексе v3 — берётся из report-meta. */
	reportTitle?: string;
	chapterIndex?: number;
	start?: number;
	/** Хранится только у material-документов; остальным вычисляется. */
	title?: string;
	text: string;
	/** Не хранится в индексе v3 — вычисляется из kind + slug + chapterIndex. */
	href?: string;
	field_title: string;
	field_body: string;
	field_tags: string;
	reasonTags?: string;
	signalTerms?: string;
}

const ZONE_BY_KIND: Record<SearchHitKind, SearchZone> = {
	report: 'reports',
	overview: 'theses',
	chapter: 'chapters',
	thesis: 'theses',
	transcript: 'transcript',
	material: 'additional'
};

function docZone(doc: IndexedDoc): SearchZone {
	return doc.zone ?? ZONE_BY_KIND[doc.kind] ?? 'reports';
}

function docReportTitle(doc: IndexedDoc): string {
	return doc.reportTitle ?? reportMetadata(doc.reportSlug)?.title ?? doc.reportSlug;
}

function docTitle(doc: IndexedDoc): string {
	if (doc.title !== undefined) return doc.title;
	if (doc.kind === 'overview') return 'Кратко о видео';
	if (doc.kind === 'chapter' || doc.kind === 'thesis' || doc.kind === 'transcript') {
		const chapterTitle =
			doc.chapterIndex !== undefined
				? chapterTitles?.[doc.reportSlug]?.[doc.chapterIndex]
				: undefined;
		return chapterTitle ?? docReportTitle(doc);
	}
	return docReportTitle(doc);
}

function docHref(doc: IndexedDoc): string {
	if (doc.href !== undefined) return doc.href;
	const baseHref = `/reports/${doc.reportSlug}/`;
	switch (doc.kind) {
		case 'report':
			return baseHref;
		case 'overview':
			return `${baseHref}#overview-title`;
		case 'material':
			return doc.materialKind === 'exercise' && doc.start !== undefined
				? `${baseHref}#${exerciseAnchor(doc.start)}`
				: `${baseHref}#additional-title`;
		default:
			return `${baseHref}#ch-${(doc.chapterIndex ?? 0) + 1}`;
	}
}

interface ParsedQuery {
	raw: string;
	words: string[];
	meaningfulWords: string[];
	stems: string[];
}

const QUESTION_STEMS = new Set(['почему', 'зачем'].map(stemRu));

function parseQuery(query: string): ParsedQuery {
	const raw = norm(query);
	const words = queryWords(raw);
	const meaningfulWords = words.filter((word) => !STOP_WORDS.has(word));
	const effectiveWords = meaningfulWords.length ? meaningfulWords : words;
	return {
		raw,
		words,
		meaningfulWords: effectiveWords,
		stems: [...new Set(effectiveWords.map((word) => stemRu(word)))]
	};
}

/**
 * Индекс порезан на два шарда (см. scripts/build-search-index.mjs):
 * лёгкое ядро (отчёты/главы/тезисы/материалы) грузится и парсится мгновенно,
 * тяжёлые transcript-окна догружаются фоном. Поиск работает сразу по ядру,
 * а по готовности транскриптов компоненты дозапускают запрос (`pending`).
 */
let coreMini: MiniSearch<IndexedDoc> | null = null;
let corePromise: Promise<MiniSearch<IndexedDoc>> | null = null;
let transcriptMini: MiniSearch<IndexedDoc> | null = null;
let transcriptPromise: Promise<void> | null = null;
/** Не ретраим упавший transcript-шард в рамках сессии — ядро продолжает работать. */
let transcriptFailed = false;
/** slug → заголовки глав; лежит рядом с индексом, не в eager-бандле. */
let chapterTitles: Record<string, string[]> | null = null;

/** Необязательная карта заголовков: при сбое выдача откатится к названию отчёта. */
async function loadChapterTitles(): Promise<void> {
	if (chapterTitles) return;
	try {
		const compact = await loadSearchAsset(base, 'titles');
		if (compact) { chapterTitles = compact as Record<string, string[]>; return; }
		const response = await fetch(`${base}/search/chapter-titles.json`);
		if (!response.ok) return;
		const parsed: unknown = await response.json();
		if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
			chapterTitles = parsed as Record<string, string[]>;
		}
	} catch {
		/* карта опциональна */
	}
}

async function fetchShard(file: string): Promise<MiniSearch<IndexedDoc>> {
	const compact = await loadSearchAsset(base, file === 'index-core.json' ? 'core' : 'transcripts');
	if (compact) {
		try { return await MiniSearch.loadJSAsync<IndexedDoc>(compact as AsPlainObject, miniSearchOptions); }
		catch { /* A mixed/corrupt deployment can still use the original shard. */ }
	}
	let response = await fetch(`${base}/search/${file}`, { headers: { Accept: `${SEARCH_INDEX_MEDIA_TYPE}, application/json` } });
	if (!response.ok) throw new Error(`Search index HTTP ${response.status}`);
	let index: MiniSearch<IndexedDoc>;
	if (response.headers.get('Content-Type')?.includes(SEARCH_INDEX_MEDIA_TYPE)) {
		try {
			index = await MiniSearch.loadJSAsync<IndexedDoc>(unpackSearchIndex(await response.json()) as AsPlainObject, miniSearchOptions);
		} catch {
			response = await fetch(`${base}/search/${file}`, { headers: { Accept: 'application/json' } });
			if (!response.ok) throw new Error(`Search index HTTP ${response.status}`);
			index = await MiniSearch.loadJSONAsync<IndexedDoc>(await response.text(), miniSearchOptions);
		}
	} else index = await MiniSearch.loadJSONAsync<IndexedDoc>(await response.text(), miniSearchOptions);
	if (response.headers.get('X-Archive-Search-Extras') === '1') {
		const extras = await fetch(`${base}/search/${file.replace('index-', 'extra-')}`);
		if (!extras.ok) throw new Error(`Search documents HTTP ${extras.status}`);
		for (const recording of await extras.json()) {
			for (const doc of recording) {
				const previewId = `preview:${doc.reportSlug}`;
				if (doc.id !== previewId && index.has(previewId)) index.discard(previewId);
			}
			await index.addAllAsync(recording);
		}
	}
	return index;
}

function loadCore(): Promise<MiniSearch<IndexedDoc>> {
	if (coreMini) return Promise.resolve(coreMini);
	if (!corePromise) {
		const titlesReady = loadChapterTitles();
		corePromise = fetchShard('index-core.json')
			.then(async (loaded) => {
				await titlesReady;
				coreMini = loaded;
				return loaded;
			})
			.catch((error) => {
				corePromise = null;
				throw error;
			});
	}
	return corePromise;
}

/** Фоновая догрузка transcript-шарда; ошибок наружу не отдаёт. */
function loadTranscripts(): Promise<void> {
	if (transcriptMini || transcriptFailed) return Promise.resolve();
	if (!transcriptPromise) {
		transcriptPromise = fetchShard('index-transcripts.json')
			.then((loaded) => {
				transcriptMini = loaded;
			})
			.catch(() => {
				transcriptFailed = true;
			});
	}
	return transcriptPromise;
}

/** Транскрипты ещё в пути — выдача может пополниться, стоит повторить запрос. */
function transcriptsPending(): boolean {
	return !transcriptMini && !transcriptFailed;
}

/** Резолвится, когда transcript-шард догрузился (или окончательно упал). */
export function whenSearchComplete(retryFailed = false): Promise<void> {
	if (retryFailed && transcriptFailed) {
		transcriptFailed = false;
		transcriptPromise = null;
	}
	return loadTranscripts();
}

/** Ищет по всем готовым шардам; id глобально уникальны, дедуп — на случай тестовых фикстур. */
function searchShards(query: string, options: SearchOptions): SearchResult[] {
	if (!coreMini) return [];
	const results = coreMini.search(query, options);
	if (!transcriptMini) return results;
	const seen = new Set(results.map((result) => String(result.id)));
	for (const result of transcriptMini.search(query, options)) {
		if (!seen.has(String(result.id))) results.push(result);
	}
	return results;
}

function suggestShards(query: string, options: SearchOptions): string | undefined {
	if (!coreMini) return undefined;
	const suggestions = [
		...coreMini.autoSuggest(query, options),
		...(transcriptMini?.autoSuggest(query, options) ?? [])
	].sort((a, b) => b.score - a.score);
	return suggestions[0]?.suggestion;
}

function matchReason(
	result: SearchResult,
	doc: IndexedDoc,
	parsed: ParsedQuery,
	matchMode: SearchMatchKind
): { labels: string[]; kind: 'tag' | 'semantic' | 'correction' } | undefined {
	const visibleText = norm(`${docReportTitle(doc)} ${docTitle(doc)} ${doc.text}`);
	const visibleStems = new Set(queryWords(visibleText).map(stemRu));
	if (parsed.stems.some((stem) => visibleStems.has(stem))) return undefined;
	const tagText = norm(doc.reasonTags ?? '');
	const tagMatches = parsed.meaningfulWords.filter((word) => tagText.includes(word)).slice(0, 3);
	if (tagMatches.length) return { labels: tagMatches, kind: 'tag' };
	if (matchMode === 'correction') {
		const labels = [...new Set(result.terms.map((term) => norm(term)).filter(Boolean))].slice(0, 3);
		return labels.length ? { labels, kind: 'correction' } : undefined;
	}
	if (matchMode !== 'semantic') return undefined;

	const matchedStems = new Set(result.terms.map((term) => stemRu(norm(term))));
	const queryStems = new Set(parsed.stems);
	const canonicalByStem = new Map<string, string>();
	for (const concept of semanticConcepts) {
		if (!matchesConcept(concept, queryStems)) continue;
		for (const phrase of concept) {
			for (const word of queryWords(phrase)) {
				const stem = stemRu(word);
				if (!canonicalByStem.has(stem)) canonicalByStem.set(stem, word);
			}
		}
	}

	const labels: string[] = [];
	const usedStems = new Set<string>();
	for (const word of queryWords(`${docTitle(doc)} ${doc.text}`)) {
		if (STOP_WORDS.has(word)) continue;
		const stem = stemRu(word);
		if (!matchedStems.has(stem) || usedStems.has(stem)) continue;
		usedStems.add(stem);
		labels.push(canonicalByStem.get(stem) ?? word);
		if (labels.length >= 3) break;
	}
	return labels.length ? { labels, kind: 'semantic' } : undefined;
}

function toHit(
	result: SearchResult,
	parsed: ParsedQuery,
	matchMode: SearchMatchKind = 'exact'
): import('$lib/search-types').SearchHit {
	const doc = result as unknown as IndexedDoc;
	const reason = matchReason(result, doc, parsed, matchMode);
	return {
		kind: doc.kind,
		zone: docZone(doc),
		reportSlug: doc.reportSlug,
		reportTitle: docReportTitle(doc),
		chapterIndex: doc.chapterIndex,
		title: docTitle(doc),
		snippet: searchSnippet(doc.text, [...parsed.meaningfulWords, ...(reason?.labels ?? [])]),
		matchKind: matchMode,
		matchReason: reason?.labels,
		matchReasonKind: reason?.kind,
		href: docHref(doc),
		start: doc.start,
		score: result.score
	};
}

const assessmentTerms = ['оценка', 'оценить', 'оценивать', 'измерение', 'измеримый', 'эффективность', 'вклад'];
const competitionTerms = ['турнир', 'соревнование', 'соревновательный'];
const competitionStems = new Set(competitionTerms.map(stemRu));
const assessmentStems = new Set(assessmentTerms.map(stemRu));
const outcomeUncertainty = new Set(['случайный', 'колебание', 'искажение', 'фактор', 'заблуждение'].map(stemRu));
const assessmentEvidence = new Set([...assessmentTerms, 'приписывать', 'сравнивать', 'сравнение'].map(stemRu));
function matchesConcept(concept: string[], queryStems: Set<string>): boolean {
	return concept.some(phrase => queryWords(phrase).every(word => queryStems.has(stemRu(word))));
}

const semanticConcepts: string[][] = [
	['дистанция', 'мера', 'сближение', 'отход', 'дальний', 'ближний', 'дистанционный контроль'],
	['атака', 'наступление', 'вход', 'удар', 'укол', 'подготовка атаки', 'инициатива'],
	['защита', 'оборона', 'парад', 'парирование', 'ответ', 'контратака'],
	['темп', 'тайминг', 'ритм', 'момент', 'скорость действия'],
	['давление', 'прессинг', 'преследование', 'угроза', 'вытеснение'],
	['финт', 'обман', 'провокация', 'ложное действие', 'вызов реакции'],
	['работа ног', 'шаг', 'выпад', 'перемещение', 'маневр', 'шагистика'],
	['работа клинком', 'соединение', 'захват', 'связывание', 'контроль оружия'],
	['тренировка', 'упражнение', 'дрилл', 'практика', 'задание'],
	assessmentTerms,
	competitionTerms,
	['успех', 'успешный', 'победа'],
	['тренер', 'методика', 'обучение', 'группа', 'обратная связь', 'исправление ошибки'],
	['тактика', 'решение', 'намерение', 'выбор действия', 'план боя'],
	['сила', 'офп', 'подготовка', 'мощность', 'скорость', 'выносливость'],
	['травма', 'безопасность', 'восстановление', 'нагрузка', 'боль'],
	['длинный меч', 'лонгсворд', 'longsword'],
	['сабля', 'сабельный'],
	['рапира', 'укол', 'колющее оружие'],
	['катана', 'кендзюцу', 'японский меч']
];

function expandSemanticQuery(parsed: ParsedQuery): string[] {
	const expanded = new Set(parsed.meaningfulWords);
	const queryStems = new Set(parsed.stems);
	for (const concept of semanticConcepts) {
		if (matchesConcept(concept, queryStems)) {
			for (const term of concept) {
				if (queryWords(term).length === 1) expanded.add(term);
			}
		}
	}
	return [...expanded];
}

function rankKind(result: SearchResult): number {
	const kind = (result as unknown as IndexedDoc).kind;
	if (kind === 'chapter') return 1.28;
	if (kind === 'overview') return 1.2;
	if (kind === 'thesis') return 1.14;
	if (kind === 'material') return 1.02;
	if (kind === 'report') return 0.96;
	return 0.74;
}

function signalMultiplier(result: SearchResult, parsed: ParsedQuery, indexedCoverage = false): number {
	const doc = result as unknown as IndexedDoc;
	const title = norm(docTitle(doc));
	const body = norm(doc.text ?? '');
	const combined = `${title} ${body}`;
	const combinedStems = new Set(queryWords(combined).map(stemRu));
	// Only literal query stems from indexed chapter fields count here. Fuzzy
	// expansions and generated wording must not become exact source quotations.
	if (indexedCoverage && doc.signalTerms) for (const term of doc.signalTerms.split(' ')) combinedStems.add(term);
	// Question words help retrieve explanations but are not evidence that a
	// passage covers the subject of a question ("Почему ...", "Зачем ...").
	const subjectStems = parsed.stems.filter(stem => !QUESTION_STEMS.has(stem));
	const coverageStems = subjectStems.length ? subjectStems : parsed.stems;
	const coverage = coverageStems.length
		? coverageStems.filter((stem) => combinedStems.has(stem)).length / coverageStems.length
		: 0;
	let multiplier = 0.58 + coverage * 0.8;
	// The recording title supplies context for a short chapter excerpt.
	// Count it only when the passage itself already matches the question.
	if (indexedCoverage && doc.chapterIndex != null && coverage > 0) {
		const contextStems = new Set(queryWords(norm(docReportTitle(doc))).map(stemRu));
		const contextualMatches = coverageStems.filter(stem => !combinedStems.has(stem) && contextStems.has(stem)).length;
		multiplier += contextualMatches / coverageStems.length * 0.8;
	}
	// For an evaluation question, reward passages discussing measurement itself.
	// A mention of the person or event alone is weak evidence of an answer.
	if (indexedCoverage && parsed.stems.length >= 3 && parsed.stems.some(term => assessmentStems.has(term))) {
		const excerpt = doc.kind === 'transcript' ? searchSnippet(doc.text, parsed.meaningfulWords) : doc.text;
		const evidence = queryWords(title + ' ' + norm(excerpt ?? '')).map(stemRu);
		const assessmentMatches = new Set(evidence.filter(term => assessmentEvidence.has(term)));
		if (parsed.stems.some(term => competitionStems.has(term))) {
			const eventPresent = evidence.some(term => competitionStems.has(term));
			if (assessmentMatches.size && eventPresent) {
				// Inference from event results needs evidence about attribution.
				multiplier *= evidence.some(term => outcomeUncertainty.has(term)) ? 6 : 1.8;
			}
			else if (!eventPresent && parsed.stems.includes(stemRu('тренер')) && !evidence.includes(stemRu('тренер'))) multiplier *= 0.22;
		}
		multiplier *= assessmentMatches.size ? 1.5 + Math.min(assessmentMatches.size, 2) * 0.75 : 0.65;
	}
	if (parsed.raw.length >= 4 && combined.includes(parsed.raw)) multiplier += 0.75;
	if (title === parsed.raw) multiplier += 0.7;
	else if (title.startsWith(parsed.raw)) multiplier += 0.42;
	else if (parsed.stems.every((stem) => queryWords(title).map(stemRu).includes(stem))) multiplier += 0.24;
	if (parsed.stems.length > 1 && coverage < 0.5) multiplier *= 0.72;
	return multiplier * rankKind(result) * (indexedCoverage
		? weaponMatchMultiplier(parsed.raw, `${docReportTitle(doc)} ${reportMetadata(doc.reportSlug)?.tags?.join(' ') ?? ''}`)
		: 1);
}

const adaptiveFuzzy: SearchOptions['fuzzy'] = (term) => {
	if (/^\d+$/.test(term)) return false;
	if (term.length >= 8) return 0.2;
	if (term.length >= 6) return 0.16;
	if (term.length >= 5) return 0.12;
	if (term.length === 4) return 0.25;
	return false;
};

function oneLetterApart(a: string, b: string): boolean {
	if (Math.abs(a.length - b.length) > 1) return false;
	let i = 0;
	while (i < a.length && a[i] === b[i]) i++;
	if (a.length === b.length) return a.slice(i + 1) === b.slice(i + 1);
	return a.length > b.length ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1);
}

const adaptivePrefix: SearchOptions['prefix'] = (term, index, terms) =>
	index === terms.length - 1 && term.length >= 3 && !/^\d+$/.test(term);

function mergeResults(target: Map<string, SearchResult>, results: SearchResult[], weight: number) {
	for (const result of results) {
		const id = String(result.id);
		const weightedScore = result.score * weight;
		const previous = target.get(id);
		if (!previous) target.set(id, { ...result, score: weightedScore });
		else target.set(id, { ...result, score: Math.max(previous.score, weightedScore) + Math.min(previous.score, weightedScore) * 0.22 });
	}
}

/** Order complete, distinct candidates; pagination happens after counting. */
function diversify(results: import('$lib/search-types').SearchHit[], limit: number, insideSingleReport: boolean): import('$lib/search-types').SearchHit[] {
	const selected: import('$lib/search-types').SearchHit[] = [];
	const deferred: import('$lib/search-types').SearchHit[] = [];
	const chapterCounts = new Map<string, number>();
	const reportCounts = new Map<string, number>();

	for (const result of results) {
		const doc = result;
		const chapterKey = `${doc.reportSlug}:${doc.chapterIndex ?? doc.kind}`;
		const chapterCount = chapterCounts.get(chapterKey) ?? 0;
		const reportCount = reportCounts.get(doc.reportSlug) ?? 0;
		const chapterCap = insideSingleReport ? 4 : 2;
		const reportCap = insideSingleReport ? limit : Math.max(5, Math.ceil(limit / 5));
		if (chapterCount >= chapterCap || reportCount >= reportCap) {
			deferred.push(result);
			continue;
		}
		selected.push(result);
		chapterCounts.set(chapterKey, chapterCount + 1);
		reportCounts.set(doc.reportSlug, reportCount + 1);
	}
	return [...selected, ...deferred];
}

interface TieredSearchResult {
	hits: import('$lib/search-types').SearchHit[];
	matchKind: import('$lib/search-types').SearchResultKind;
	correctedQuery?: string;
}

function rankedHits(
	results: SearchResult[],
	parsed: ParsedQuery,
	matchKind: SearchMatchKind,
	limit: number,
	insideSingleReport: boolean,
	weight = 1
): import('$lib/search-types').SearchHit[] {
	const ranked = results
		.map((result) => ({ ...result, score: result.score * weight * signalMultiplier(result, parsed, matchKind === 'semantic') }))
		.sort((a, b) => b.score - a.score);
	if (matchKind === 'semantic' && !insideSingleReport && parsed.stems.length >= 5) {
		// Independent passages in one recording can corroborate a long question.
		const support = new Map<string, Set<number>>();
		for (const result of ranked.slice(0, 12)) {
			const doc = result as unknown as IndexedDoc;
			if (doc.chapterIndex == null) continue;
			const chapters = support.get(doc.reportSlug) ?? new Set<number>();
			chapters.add(doc.chapterIndex);
			support.set(doc.reportSlug, chapters);
		}
		const leaders = [...support].sort((a,b) => b[1].size - a[1].size);
		const leader = leaders[0];
		const topTerms = ranked[0]?.queryTerms ?? [];
		const expansionLed = topTerms.filter(term => !parsed.stems.includes(term)).length > topTerms.length / 2;
		const requiredSupport = expansionLed ? 3 : 4;
		if (leader && leader[1].size >= requiredSupport && leader[1].size >= 2 * (leaders[1]?.[1].size ?? 0)) {
			for (const result of ranked) {
				if ((result as unknown as IndexedDoc).reportSlug === leader[0]) result.score *= 1.6;
			}
			ranked.sort((a,b) => b.score - a.score);
		}
	}
	const candidates = ranked.map(result => toHit(result, parsed, matchKind));
	const rule = matchKind === 'semantic' && questionEvidence(parsed.raw);
	if (rule) {
		// Inspect before destination deduplication: a chapter summary and its
		// transcript can point to the same place but show different evidence.
		const confirmed = candidates.filter(hit => evidenceCount(rule, norm(hit.title + ' ' + hit.snippet)) === rule.evidence.length);
		if (confirmed.length) {
			return diversify(uniqueSearchHits(orderSearchPassages(confirmed, 'semantic')), limit, insideSingleReport);
		}
	}
	const hits = diversify(uniqueSearchHits(candidates), limit, insideSingleReport);
	return import.meta.env.VITE_SEARCH_PASSAGES_FIRST === '0' ? hits : orderSearchPassages(hits, matchKind);
}

async function executeTieredSearch(
	query: string,
	limit: number,
	filter: ((result: SearchResult) => boolean) | undefined,
	insideSingleReport: boolean
): Promise<TieredSearchResult> {
	const parsed = parseQuery(query);
	if (!hasSearchQuery(parsed.raw) || !parsed.meaningfulWords.length) return { hits: [], matchKind: 'empty' };
	await loadCore();
	void loadTranscripts();
	const directQuery = parsed.meaningfulWords.join(' ');
	const requiredPhrases = requiredSourcePhrases(query);
	const requiredNumbers = import.meta.env.VITE_SEARCH_NUMERIC_EVIDENCE !== '0'
		? parsed.stems.filter(term => /^\d+$/.test(term)) : [];
	// Generated metadata helps recall only. It must never turn a synthetic
	// question into an "exact" quotation or affect spelling suggestions.
	const baseOptions = { fields: ['field_title', 'field_body', 'field_tags'],
		boost: { field_title: 4.2, field_tags: 1.55, field_context: 0.65, field_questions: 0.8 },
		filter: (result: SearchResult) => (!filter || filter(result)) &&
			matchesSourcePhrases([docTitle(result as unknown as IndexedDoc), (result as unknown as IndexedDoc).text ?? ''], requiredPhrases) &&
			requiredNumbers.every(term => result.terms.includes(term)) };
	const named = new Map<string, SearchResult>();
	if (import.meta.env.VITE_SEARCH_TECHNIQUE_ALIASES !== '0') {
		for (const alias of techniqueAliases(query)) {
			const hits = searchShards(alias, { ...baseOptions, combineWith: 'AND', fuzzy: false, prefix: false })
				.filter(result => {
					const doc = result as unknown as IndexedDoc;
					return [docTitle(doc), doc.text ?? ''].some(text =>
						` ${normalizeTechnique(text)} `.includes(` ${alias} `));
				});
			// Multiple spellings of one name do not stack ranking bonuses.
			for (const hit of hits) if (!named.has(String(hit.id)) || named.get(String(hit.id))!.score < hit.score) named.set(String(hit.id), hit);
		}
	}
	const appendNamedHits = (primary: import('$lib/search-types').SearchHit[]) => {
		if (!named.size) return primary;
		const aliases = rankedHits([...named.values()], parsed, 'semantic', limit, insideSingleReport);
		return uniqueSearchHits([...primary, ...aliases]);
	};

	const exact = searchShards(directQuery, {
		...baseOptions,
		combineWith: 'AND',
		fuzzy: false,
		prefix: false
	});
	if (exact.length) {
		// A catalog document aggregates the entire report. An AND match there
		// need not exist in any one passage; still surface passages from that report.
		const exactDocs = exact as unknown as IndexedDoc[];
		const summariesOnly = exactDocs.every(doc => doc.kind === 'report' || doc.kind === 'overview');
		if (!insideSingleReport && summariesOnly && exactDocs.some(doc => doc.kind === 'report')) {
			const slugs = new Set(exactDocs.filter(doc => doc.kind === 'report').map(doc => doc.reportSlug));
			const hasOverview = exactDocs.some(doc => doc.kind === 'overview');
			const passages = await executeTieredSearch(query, limit, result => {
				const doc = result as unknown as IndexedDoc;
				return (hasOverview ? doc.chapterIndex != null : doc.kind !== 'report') && slugs.has(doc.reportSlug) && (!filter || filter(result));
			}, true);
			return { hits: appendNamedHits([...rankedHits(exact, parsed, 'exact', limit, false, 2.05), ...passages.hits]), matchKind: 'exact' };
		}
		return { hits: appendNamedHits(rankedHits(exact, parsed, 'exact', limit, insideSingleReport, 2.05)), matchKind: 'exact' };
	}

	const prefix = searchShards(directQuery, {
		...baseOptions,
		combineWith: 'AND',
		fuzzy: false,
		prefix: adaptivePrefix
	});
	if (prefix.length) {
		return { hits: appendNamedHits(rankedHits(prefix, parsed, 'prefix', limit, insideSingleReport, 1.82)), matchKind: 'prefix' };
	}

	// A known alternative name is more reliable than an unrelated fuzzy typo.
	// Exact/prefix source matches above retain priority while reviewed aliases
	// follow direct matches without disappearing behind a page boundary.
	if (named.size) return { hits: rankedHits([...named.values()], parsed, 'semantic', limit, insideSingleReport), matchKind: 'semantic' };

	const correctionRanked = new Map<string, SearchResult>();
	// Long questions usually contain paraphrases, not a typo in every word.
	// Broad autoSuggest can replace their subject (e.g. immobilization -> mobilization).
	const suggestion = parsed.stems.length <= 3 ? suggestShards(directQuery, {
		...baseOptions,
		combineWith: 'AND',
		fuzzy: 0.34,
		prefix: false
	}) : undefined;
	let correctedQuery: string | undefined;
	if (suggestion && norm(suggestion) !== directQuery) {
		const corrected = searchShards(suggestion, {
			...baseOptions,
			combineWith: 'AND',
			fuzzy: false,
			prefix: false
		});
		if (corrected.length) {
			// MiniSearch suggests indexed stems and sometimes adds unrelated words.
			// Only offer a clickable correction recovered verbatim from a source.
			const tokens = queryWords(suggestion);
			if (tokens.length === 1 && parsed.words.length === 1) {
				const original = parsed.words[0];
				const words = corrected.slice(0, 12).flatMap(result => {
					const doc = result as unknown as IndexedDoc;
					return queryWords(docTitle(doc) + ' ' + (doc.text ?? ''));
				});
				correctedQuery = words.find(word => word !== original && stemRu(word) === tokens[0] &&
					oneLetterApart(original, word));
			}
			mergeResults(correctionRanked, corrected, 1.72);
		}
	}
	// Long-query correction results were discarded below. Avoid that expensive
	// fuzzy AND search entirely; long questions still use semantic fuzzy OR.
	if (parsed.stems.length <= 3) mergeResults(
		correctionRanked,
		searchShards(directQuery, {
			...baseOptions,
			combineWith: 'AND',
			fuzzy: adaptiveFuzzy,
			prefix: false
		}),
		1.35
	);
	if (correctionRanked.size && parsed.stems.length <= 3) {
		return {
			hits: rankedHits([...correctionRanked.values()], parsed, 'correction', limit, insideSingleReport),
			matchKind: 'correction',
			correctedQuery
		};
	}

	const semanticRanked = new Map<string, SearchResult>();
	// Long OR questions often share a broad topic with many chapter titles.
	// Keep a title preference, but let the passage's actual evidence compete.
	// Exact, prefix and short named-topic searches retain their original boosts.
	const semanticOptions = parsed.stems.length >= 5
		? { ...baseOptions, boost: { field_title: 2, field_tags: 1, field_context: 0.65, field_questions: 0.8 } }
		: baseOptions;
	const directSemantic = searchShards(directQuery, {
		...semanticOptions, fields: miniSearchOptions.fields, combineWith: 'OR', fuzzy: adaptiveFuzzy, prefix: false
	});
	// Experimental evidence gate: only original query matches count, never
	// synonyms introduced below. Exact numeric identifiers cannot be fuzzy.
	// A single approximate word is too weak to support a multiword question.
	// In “как + infinitive + object”, matching only the verb (e.g. “настроить”)
	// gives no evidence for the requested object. Keep other uses of the verb.
	const lead = parsed.meaningfulWords[0] ?? '';
	const actionStem = parsed.words[0] === 'как' && /(?:ть|ти|чь)(?:ся)?$/.test(lead) ? stemRu(lead) : undefined;
	const subjects = parsed.stems.filter(term => !QUESTION_STEMS.has(term) && term !== actionStem);
	if (subjects.length >= 3 && !questionEvidence(parsed.raw) && !directSemantic.some(result =>
		result.terms.some(term => subjects.includes(term)) || result.queryTerms.filter(term => subjects.includes(term)).length >= 2
	)) return { hits: [], matchKind: 'empty' };
	const evidenceFloor = Number(import.meta.env.VITE_SEARCH_EVIDENCE_FLOOR ?? '0');
	const numbers = parsed.stems.filter(term => /^\d+$/.test(term));
	if (evidenceFloor > 0) {
		const supported = directSemantic.some(result =>
			numbers.every(term => result.terms.includes(term)) &&
			new Set(result.queryTerms.filter(term => parsed.stems.includes(term))).size / parsed.stems.length >= evidenceFloor);
		if (!supported) return { hits: [], matchKind: 'empty' };
	}
	mergeResults(
		semanticRanked,
		directSemantic,
		parsed.stems.length > 1 ? 0.62 : 1
	);
	const evidence = questionEvidence(parsed.raw);
	const expandedTerms = [...new Set([...expandSemanticQuery(parsed), ...(evidence?.expand ?? [])])];
	if (expandedTerms.length > parsed.meaningfulWords.length) {
		mergeResults(
			semanticRanked,
			searchShards(expandedTerms.join(' '), {
				...semanticOptions,
				combineWith: 'OR',
				fuzzy: false,
				prefix: false
			}),
			0.26
		);
	}
	// Two-word topic queries need evidence for both terms in the same result.
	// Keep the separate correction and reviewed alias paths above.
	if (parsed.words.length === 2 && parsed.stems.length === 2 && expandedTerms.length === 2) {
		for (const [id, result] of semanticRanked) {
			if (!parsed.stems.every(term => result.queryTerms.includes(term))) semanticRanked.delete(id);
		}
	}
	if (semanticRanked.size) {
		// This is a relevance cutoff for related suggestions, independent of
		// pagination. Do not count the rest of a broad fuzzy-OR pool as matches.
		const candidateLimit = Number(import.meta.env.VITE_SEARCH_CANDIDATE_LIMIT) > 0
			? Math.min(120, Math.floor(Number(import.meta.env.VITE_SEARCH_CANDIDATE_LIMIT)))
			: insideSingleReport ? 8 : 16;
		return {
			hits: rankedHits(
				[...semanticRanked.values()],
				parsed,
				'semantic',
				candidateLimit,
				insideSingleReport
			).slice(0, candidateLimit),
			matchKind: 'semantic'
		};
	}

	return { hits: [], matchKind: 'empty' };
}

async function executeExactSearch(
	query: string,
	limit: number,
	filter: ((result: SearchResult) => boolean) | undefined,
	insideSingleReport: boolean
): Promise<import('$lib/search-types').SearchHit[]> {
	const parsed = parseQuery(query);
	if (parsed.raw.length < 2 || !parsed.meaningfulWords.length) return [];
	await loadCore();
	void loadTranscripts();
	const results = searchShards(parsed.meaningfulWords.join(' '), {
		fields: ['field_title', 'field_body', 'field_tags'],
		boost: { field_title: 4.2, field_tags: 1.55 },
		filter,
		combineWith: 'AND',
		fuzzy: false,
		prefix: false
	});
	const ranked = results
		.map((result) => ({ ...result, score: result.score * 2.05 * signalMultiplier(result, parsed) }))
		.sort((a, b) => b.score - a.score);
	return diversify(uniqueSearchHits(ranked.map(result => toHit(result, parsed))), limit, insideSingleReport).slice(0, limit);
}

/** Search the archive. `scopeSlugs` narrows the index to a collection or active facets. */
export async function searchReports(query: string, limit = 40, scopeSlugs?: string[]) {
	const scoped = scopeSlugs === undefined ? null : new Set(scopeSlugs);
	const filter = scoped
		? (result: SearchResult) => scoped.has((result as unknown as IndexedDoc).reportSlug)
		: undefined;
	return (await executeTieredSearch(query, limit, filter, false)).hits.slice(0, limit);
}

/** Strict lexical search without typo correction, prefix matching, or semantic expansion. */
export async function searchReportsExact(query: string, limit = 40, scopeSlugs?: string[]) {
	const scoped = scopeSlugs === undefined ? null : new Set(scopeSlugs);
	const filter = scoped
		? (result: SearchResult) => scoped.has((result as unknown as IndexedDoc).reportSlug)
		: undefined;
	return executeExactSearch(query, limit, filter, false);
}

/** Search inside one report, excluding the report-level catalog document. */
export async function searchReport(reportSlug: string, query: string, limit = 40) {
	return (await executeTieredSearch(
		query,
		limit,
		(result) => {
			const doc = result as unknown as IndexedDoc;
			return doc.reportSlug === reportSlug && docZone(doc) !== 'reports';
		},
		true
	)).hits.slice(0, limit);
}

/** Strict lexical search inside one report. */
export async function searchReportExact(reportSlug: string, query: string, limit = 40) {
	return executeExactSearch(
		query,
		limit,
		(result) => {
			const doc = result as unknown as IndexedDoc;
			return doc.reportSlug === reportSlug && docZone(doc) !== 'reports';
		},
		true
	);
}

function scopeFilter(scope: SearchScope): {
	filter: (result: SearchResult) => boolean;
	insideSingleReport: boolean;
} {
	const zones = scope.zones?.length ? new Set(scope.zones) : null;
	if (scope.kind === 'report') {
		return {
			filter: (result) => {
				const doc = result as unknown as IndexedDoc;
				const zone = docZone(doc);
				return doc.reportSlug === scope.reportSlug && zone !== 'reports' && (!zones || zones.has(zone));
			},
			insideSingleReport: true
		};
	}
	const slugs = new Set(scope.reportSlugs);
	return {
		filter: (result) => {
			const doc = result as unknown as IndexedDoc;
			return slugs.has(doc.reportSlug) && (!zones || zones.has(docZone(doc)));
		},
		insideSingleReport: false
	};
}

async function searchWholeRecordings(query: string, limit: number, filter: (result: SearchResult) => boolean) {
	// A leading format request ("лекции по …") describes the desired result, not its subject.
	const subject = query.replace(/^(?:лекци[яию]|семинар(?:ы)?)\s+(?:по|о|об|про)\s+(?=\S)/iu, '');
	const result = await executeTieredSearch(subject, limit, filter, false);
	const topic = subject.replace(/\s+на\s+тренировк(?:е|ах)[?.!]?$/iu, '');
	if (topic === subject) return result;

	// For a topic qualified by a training setting, also admit titles naming the
	// full topic. Keep the full-query candidates, including contextual matches.
	const parsed = parseQuery(topic);
	if (parsed.stems.length < 2) return result;
	const requiredPhrases = requiredSourcePhrases(subject);
	const titleMatches = searchShards(parsed.meaningfulWords.join(' '), {
		fields: ['field_title'], combineWith: 'AND', fuzzy: false, prefix: false,
		filter: hit => filter(hit) && matchesSourcePhrases([docTitle(hit as unknown as IndexedDoc)], requiredPhrases)
	});
	if (!titleMatches.length) return result;
	const titles = rankedHits(titleMatches, parsed, 'exact', limit, false);
	return { hits: uniqueSearchHits([...titles, ...result.hits]), matchKind: 'exact' as const };
}

/** Search ordered scopes, preferring exact or prefix matches in a broader scope over local fuzzy noise. */
export async function searchScoped(
	query: string,
	scopes: readonly SearchScope[],
	limit = 40,
	includeAll = false
): Promise<SearchResponse> {
	if (!scopes.length) throw new Error('searchScoped requires at least one scope');
	const normalizedQuery = query.trim();
	const requestedScope = scopes[0];
	// Фиксируем до поиска: если транскрипты догрузятся во время запроса,
	// лишний повтор вернёт тот же результат — это безопасно.
	const searchesTranscripts = scopes.some(scope => !scope.zones?.length || scope.zones.includes('transcript'));
	const pending = searchesTranscripts && transcriptsPending();
	const transcriptsFailed = searchesTranscripts && transcriptFailed;
	let requestedResult: TieredSearchResult | undefined;

	for (let index = 0; index < scopes.length; index += 1) {
		const scope = scopes[index];
		const { filter, insideSingleReport } = scopeFilter(scope);
		const recordingsOnly = scope.kind === 'archive' && scope.zones?.length === 1 && scope.zones[0] === 'reports';
		const result = recordingsOnly
			? await searchWholeRecordings(normalizedQuery, limit, filter)
			: await executeTieredSearch(normalizedQuery, limit, filter, insideSingleReport);
		if (index === 0) requestedResult = result;
		if ((result.matchKind === 'exact' || result.matchKind === 'prefix') && result.hits.length) {
			return {
				query: normalizedQuery,
				hits: includeAll ? result.hits : result.hits.slice(0, limit),
				total: result.hits.length,
				hasMore: !includeAll && result.hits.length > limit,
				matchKind: result.matchKind,
				requestedScope,
				resultScope: scope,
				fallback: index > 0,
				correctedQuery: result.correctedQuery,
				pending, transcriptsFailed
			};
		}
	}

	const result = requestedResult ?? { hits: [], matchKind: 'empty' as const };
	return {
		query: normalizedQuery,
		hits: includeAll ? result.hits : result.hits.slice(0, limit),
		total: result.hits.length,
		hasMore: !includeAll && result.hits.length > limit,
		matchKind: result.matchKind,
		requestedScope,
		resultScope: requestedScope,
		fallback: false,
		correctedQuery: result.correctedQuery,
		pending, transcriptsFailed
	};
}

/** Drop the cached index so a failed load can be retried and tests can provide a fresh fixture. */
export function resetSearchIndex(): void {
	coreMini = null;
	corePromise = null;
	transcriptMini = null;
	transcriptPromise = null;
	transcriptFailed = false;
	chapterTitles = null;
	resetSearchTransport();
}

/** Warm the prebuilt index on focus without blocking first paint. */
export function preloadSearchIndex(): void {
	// Focus/hover only warms the core. Transcript loading still starts for
	// every real query, preserving the complete search without speculative MBs.
	void loadCore().catch(() => undefined);
}



