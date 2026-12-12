import { sourceFor, sourceHash } from './core.mjs';

// Historical experiments retain their original source hashes. These two
// transcript-verified anchor corrections leave all judged content intact.
const anchorCorrections = [
  { index: 14, before: 'винден это', after: 'виндены.' },
  { index: 15, before: 'Изначально комбинирование', after: 'Изначально' }
];

export function historicalReport(report) {
  if (report.slug !== 'longsword-a') return report;
  const snapshot = structuredClone(report);
  for (const correction of anchorCorrections) {
    const chapter = snapshot.chapters[correction.index];
    if (chapter.anchor !== correction.after) {
      throw Error(`Unexpected Longsword A anchor at chapter ${correction.index}`);
    }
    chapter.anchor = correction.before;
  }
  return snapshot;
}

export function historicalSourceLinks(raw, report) {
  const snapshot = historicalReport(report);
  const graph = JSON.parse(raw);
  let historical = raw;
  for (const correction of anchorCorrections) {
    const currentHash = sourceHash(sourceFor(report, correction.index));
    const previousHash = sourceHash(sourceFor(snapshot, correction.index));
    for (const link of graph.links) {
      for (const source of link.sources) {
        if (source.reportSlug === report.slug && source.chapterIndex === correction.index &&
            source.sourceHash !== currentHash) {
          throw Error(`Stale corrected source link at chapter ${correction.index}`);
        }
      }
    }
    historical = historical.replaceAll(currentHash, previousHash);
  }
  return historical;
}
