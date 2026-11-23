import assert from 'node:assert/strict';
import { SEARCH_INDEX_MEDIA_TYPE, unpackSearchIndex } from '../src/lib/search-index-codec.js';

const origin = new URL(process.argv[2] ?? 'https://hema-archive.com');
for (const part of ['core', 'transcripts']) {
  const url = new URL('/search/index-' + part + '.json', origin);
  const [compact, legacy] = await Promise.all([SEARCH_INDEX_MEDIA_TYPE, 'application/json'].map(accept =>
    fetch(url, { headers: { Accept: accept }, signal: AbortSignal.timeout(30000) })
  ));
  for (const response of [compact, legacy]) assert.equal(response.status, 200, url.pathname);
  assert.equal(compact.headers.get('content-type')?.split(';')[0], SEARCH_INDEX_MEDIA_TYPE,
    url.pathname + ' did not negotiate the compact format');
  assert.equal(legacy.headers.get('content-type')?.split(';')[0], 'application/json');
  assert.deepEqual(unpackSearchIndex(await compact.json()), await legacy.json());
  console.log(url.pathname + ': compact and legacy documents match');
}
