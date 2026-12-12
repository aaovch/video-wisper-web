import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { openAccessStore } from './access-store.mjs';
import { createAnalyticsStore } from './analytics-store.mjs';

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
    store.analytics.recordSearchTransition('archive', 'report', now);
    store.analytics.recordSearchTransition('archive', 'report', now + 1);
    store.analytics.recordSearchTransition('archive', 'report', now + 86400000);
    store.analytics.recordSearchTransition('report', 'chapter', now);
    const transitions = store.analytics.searchTransitions();
    assert.deepEqual(transitions.rows.map(row => ({ ...row })), [
      { scope: 'archive', target: 'report', count: 3 }, { scope: 'report', target: 'chapter', count: 1 }
    ]);
    store.close();
    store = openAccessStore(filename);
    const after = store.analytics.snapshot(['record-a', 'record-b', 'record-c']);
    assert.equal(after.startedAt, before.startedAt);
    assert.deepEqual(after.rows, before.rows);
    assert.deepEqual(store.analytics.searchTransitions(), transitions);
    assert.deepEqual(store.analytics.snapshot(['record-b']).rows.map(r => r.slug), ['record-b']);
    assert.ok(store.analytics.purge(now + 3600001).changes > 0);
    assert.deepEqual(store.analytics.snapshot(['record-a', 'record-b', 'record-c']).rows, before.rows);
    assert.equal(store.analytics.purge(now + 3600001).changes, 0);
  } finally {
    store.close();
    rmSync(folder, { recursive: true, force: true });
  }
});

test('weekly readers are distinct across days and selected recordings', () => {
  const db = new DatabaseSync(':memory:');
  try {
    const stats = createAnalyticsStore(db);
    const midnight = day => Date.parse(`2026-11-${day}T00:00:00+05:00`);
    const end = midnight('25');
    db.prepare("UPDATE analytics_settings SET value = ? WHERE name = 'readersStartedAt'").run(new Date(midnight('10')).toISOString());
    stats.record('record-a', 'short-a', midnight('11'), 'reader-1');
    stats.record('record-b', 'short-b', midnight('12'), 'reader-1');
    stats.record('record-a', 'short-c', midnight('17'), 'reader-2');
    stats.record('record-a', 'short-d', midnight('18'), 'reader-1');
    stats.record('record-b', 'short-e', midnight('24'), 'reader-3');
    stats.record('record-a', 'short-f', end, 'reader-4');
    assert.deepEqual(stats.readerWeeks(['record-a', 'record-b'], end), { endDate: '2026-11-25', previous: 2, latest: 2 });
    assert.deepEqual(stats.readerWeeks(['record-b'], end), { endDate: '2026-11-25', previous: 1, latest: 1 });
    assert.deepEqual(stats.readerWeeks([], end), { endDate: '2026-11-25', previous: 0, latest: 0 });
    assert.deepEqual(stats.readerWeeks(['record-a'], midnight('11')), {
      endDate: '2026-11-11', previous: null, latest: null, partial: { startDate: '2026-11-10', count: 1 }
    });
    stats.purge(end);
    assert.equal(db.prepare('SELECT count(*) AS count FROM analytics_readers').get().count, 6);
    stats.purge(midnight('26'));
    assert.equal(db.prepare('SELECT count(*) AS count FROM analytics_readers').get().count, 5);
  } finally {
    db.close();
  }
});

test('reader totals include the start date and today until the first full week', () => {
  const db = new DatabaseSync(':memory:');
  try {
    const stats = createAnalyticsStore(db);
    db.prepare("UPDATE analytics_settings SET value = ? WHERE name = 'readersStartedAt'").run('2026-11-25T05:00:00.000Z');
    const start = Date.parse('2026-11-25T05:00:00.000Z');
    const next = Date.parse('2026-11-26T05:00:00.000Z');
    assert.deepEqual(stats.readerWeeks(['record-a'], start), {
      endDate: '2026-11-25', previous: null, latest: null, partial: { startDate: '2026-11-25', count: 0 }
    });
    stats.record('record-a', 'short-a', start, 'reader-1');
    stats.record('record-b', 'short-b', next, 'reader-1');
    stats.record('record-a', 'short-c', next, 'reader-2');
    assert.deepEqual(stats.readerWeeks(['record-a', 'record-b'], next), {
      endDate: '2026-11-26', previous: null, latest: null, partial: { startDate: '2026-11-25', count: 2 }
    });
    assert.equal(stats.readerWeeks(['record-b'], next).partial.count, 1);
    assert.equal(stats.readerWeeks([], next).partial.count, 0);
    assert.deepEqual(stats.readerWeeks(['record-a'], Date.parse('2026-12-03T00:00:00+05:00')), {
      endDate: '2026-12-03', previous: null, latest: 1
    });
  } finally { db.close(); }
});

test('quality counts a view and its first transition once regardless of arrival order', () => {
  const db = new DatabaseSync(':memory:');
  try {
    const stats = createAnalyticsStore(db);
    const now = Date.parse('2026-11-25T23:59:00+05:00');
    stats.recordSearchView('archive', now);
    stats.recordSearchOutcome('archive', 'shown', 'first', now);
    stats.recordSearchOutcome('archive', 'shown', 'first', now + 1);
    stats.recordSearchTransition('archive', 'chapter', now + 120000, 'first');
    stats.recordSearchTransition('archive', 'report', now + 120001, 'first');
    stats.recordSearchTransition('archive', 'chapter', now + 2, 'second');
    stats.recordSearchOutcome('archive', 'shown', 'second', now + 3);
    stats.recordSearchOutcome('archive', 'shown', 'no-click', now + 4);
    stats.recordSearchOutcome('archive', 'empty', undefined, now);
    stats.recordSearchOutcome('archive', 'error', undefined, now);
    stats.recordSearchTransition('collection', 'report', now, 'first');
    assert.deepEqual(stats.searchQuality().rows.map(row => ({ ...row })), [
      { scope: 'archive', shown: 3, withTransition: 2, empty: 1, errors: 1 }
    ]);
    assert.equal(db.prepare("SELECT day FROM analytics_search_quality WHERE outcome='withTransition'").get().day, '2026-11-25');
    assert.equal(stats.searchViews().rows.find(row => row.scope === 'archive').count, 4);
    assert.equal(stats.searchTransitions().rows.find(row => row.scope === 'archive' && row.target === 'chapter').count, 2);
    stats.purge(now + 1800004);
    assert.equal(db.prepare('SELECT count(*) AS count FROM analytics_search_recent').get().count, 0);
    stats.recordSearchTransition('archive', 'chapter', now + 1800005, 'no-click');
    assert.equal(stats.searchQuality().rows[0].withTransition, 2);
  } finally { db.close(); }
});
