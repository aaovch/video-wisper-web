import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { editorialReviewCues } from '../server/submissions/report-format.mjs';

const args = process.argv.slice(2);
const json = args.includes('--json');
const inputs = args.filter((arg) => arg !== '--json');

if (inputs.length !== 1) {
  console.error('Usage: node scripts/audit-summary-theses.mjs <slug|report.json|editorial.json> [--json]');
  process.exit(2);
}

try {
  const input = inputs[0];
  const path = resolve(input.endsWith('.json') ? input : `src/lib/data/reports/${input}.json`);
  const data = JSON.parse(readFileSync(path, 'utf8'));
  const report = data.report ?? data;
  if (!Array.isArray(report.chapters)) throw new Error('Report has no chapters array');

  const chapters = report.chapters.map((chapter, index) => {
    if (!Array.isArray(chapter.theses) || typeof chapter.summary !== 'string') {
      throw new Error(`Chapter ${index + 1} has no summary or theses array`);
    }
    return {
      index: index + 1,
      start: chapter.start,
      title: chapter.title,
      summary: chapter.summary,
      theses: chapter.theses,
      count: chapter.theses.length
    };
  });
  const counts = {
    zero: chapters.filter((chapter) => chapter.count === 0).length,
    one: chapters.filter((chapter) => chapter.count === 1).length,
    multiple: chapters.filter((chapter) => chapter.count > 1).length
  };
  const audit = {
    slug: report.slug,
    total: chapters.length,
    counts,
    uniform_single: chapters.length >= 5 && counts.one === chapters.length,
    editorial_review_cues: editorialReviewCues(report),
    chapters
  };

  if (json) console.log(JSON.stringify(audit, null, 2));
  else {
    console.log(`${audit.slug ?? input}: ${audit.total} chapters; 0 theses: ${counts.zero}, 1: ${counts.one}, 2+: ${counts.multiple}`);
    if (audit.uniform_single) console.log('Review the one-thesis pattern against the source and each summary.');
    for (const chapter of chapters) console.log(`${chapter.index}. ${chapter.title}: ${chapter.count}`);
    for (const cue of audit.editorial_review_cues) {
      console.log(cue.kind, cue.excerpts.map(({path, text}) => `${path} «${text}»`).join(' / '));
    }
  }
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
