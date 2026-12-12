import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { validateExercises } from './exercise-validation.mjs';
import { packageDigest, checkPackage } from '../server/submissions/audio-review.mjs';
import { checkAsrPackage } from '../server/submissions/asr-review.mjs';
import { materialPolicyIdentity } from '../server/submissions/report-format.mjs';
import { checkVisualPackage } from './visual-review.mjs';
import { canShareExistingPass, declaredSharedPass } from './access-baseline.mjs';

const root = process.cwd();
const reportsDir = join(root, 'src/lib/data/reports');
const transcriptsDir = join(root, 'src/lib/data/transcripts');
const collectionsPath = join(root, 'src/lib/data/collections.json');
// A server release may omit passwords after credentials move into SQLite. Permit
// that shape only when the candidate keeps the active release's access data
// byte-for-byte equivalent at the collection level.
const accessBaselinePath = process.env.HEMA_ACCESS_BASELINE ?? join(root, 'scripts/access-baseline.json');
const accessBaseline = accessBaselinePath && (process.env.HEMA_ACCESS_BASELINE !== undefined || existsSync(accessBaselinePath))
	? new Map(readJson(accessBaselinePath).map((collection) => [collection.slug, JSON.stringify(collection.access ?? null, (key, value) => key === 'password' ? undefined : value)]))
	: null;
const requested = process.argv.slice(2).find((arg) => arg !== '--json');
const jsonOutput = process.argv.includes('--json');
const errors = [];
const warnings = [];

function issue(list, code, message, details = {}) {
	list.push({ code, message, ...details });
}

function readJson(path) {
	return JSON.parse(readFileSync(path, 'utf8'));
}

