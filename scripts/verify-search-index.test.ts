import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { expect, it } from 'vitest';
import collections from '../src/lib/data/collections.json';

const verifier = resolve('scripts/verify-search-index.mjs');
const read = (path: string) => JSON.parse(readFileSync(path, 'utf8'));

it('keeps the source evidence at the end of a transcript window available to ranking and snippets', () => {
	const slug = 'kompresiya-taktiki-lektsiya';
	const docs = Object.values(read('static/search/index-transcripts.json').storedFields) as {reportSlug: string; chapterIndex: number; start: number; text: string}[];
	const windows = docs.filter(d => d.reportSlug === slug && d.chapterIndex === 5).sort((a,b) => a.start - b.start);
	const segments = read(`src/lib/data/transcripts/${slug}.json`).chapters[5].segments as {start: number; text: string}[];
	const source = segments.filter(s => s.start >= windows[0].start && s.start < windows[1].start).map(s => s.text.trim()).filter(Boolean).join(' ');
	expect(source.indexOf('между маленькими моделями')).toBeGreaterThan(400);
	expect(windows[0].text).toBe(source);
});

it('counts only the three visible overview points, excluding legacy overflow and long summary', () => {
	const cwd = mkdtempSync(join(tmpdir(), 'verify-search-index-'));
	try {
		mkdirSync(join(cwd, 'src/lib/data/reports'), { recursive: true });
		mkdirSync(join(cwd, 'static/search'), { recursive: true });
		writeFileSync(join(cwd, 'src/lib/data/collections.json'), '[]');
		writeFileSync(join(cwd, 'src/lib/data/reports/fixture.json'), JSON.stringify({
			overview_theses: ['First', 'Second', 'Third', 'Legacy overflow'], long_summary: 'Legacy long summary', chapters: [{ theses: ['Thesis'] }]
		}));
		writeFileSync(join(cwd, 'static/search/manifest.json'), JSON.stringify({
			reportDocuments: { fixture: { report: 1, chapter: 1, overview: 3, thesis: 1 } }
		}));
		const output = execFileSync(process.execPath, [verifier, 'fixture'], { cwd, encoding: 'utf8' });
		expect(output).toContain('search-index OK: fixture');
		expect(output).toContain('4 theses');
	} finally {
		rmSync(cwd, { recursive: true, force: true });
	}
});

it('omits all other topics from both built shards, chapter titles and the manifest', () => {
	const hidden = collections.filter(collection => !collection.hema).flatMap(collection => collection.items);
	const manifest = read('static/search/manifest.json');
	const titles = read('static/search/chapter-titles.json');
	const metadata = read('src/lib/data/report-meta.json');
	for (const slug of hidden) {
		expect(manifest.reportDocuments[slug], slug).toBeUndefined();
		expect(titles[slug], slug).toBeUndefined();
		// Existing collection/report URLs still have the metadata they need.
		expect(metadata.some((report: { slug: string }) => report.slug === slug), slug).toBe(true);
	}
	for (const shard of ['core', 'transcripts']) {
		const docs = Object.values(read(`static/search/index-${shard}.json`).storedFields) as { reportSlug: string }[];
		expect(docs.some(doc => doc.reportSlug === 'longsword-a')).toBe(true);
		expect(docs.filter(doc => hidden.includes(doc.reportSlug))).toEqual([]);
	}
	const output = execFileSync(process.execPath, [verifier, 'nikitin-muzhchiny-zhenshiny'], { encoding: 'utf8' });
	expect(output).toContain('search-index EXCLUDED: nikitin-muzhchiny-zhenshiny');
});
