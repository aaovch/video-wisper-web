import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { openAccessStore } from './access-store.mjs';

test('new analytics deduplicates opens, expires the window and survives a restart', () => {
  const folder = mkdtempSync(join(tmpdir(), 'hema-statistics-'));
  const filename = join(folder, 'test.sqlite');
  let store = openAccessStore(filename);
  try {
    const now = Date.now();
    assert.equal(store.analytics.record('record-a', 'browser-a', now), true);
    assert.equal(store.analytics.record('record-a', 'browser-a', now + 1), false);
    assert.equal(store.analytics.record('record-b', 'browser-a', now + 1), true);
    assert.equal(store.analytics.record('record-a', 'browser-b', now + 1), true);
    assert.equal(store.analytics.record('record-a', 'browser-a', now + 1800000), true);
    const before = store.analytics.snapshot(['record-a', 'record-b', 'record-c']);
    assert.deepEqual(before.rows.map(r => r.visits), [3, 1, 0]);
    store.close();
    store = openAccessStore(filename);
    const after = store.analytics.snapshot(['record-a', 'record-b', 'record-c']);
    assert.equal(after.startedAt, before.startedAt);
    assert.deepEqual(after.rows, before.rows);
    assert.deepEqual(store.analytics.snapshot(['record-b']).rows.map(r => r.slug), ['record-b']);
    assert.ok(store.analytics.purge(now + 3600001).changes > 0);
    assert.deepEqual(store.analytics.snapshot(['record-a', 'record-b', 'record-c']).rows, before.rows);
    assert.equal(store.analytics.purge(now + 3600001).changes, 0);
  } finally {
    store.close();
    rmSync(folder, { recursive: true, force: true });
  }
});
