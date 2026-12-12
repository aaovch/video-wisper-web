/** Scoped data-only index update for an already public report. Never use for access changes. */
import MiniSearch from 'minisearch';
import {readFileSync, readdirSync, mkdirSync, writeFileSync, existsSync} from 'node:fs';
import {resolve, join, sep} from 'node:path';
import {gzipSync, gunzipSync} from 'node:zlib';
import {isDeepStrictEqual} from 'node:util';
import {searchIndexOptions} from '../../src/lib/search-index-schema.js';
import {packSearchIndex, unpackSearchIndex} from '../../src/lib/search-index-codec.js';
import {isPrivateReport, resolveReportGate} from '../../src/lib/data/report-access.js';

const [baselineArg, exportArg, collectionsArg, outputArg] = process.argv.slice(2);
if (![baselineArg, exportArg, collectionsArg, outputArg].every(Boolean)) {
  throw Error('Usage: patch-live-indexes.mjs <active-private-index> <report-export.json> <active-collections.json> <new-output-dir>');
}
const baseline = resolve(baselineArg), output = resolve(outputArg);
if (existsSync(output) || output === baseline || output.startsWith(baseline + sep))
  throw Error('Output must be a new directory outside the baseline');
const {slug, docs, titles} = JSON.parse(readFileSync(exportArg,'utf8'));
if (!/^[a-z0-9-]+$/.test(slug) || !Array.isArray(docs) || !docs.length ||
    docs.some(doc => doc.reportSlug !== slug) || !Array.isArray(titles) || !titles.length)
  throw Error('Invalid report export');
const collections = JSON.parse(readFileSync(collectionsArg,'utf8'));
if (isPrivateReport(slug, collections) || resolveReportGate(slug, collections).length)
  throw Error('Scoped index patch is restricted to public reports with unchanged access');
const groups = readdirSync(baseline,{withFileTypes:true})
  .filter(item => item.isDirectory() && item.name !== 'recordings').map(item => item.name).sort();
if (!groups.includes('public')) throw Error('Missing public search group');
const audit = [];
for (const group of groups) {
  const source = join(baseline,group), target = join(output,group);
  mkdirSync(target,{recursive:true});
  for (const [name, selected] of [['index-core', docs.filter(doc => doc.kind !== 'transcript')],
    ['index-transcripts', docs.filter(doc => doc.kind === 'transcript')]]) {
    const raw = gunzipSync(readFileSync(join(source,name+'.json.gz'))).toString('utf8');
    const before = JSON.parse(raw);
    const old = Object.entries(before.storedFields)
      .filter(([,fields]) => fields.reportSlug === slug)
      .map(([short]) => before.documentIds[short]);
    if (!old.length || old.some(id => id === undefined)) throw Error(`Target absent from ${group}/${name}`);
    const unchanged = Object.fromEntries(Object.entries(before.storedFields)
      .filter(([,fields]) => fields.reportSlug !== slug));
    const unchangedIds = Object.fromEntries(Object.keys(unchanged).map(short => [short,before.documentIds[short]]));
    const index = MiniSearch.loadJSON(raw,searchIndexOptions);
    index.discardAll(old);
    index.addAll(selected.map((doc,i) => ({...doc,id:`revised:${slug}:${name}:${i}`})));
    await index.vacuum();
    const after = index.toJSON();
    const actual = Object.values(after.storedFields).filter(fields => fields.reportSlug === slug);
    const remaining = Object.fromEntries(Object.entries(after.storedFields)
      .filter(([,fields]) => fields.reportSlug !== slug));
    const remainingIds = Object.fromEntries(Object.keys(remaining).map(short => [short,after.documentIds[short]]));
    if (actual.length !== selected.length || !isDeepStrictEqual(remaining,unchanged) ||
        !isDeepStrictEqual(remainingIds,unchangedIds))
      throw Error(`Unrelated search documents changed in ${group}/${name}`);
    const packed = packSearchIndex(after);
    if (!isDeepStrictEqual(unpackSearchIndex(packed),after)) throw Error(`Compact round trip failed in ${group}/${name}`);
    writeFileSync(join(target,name+'.json.gz'),gzipSync(JSON.stringify(after)));
    writeFileSync(join(target,name+'.compact.json.gz'),gzipSync(JSON.stringify(packed)));
    audit.push({group,shard:name,old:old.length,current:actual.length,other:Object.keys(unchanged).length});
  }
  const existingTitles = JSON.parse(gunzipSync(readFileSync(join(source,'chapter-titles.json.gz'))));
  if (!Array.isArray(existingTitles[slug])) throw Error(`Target titles absent from ${group}`);
  existingTitles[slug] = titles;
  writeFileSync(join(target,'chapter-titles.json.gz'),gzipSync(JSON.stringify(existingTitles)));
}
writeFileSync(join(output,'audit.json'),JSON.stringify({slug,groups,audit},null,2)+'\n');
console.log(JSON.stringify({ok:true,slug,groups:groups.length,shards:audit.length,
  coreDocs:docs.filter(doc=>doc.kind!=='transcript').length,
  transcriptDocs:docs.filter(doc=>doc.kind==='transcript').length}));
