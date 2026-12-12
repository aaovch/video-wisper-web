import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';

const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
export function documentFingerprints(index) {
 const reports = new Map();
 for (const fields of Object.values(index.storedFields)) {
  const value = Object.fromEntries(Object.entries(fields).sort(([a], [b]) => a.localeCompare(b)));
  const rows = reports.get(fields.reportSlug) ?? [];
  rows.push(digest(value)); reports.set(fields.reportSlug, rows);
 }
 return Object.fromEntries([...reports].map(([slug, rows]) => [slug, digest(rows.sort())]));
}

export function compareSearchBuilds(beforeDir, afterDir, intended = []) {
 const groups = dir => readdirSync(dir, { withFileTypes: true }).filter(e => e.isDirectory() && e.name !== 'recordings').map(e => e.name);
 const changes = [];
 for (const group of new Set([...groups(beforeDir), ...groups(afterDir)])) {
  for (const shard of ['index-core', 'index-transcripts']) {
   const read = dir => {
    const path = join(dir, group, shard + '.json.gz');
    return existsSync(path) ? documentFingerprints(JSON.parse(gunzipSync(readFileSync(path)))) : {};
   };
   const before = read(beforeDir), after = read(afterDir);
   for (const slug of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (before[slug] !== after[slug]) changes.push({ group, shard, slug, intended: intended.includes(slug), before: before[slug] ?? null, after: after[slug] ?? null });
   }
  }
 }
 return { ok: changes.every(change => change.intended), changes };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
 const [before, after, ...slugs] = process.argv.slice(2);
 if (!before || !after || !slugs.length) throw Error('Usage: compare-search-builds.mjs <baseline-private-index> <candidate-private-index> <intended-slug> [...]');
 const result = compareSearchBuilds(before, after, slugs);
 console.log(JSON.stringify(result, null, 2));
 if (!result.ok) process.exitCode = 1;
}
