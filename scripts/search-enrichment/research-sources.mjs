import { readFileSync } from 'node:fs';
import { sourceFor, sourceHash } from './core.mjs';

const frozen = JSON.parse(readFileSync(new URL('../test-fixtures/research/sources.json', import.meta.url), 'utf8'));
const migrations = JSON.parse(readFileSync(new URL('../test-fixtures/research/migrations.json', import.meta.url), 'utf8'));

export function reviewedJudgment(judgment) {
  const migration = migrations[judgment.sourceHash];
  if (!migration) return judgment;
  if (migration.reportSlug !== judgment.reportSlug || migration.chapterIndex !== judgment.chapterIndex) throw Error('Invalid research migration');
  return { ...judgment, sourceHash: migration.sourceHash, evidence: migration.evidence };
}

// Historical judgments refer to immutable source versions, not today's edited
// report. Runtime ranking tests still exercise the current generated indexes.
export function researchSource(judgment) {
  const entry = frozen.sources[judgment.sourceHash];
  if (!entry || entry.reportSlug !== judgment.reportSlug || sourceHash(entry.value) !== judgment.sourceHash) {
    throw Error(`Missing or corrupt research source: ${judgment.reportSlug}/${judgment.sourceHash}`);
  }
  return structuredClone(entry.value);
}

export function currentResearchTarget(judgment) {
  const source = researchSource(judgment);
  const report = JSON.parse(readFileSync(`src/lib/data/reports/${judgment.reportSlug}.json`, 'utf8'));
  const current = sourceFor(report, judgment.chapterIndex);
  if (current.chapter?.start !== source.chapter.start || current.chapter?.title !== source.chapter.title) {
    throw Error(`Research destination moved; review its mapping: ${judgment.reportSlug}/${judgment.chapterIndex}`);
  }
  return source;
}