const reportFiles = readdirSync(reportsDir).filter((name) => name.endsWith('.json')).sort();
const reports = new Map();
// Historical versions remain readable without claiming a listening review.
const legacyAudio = readJson(join(root, 'scripts/audio-review-legacy.json'));
const sources = new Map();
for (const file of reportFiles) {
	const report = readJson(join(reportsDir, file));
	const fileSlug = file.slice(0, -5);
	const selectedReport = requested && requested !== '--all' && requested === fileSlug;
	const strictProvenance = selectedReport || report.transcript_anchors_verified === true;
	reports.set(report.slug, report);
	if (report.slug !== fileSlug) issue(errors, 'REPORT_FILENAME_MISMATCH', `${file} содержит slug ${report.slug}`);
	if (!report.title?.trim() || !report.subtitle?.trim()) issue(errors, 'REPORT_TEXT_MISSING', `Нет title/subtitle: ${fileSlug}`);
	if (!report.source_stem?.trim()) issue(errors, 'SOURCE_STEM_MISSING', fileSlug);
	if (!Array.isArray(report.overview_theses) || report.overview_theses.length === 0) issue(errors, 'OVERVIEW_MISSING', `Нет overview_theses: ${fileSlug}`);
	if (report.long_summary !== undefined && !report.long_summary?.trim()) issue(errors, 'LONG_SUMMARY_INVALID', fileSlug);
	if (report.materials !== undefined && (!report.materials || typeof report.materials !== 'object' || Array.isArray(report.materials))) {
		issue(errors, 'MATERIALS_INVALID', fileSlug);
	} else if (report.materials) {
		for (const field of ['notes', 'exercises', 'glossary', 'visuals']) {
			if (report.materials[field] !== undefined && !Array.isArray(report.materials[field])) {
				issue(errors, 'MATERIALS_FIELD_INVALID', `${fileSlug}: ${field}`);
			}
		}
	}
	if (!Array.isArray(report.chapters) || report.chapters.length === 0) issue(errors, 'CHAPTERS_MISSING', `Нет chapters: ${fileSlug}`);
	let previousStart = -Infinity;
	for (const [index, chapter] of (report.chapters ?? []).entries()) {
		if (!Number.isFinite(chapter.start) || chapter.start <= previousStart) issue(errors, 'CHAPTER_ORDER_INVALID', `${fileSlug} chapter ${index}`);
		if (!chapter.title?.trim() || !chapter.summary?.trim() || !Array.isArray(chapter.theses)) issue(errors, 'CHAPTER_CONTENT_MISSING', `${fileSlug} chapter ${index}`);
		previousStart = chapter.start;
	}
	if (report.video?.provider && (report.video?.id || report.video?.src)) {
		const identity = report.video.provider === 'file' || report.video.provider === 'url'
			? report.video.src : report.video.id;
		if (report.video.provider === 'url' && !/^https:\/\//i.test(identity ?? ''))
			issue(errors, 'VIDEO_URL_INVALID', fileSlug);
		const key = `${report.video.provider}:${identity}`;
		const previous = sources.get(key);
		if (previous && previous !== fileSlug) issue(errors, 'DUPLICATE_VIDEO_SOURCE', `${key}: ${previous}, ${fileSlug}`);
		sources.set(key, fileSlug);
	}
	let exerciseSidecar;
	const checkAudio = !requested || requested === '--all' || selectedReport;
	const visualSource = report.source_kind === 'on_screen_text';
	if (checkAudio && visualSource) {
		try {
			checkVisualPackage(readJson(join(root, 'review/visual-reviews', file)), report, materialPolicyIdentity);
		} catch (error) { issue(errors, 'VISUAL_REVIEW_REQUIRED', fileSlug + ': ' + error.message); }
	}
	if (checkAudio && !visualSource && !report.has_transcript &&
		(report.video?.provider || Object.hasOwn(legacyAudio, fileSlug) ||
			report.note?.startsWith('Разметка по локальной расшифровке Whisper'))) {
		issue(errors, 'TRANSCRIPT_SIDECAR_MISSING', fileSlug);
	}
	if (report.has_transcript) {
		const transcriptPath = join(transcriptsDir, `${fileSlug}.json`);
		if (!existsSync(transcriptPath)) {
			issue(errors, 'TRANSCRIPT_SIDECAR_MISSING', fileSlug);
		} else {
			const sidecar = readJson(transcriptPath);
			if (checkAudio) {
				const audioReceipt = join(root, 'review/audio-reviews', file);
				const asrReceipt = join(root, 'review/asr-reviews', file);
				try {
					if (existsSync(audioReceipt) && existsSync(asrReceipt)) {
						throw Error('Для записи найдены два несовместимых результата проверки источника.');
					} else if (existsSync(audioReceipt)) checkPackage(readJson(audioReceipt), report, sidecar);
					else if (existsSync(asrReceipt)) checkAsrPackage(readJson(asrReceipt), report, sidecar, materialPolicyIdentity);
					else if (!legacyAudio[fileSlug]?.includes(packageDigest(report, sidecar))) {
						throw Error('Требуется проверка источника для этой версии отчёта и расшифровки.');
					}
				} catch (error) { issue(errors, 'AUDIO_REVIEW_REQUIRED', fileSlug + ': ' + error.message); }
			}
			exerciseSidecar = sidecar;
			if (!sidecar.transcript?.trim()) issue(errors, 'TRANSCRIPT_TEXT_MISSING', fileSlug);
			if ((sidecar.chapters?.length ?? 0) !== (report.chapters?.length ?? 0)) issue(errors, 'SIDECAR_CHAPTER_MISMATCH', fileSlug);
			for (const [index, chapter] of (report.chapters ?? []).entries()) {
				const sidecarChapter = sidecar.chapters?.[index];
				if (!sidecarChapter || sidecarChapter.start !== chapter.start) issue(errors, 'SIDECAR_START_MISMATCH', `${fileSlug} chapter ${index}`);
				if (strictProvenance && chapter.anchor) {
					const text = (sidecarChapter?.segments ?? []).find((segment) => segment.start === chapter.start)?.text ?? '';
					if (!text.includes(chapter.anchor)) issue(errors, 'ANCHOR_MISMATCH', `${fileSlug} chapter ${index}`);
				}
			}
		}
	}
	const exerciseIssues = validateExercises(report, exerciseSidecar);
	for (const message of exerciseIssues.errors) issue(errors, 'EXERCISE_INVALID', `${fileSlug}: ${message}`);
	for (const message of exerciseIssues.warnings) issue(warnings, 'EXERCISE_TIMECODE_REVIEW', `${fileSlug}: ${message}`);
}

let collections;
try {
	collections = readJson(collectionsPath);
} catch (error) {
	issue(errors, 'COLLECTIONS_PARSE_FAILED', error.message);
	collections = [];
}
const collectionSlugs = new Set();
const accessIds = new Map();
const groupRegistry = readJson(join(root, 'src/lib/data/catalog-groups.json'));
const groupIds = new Set();
for (const group of groupRegistry) {
	if (!group.id?.trim() || groupIds.has(group.id) || !group.title?.trim() || !group.label?.trim())
		issue(errors, 'CATALOG_GROUP_INVALID', group.id ?? 'missing ID');
	groupIds.add(group.id);
}
function validateCredential(credential, context, unchangedServerAccess = false, passCollection = null) {
	if (!credential?.id?.trim()) issue(errors, 'ACCESS_ID_INVALID', context);
	else {
		const previous = accessIds.get(credential.id);
		// A deployed SQLite grant can intentionally serve passes in several collections.
		// Preserve only existing cross-collection reuse: both complete access blocks must
		// match the active baseline. New duplicates, masters and changed grants still fail.
		const approvedPass = unchangedServerAccess || declaredSharedPass(passCollection, credential);
		const sharedExistingPass = canShareExistingPass(previous, credential, approvedPass, passCollection);
		if (previous && !sharedExistingPass) issue(errors, 'ACCESS_ID_DUPLICATE', credential.id);
		if (sharedExistingPass) previous.collections.add(passCollection);
		if (!previous) accessIds.set(credential.id, { passCollection, unchanged: approvedPass,
			version: credential.credentialVersion, password: credential.password, collections: new Set([passCollection]) });
	}
	if (!credential?.password?.trim() && !unchangedServerAccess) issue(errors, 'ACCESS_PASSWORD_INVALID', context);
	if (
		credential?.credentialVersion !== undefined &&
		(!Number.isInteger(credential.credentialVersion) || credential.credentialVersion < 1)
	) issue(errors, 'ACCESS_VERSION_INVALID', context);
}
for (const collection of collections) {
	const unchangedServerAccess = accessBaseline?.get(collection.slug) === JSON.stringify(collection.access ?? null, (key, value) => key === 'password' ? undefined : value);
	if (collectionSlugs.has(collection.slug)) issue(errors, 'COLLECTION_SLUG_DUPLICATE', collection.slug);
	collectionSlugs.add(collection.slug);
	const items = collection.items ?? [];
	if (collection.catalogGroup && !groupIds.has(collection.catalogGroup)) issue(errors, 'CATALOG_GROUP_MISSING', collection.slug);
	for (const [slug, facets] of Object.entries(collection.itemFacets ?? {})) {
		if (!items.includes(slug)) issue(errors, 'FACET_REPORT_OUTSIDE_COLLECTION', `${collection.slug}: ${slug}`);
		for (const [key, values] of Object.entries(facets)) {
			if (!['authors', 'places', 'weapons', 'clubs'].includes(key) || !Array.isArray(values) ||
				new Set(values).size !== values.length || values.some(value => !collection.facets?.[key]?.includes(value)))
				issue(errors, 'ITEM_FACETS_INVALID', `${collection.slug}: ${slug}: ${key}`);
		}
	}
	for (const key of ['authors', 'places', 'weapons', 'clubs']) {
		if ((collection.facets?.[key]?.length ?? 0) > 1) for (const slug of items) {
			if (!Array.isArray(collection.itemFacets?.[slug]?.[key]))
				issue(errors, 'ITEM_FACETS_MISSING', `${collection.slug}: ${slug}: ${key}`);
		}
	}
	if (new Set(items).size !== items.length) issue(errors, 'COLLECTION_ITEM_DUPLICATE', collection.slug);
	for (const slug of items) if (!reports.has(slug)) issue(errors, 'COLLECTION_REPORT_MISSING', `${collection.slug}: ${slug}`);
	if (collection.access?.master) validateCredential(collection.access.master, `${collection.slug}: master`, unchangedServerAccess);
	if (collection.protectedReports && !collection.access?.master)
		issue(errors, 'PROTECTED_REPORTS_MASTER_MISSING', collection.slug);
	for (const pass of collection.access?.passes ?? []) {
		validateCredential(pass, `${collection.slug}: ${pass?.id ?? 'pass'}`, unchangedServerAccess, collection.slug);
		if (!pass?.title?.trim()) issue(errors, 'ACCESS_PASS_TITLE_INVALID', `${collection.slug}: ${pass?.id ?? 'pass'}`);
		if (!Array.isArray(pass?.items) || pass.items.length === 0) issue(errors, 'ACCESS_PASS_ITEMS_EMPTY', `${collection.slug}: ${pass?.id ?? 'pass'}`);
		else {
			if (new Set(pass.items).size !== pass.items.length) issue(errors, 'ACCESS_PASS_ITEM_DUPLICATE', `${collection.slug}: ${pass.id}`);
			for (const slug of pass.items) if (!items.includes(slug)) issue(errors, 'ACCESS_PASS_ITEM_OUTSIDE_COLLECTION', `${collection.slug}: ${pass.id}: ${slug}`);
		}
	}
	if (collection.sections?.length) {
		const sectionItems = collection.sections.flatMap((section) => section.items ?? []);
		for (const slug of sectionItems) if (!items.includes(slug)) issue(errors, 'SECTION_ITEM_OUTSIDE_ROOT', `${collection.slug}: ${slug}`);
		for (const slug of items) if (!sectionItems.includes(slug)) issue(errors, 'SECTION_ITEM_MISSING', `${collection.slug}: ${slug}`);
		if (new Set(sectionItems).size !== sectionItems.length) issue(errors, 'SECTION_ITEM_DUPLICATE', collection.slug);
	}
}

if (requested && requested !== '--all' && !reports.has(requested)) issue(errors, 'REPORT_NOT_FOUND', requested);
const payload = { ok: errors.length === 0, reports: reports.size, collections: collections.length, errors, warnings };
if (jsonOutput) console.log(JSON.stringify(payload));
else {
	console.log(`site-data ${payload.ok ? 'PASS' : 'FAIL'}: ${reports.size} reports, ${collections.length} collections, ${warnings.length} warnings`);
	for (const error of errors) console.error(`ERROR ${error.code}: ${error.message}`);
	for (const warning of warnings.slice(0, 10)) console.warn(`WARN ${warning.code}: ${warning.message}`);
	if (warnings.length > 10) console.warn(`WARN ... and ${warnings.length - 10} more`);
}
if (!payload.ok) process.exit(3);
