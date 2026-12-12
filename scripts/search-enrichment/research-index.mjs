import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import MiniSearch from 'minisearch';
import { searchIndexOptions } from '../../src/lib/search-index-schema.js';
const root = new URL('../test-fixtures/research/', import.meta.url);
const manifest = JSON.parse(readFileSync(new URL('index-manifest.json', root), 'utf8'));

// Immutable experiment artifacts, current search engine. The full catalog has
// a separate explicit diagnostic mode; current functional tests use full=true.
export async function researchIndexFiles(full = false) {
 const files = new Map();
 const current = JSON.parse(readFileSync('static/search/index-core.json', 'utf8'));
 const published = new Set(Object.values(current.storedFields).map(doc => doc.reportSlug));
 for (const [name, expected] of Object.entries(manifest.files)) {
  const raw = full || process.env.HEMA_RESEARCH_FULL_CATALOG === '1'
   ? readFileSync(`static/search/${name}`)
   : gunzipSync(readFileSync(new URL(name + '.gz', root)));
  if (!full && process.env.HEMA_RESEARCH_FULL_CATALOG !== '1' &&
   (raw.length !== expected.bytes || createHash('sha256').update(raw).digest('hex') !== expected.sha256)) throw Error('Corrupt frozen research index: ' + name);
  let text = raw.toString('utf8');
  if (!full && process.env.HEMA_RESEARCH_FULL_CATALOG !== '1' && name !== 'chapter-titles.json') {
   const data = JSON.parse(text), index = MiniSearch.loadJSON(text, searchIndexOptions);
   // A historical benchmark must not reintroduce withdrawn recordings into
   // current access-policy checks. Freeze content, not publication permission.
   index.discardAll(Object.entries(data.storedFields).filter(([, doc]) => !published.has(doc.reportSlug)).map(([id]) => data.documentIds[id]));
   await index.vacuum(); text = JSON.stringify(index);
  }
  files.set(name, text);
 }
 return files;
}
