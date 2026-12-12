/** Existing-record update. Access and placement changes require a full release. */
import MiniSearch from 'minisearch';
import {readFileSync, readdirSync, writeFileSync, existsSync, cpSync} from 'node:fs';
import {resolve, join, sep} from 'node:path';
import {gzipSync, gunzipSync} from 'node:zlib';
import {isDeepStrictEqual} from 'node:util';
import {searchIndexOptions} from '../../src/lib/search-index-schema.js';
import {packSearchIndex, unpackSearchIndex} from '../../src/lib/search-index-codec.js';
import {isPrivateReport, resolveReportGate} from '../../src/lib/data/report-access.js';
import {publicPreviewDocument} from '../../src/lib/data/report-preview.js';
import {OWNER_SCOPE} from '../../server/access-policy.mjs';
const [baselineArg, exportArg, collectionsArg, outputArg, candidateArg] = process.argv.slice(2);
if (![baselineArg, exportArg, collectionsArg, outputArg].every(Boolean))
 throw Error('Usage: patch-live-indexes.mjs <active-private-index> <report-export.json> <active-collections.json> <new-output-dir> [candidate-collections.json]');
const baseline = resolve(baselineArg), output = resolve(outputArg);
if (existsSync(output) || output === baseline || output.startsWith(baseline + sep)) throw Error('Output must be a new directory outside the baseline');
const read = path => JSON.parse(readFileSync(path, 'utf8'));
const {slug, docs, titles} = read(exportArg);
if (!/^[a-z0-9-]+$/.test(slug) || !Array.isArray(docs) || !docs.length || docs.some(doc => doc.reportSlug !== slug) || !Array.isArray(titles) || !titles.length)
 throw Error('Invalid report export');
const collections = read(collectionsArg), candidate = read(candidateArg ?? collectionsArg);
// Match server/archive.mjs and buildPrivateIndexes. The legacy static site's
// normalizeCollections conversion is not the primary server's access policy.
const access = rows => rows.map(c => ({slug:c.slug, items:c.items, access:c.access ?? null, private:c.private ?? false, protectedReports:c.protectedReports ?? false}));
if (!isDeepStrictEqual(access(collections), access(candidate))) throw Error('Access or collection placement changed');
if (!collections.some(c => c.items.includes(slug))) throw Error('Only existing recordings can be patched');
const gates = resolveReportGate(slug, collections), privateReport = isPrivateReport(slug, collections);
const protectedReport = privateReport || gates.length > 0;
if (protectedReport && !candidateArg) throw Error('Protected revision requires candidate collections for an explicit access comparison');
const scopes = new Set([OWNER_SCOPE, ...gates.map(gate => gate.id)]);
const groups = readdirSync(baseline, {withFileTypes:true}).filter(e => e.isDirectory() && e.name !== 'recordings').map(e => e.name).sort();
if (!groups.includes('public')) throw Error('Missing public search group');
for (const scope of scopes) if (!groups.includes(Buffer.from(scope).toString('base64url'))) throw Error('Missing authorized search group: ' + scope);
const report = docs.find(doc => doc.kind === 'report');
if (!report) throw Error('Missing recording search document');
const preview = publicPreviewDocument({slug, title:report.field_title, subtitle:report.text, overview_theses:docs.filter(doc => doc.kind === 'overview').map(doc => doc.text)});
// Preserve groups and recording additions created only in SQLite.
cpSync(baseline, output, {recursive:true});
const audit = [];
for (const group of groups) {
 const scope = group === 'public' ? null : Buffer.from(group, 'base64url').toString();
 const allowed = !protectedReport || scopes.has(scope);
 for (const [name, transcript] of [['index-core',false], ['index-transcripts',true]]) {
  const raw = gunzipSync(readFileSync(join(baseline,group,name+'.json.gz'))).toString('utf8'), before = JSON.parse(raw);
  const old = Object.entries(before.storedFields).filter(([,fields]) => fields.reportSlug === slug);
  if (!allowed && old.some(([short,fields]) => privateReport || transcript || fields.kind !== 'report' || before.documentIds[short] !== 'preview:'+slug))
   throw Error('Unexpected restricted content in unauthorized group: ' + group);
  const selected = allowed ? docs.filter(doc => (doc.kind === 'transcript') === transcript) : !privateReport && !transcript ? [preview] : [];
  if (allowed && selected.length && !old.length) throw Error('Target absent from authorized group: ' + group+'/'+name);
  if (!old.length && !selected.length) {audit.push({group,shard:name,unchanged:true});continue;}
  const stored = doc => Object.fromEntries(searchIndexOptions.storeFields.filter(key => doc[key] !== undefined).map(key => [key,doc[key]]));
  if (!allowed && isDeepStrictEqual(old.map(([,fields]) => fields),selected.map(stored))) {audit.push({group,shard:name,unchanged:true});continue;}
  const unrelated = index => Object.fromEntries(Object.entries(index.storedFields).filter(([,fields]) => fields.reportSlug !== slug).map(([short,fields]) => [short,{id:index.documentIds[short],fields}]));
  const index = MiniSearch.loadJSON(raw,searchIndexOptions);
  index.discardAll(old.map(([short]) => before.documentIds[short]));
  index.addAll(selected.map((doc,i) => ({...doc,id:allowed ? `revised:${slug}:${name}:${i}` : `preview:${slug}`})));
  await index.vacuum();
  const after = index.toJSON();
  if (!isDeepStrictEqual(unrelated(before),unrelated(after))) throw Error('Unrelated documents or IDs changed: ' + group+'/'+name);
  if (Object.values(after.storedFields).filter(doc => doc.reportSlug === slug).length !== selected.length) throw Error('Wrong target document count');
  const packed = packSearchIndex(after);
  if (!isDeepStrictEqual(unpackSearchIndex(packed),after)) throw Error('Compact round trip failed');
  writeFileSync(join(output,group,name+'.json.gz'),gzipSync(JSON.stringify(after)));
  writeFileSync(join(output,group,name+'.compact.json.gz'),gzipSync(JSON.stringify(packed)));
  audit.push({group,shard:name,authorized:allowed,old:old.length,current:selected.length});
 }
 const existing = JSON.parse(gunzipSync(readFileSync(join(baseline,group,'chapter-titles.json.gz'))));
 if (allowed) {
  if (!Array.isArray(existing[slug])) throw Error('Target chapter titles absent: ' + group);
  existing[slug] = titles;
  writeFileSync(join(output,group,'chapter-titles.json.gz'),gzipSync(JSON.stringify(existing)));
 } else if (existing[slug]) throw Error('Restricted chapter titles in unauthorized group: ' + group);
}
for (const [name,transcript] of [['core',false],['transcripts',true]]) {
 const path = join(output,'recordings',slug+'.'+name+'.json.gz');
 if (protectedReport && !existsSync(path)) throw Error('Missing per-recording index');
 if (existsSync(path)) writeFileSync(path,gzipSync(JSON.stringify(docs.filter(doc => (doc.kind === 'transcript') === transcript))));
}
writeFileSync(join(output,'audit.json'),JSON.stringify({ok:true,slug,protectedReport,groups,audit},null,2)+'\n');
console.log(JSON.stringify({ok:true,slug,groups:groups.length,protectedReport,unrelatedDocumentsAndIdsPreserved:true}));
