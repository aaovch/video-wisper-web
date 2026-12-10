import { createHash } from 'node:crypto';

const windowMs = 30 * 60 * 1000;
const dateFormat = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Qyzylorda' });
const dayOf = timestamp => dateFormat.format(timestamp);
const offsetDay = (day, offset) => new Date(Date.parse(day) + offset * 86400000).toISOString().slice(0, 10);
const searchScopes = ['archive', 'collection', 'report'];
const isViewId = id => typeof id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id);

export function isSearchTransition(value) {
  return value && searchScopes.includes(value.scope) && ['report', 'chapter'].includes(value.target) &&
    (value.id === undefined ? Object.keys(value).length === 2 : Object.keys(value).length === 3 && isViewId(value.id));
}

export function isSearchView(value) {
  if (!value || !searchScopes.includes(value.scope)) return false;
  const fields = Object.keys(value).length;
  if (fields === 1) return true;
  return value.outcome === 'shown' ? fields === 3 && isViewId(value.id) :
    fields === 2 && ['empty', 'error'].includes(value.outcome);
}

/** Daily aggregates persist. Browser deduplication records expire after 30 minutes. */
export function createAnalyticsStore(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS analytics_settings (name TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS analytics_daily (
      day TEXT NOT NULL, slug TEXT NOT NULL, visits INTEGER NOT NULL,
      PRIMARY KEY(day, slug)
    );
    CREATE TABLE IF NOT EXISTS analytics_recent (
      visitor TEXT NOT NULL, slug TEXT NOT NULL, expires INTEGER NOT NULL,
      PRIMARY KEY(visitor, slug)
    );
    CREATE INDEX IF NOT EXISTS analytics_expiry ON analytics_recent(expires);
    CREATE TABLE IF NOT EXISTS analytics_search_daily (
      day TEXT NOT NULL, scope TEXT NOT NULL, target TEXT NOT NULL, count INTEGER NOT NULL,
      PRIMARY KEY(day, scope, target)
    );
    CREATE TABLE IF NOT EXISTS analytics_readers (
      day TEXT NOT NULL, slug TEXT NOT NULL, reader TEXT NOT NULL,
      PRIMARY KEY(day, slug, reader)
    );
    CREATE TABLE IF NOT EXISTS analytics_search_views (
      day TEXT NOT NULL, scope TEXT NOT NULL, count INTEGER NOT NULL,
      PRIMARY KEY(day, scope)
    );
    CREATE TABLE IF NOT EXISTS analytics_search_quality (
      day TEXT NOT NULL, scope TEXT NOT NULL, outcome TEXT NOT NULL, count INTEGER NOT NULL,
      PRIMARY KEY(day, scope, outcome)
    );
    CREATE TABLE IF NOT EXISTS analytics_search_recent (
      id TEXT NOT NULL, scope TEXT NOT NULL, shown_day TEXT, clicked INTEGER NOT NULL, expires INTEGER NOT NULL,
      PRIMARY KEY(id, scope)
    );
    CREATE INDEX IF NOT EXISTS analytics_search_expiry ON analytics_search_recent(expires);
  `);
  const initialize = db.prepare('INSERT OR IGNORE INTO analytics_settings VALUES (?, ?)');
  const initializedAt = new Date().toISOString();
  initialize.run('startedAt', initializedAt);
  initialize.run('searchStartedAt', initializedAt);
  initialize.run('readersStartedAt', initializedAt);
  initialize.run('searchViewsStartedAt', initializedAt);
  initialize.run('searchQualityStartedAt', initializedAt);
  const setting = db.prepare('SELECT value FROM analytics_settings WHERE name = ?');
  const startDay = name => dayOf(new Date(setting.get(name).value));
  const addReader = db.prepare('INSERT OR IGNORE INTO analytics_readers VALUES (?, ?, ?)');
  const countReaders = db.prepare(`SELECT count(DISTINCT reader) AS readers FROM analytics_readers
    WHERE day BETWEEN ? AND ? AND slug IN (SELECT value FROM json_each(?))`);
  const purgeReaders = db.prepare('DELETE FROM analytics_readers WHERE day < ?');
  const purgeRecent = db.prepare('DELETE FROM analytics_recent WHERE expires <= ?');
  const addSearchTransition = db.prepare(`INSERT INTO analytics_search_daily VALUES (?, ?, ?, 1)
    ON CONFLICT(day, scope, target) DO UPDATE SET count = count + 1`);
  const searchTotals = db.prepare('SELECT scope, target, sum(count) AS count FROM analytics_search_daily GROUP BY scope, target ORDER BY scope, target');
  const addSearchView = db.prepare(`INSERT INTO analytics_search_views VALUES (?, ?, 1)
    ON CONFLICT(day, scope) DO UPDATE SET count = count + 1`);
  const searchViewTotals = db.prepare('SELECT scope, sum(count) AS count FROM analytics_search_views GROUP BY scope ORDER BY scope');
  const addSearchOutcome = db.prepare(`INSERT INTO analytics_search_quality VALUES (?, ?, ?, 1)
    ON CONFLICT(day, scope, outcome) DO UPDATE SET count = count + 1`);
  const outcomeTotals = db.prepare(`SELECT scope,
    sum(CASE outcome WHEN 'shown' THEN count ELSE 0 END) AS shown,
    sum(CASE outcome WHEN 'withTransition' THEN count ELSE 0 END) AS withTransition,
    sum(CASE outcome WHEN 'empty' THEN count ELSE 0 END) AS empty,
    sum(CASE outcome WHEN 'error' THEN count ELSE 0 END) AS errors
    FROM analytics_search_quality GROUP BY scope ORDER BY scope`);
  const recentSearch = db.prepare('SELECT shown_day, clicked, expires FROM analytics_search_recent WHERE id = ? AND scope = ? AND expires > ?');
  const putSearch = db.prepare(`INSERT INTO analytics_search_recent VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(id, scope) DO UPDATE SET shown_day = excluded.shown_day, clicked = excluded.clicked, expires = excluded.expires`);
  const purgeSearch = db.prepare('DELETE FROM analytics_search_recent WHERE expires <= ?');
  const purge = (now = Date.now()) => {
    purgeReaders.run(offsetDay(dayOf(now), -14));
    purgeSearch.run(now);
    return purgeRecent.run(now);
  };
  function transaction(action) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = action();
      db.exec('COMMIT');
      return result;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }
  function linkSearch(id, scope, now, isView) {
    const hash = createHash('sha256').update(id).digest('hex');
    const previous = recentSearch.get(hash, scope, now);
    if (isView ? previous?.shown_day : previous?.clicked) return;
    const day = isView ? dayOf(now) : previous?.shown_day ?? null;
    const clicked = !isView || previous?.clicked === 1;
    putSearch.run(hash, scope, day, Number(clicked), previous?.expires ?? now + windowMs);
    if (isView) {
      addSearchView.run(day, scope);
      addSearchOutcome.run(day, scope, 'shown');
    }
    if (day && clicked) addSearchOutcome.run(day, scope, 'withTransition');
  }
  purge();
  return {
    purge,
    recordSearchTransition(scope, target, now = Date.now(), id) {
      if (!id) return addSearchTransition.run(dayOf(now), scope, target);
      return transaction(() => {
        addSearchTransition.run(dayOf(now), scope, target);
        linkSearch(id, scope, now, false);
      });
    },
    recordSearchView(scope, now = Date.now()) {
      addSearchView.run(dayOf(now), scope);
    },
    recordSearchOutcome(scope, outcome, id, now = Date.now()) {
      if (outcome === 'shown') return transaction(() => linkSearch(id, scope, now, true));
      return addSearchOutcome.run(dayOf(now), scope, outcome);
    },
    searchTransitions() {
      return { startDate: startDay('searchStartedAt'), rows: searchTotals.all() };
    },
    searchViews() {
      return { startDate: startDay('searchViewsStartedAt'), rows: searchViewTotals.all() };
    },
    searchQuality() {
      return { startDate: startDay('searchQualityStartedAt'), rows: outcomeTotals.all() };
    },
    readerWeeks(slugs, now = Date.now()) {
      const endDate = dayOf(now);
      const started = startDay('readersStartedAt');
      const selection = JSON.stringify(slugs);
      const count = (from, to) => slugs.length ? countReaders.get(from, to, selection).readers : 0;
      const completeWeek = (from, to) => from <= started ? null : count(from, to);
      const previous = completeWeek(offsetDay(endDate, -14), offsetDay(endDate, -8));
      const latest = completeWeek(offsetDay(endDate, -7), offsetDay(endDate, -1));
      if (latest === null && started <= endDate) {
        return { endDate, previous, latest, partial: { startDate: started, count: count(started, endDate) } };
      }
      return { endDate, previous, latest };
    },
    record(slug, token, now = Date.now(), readerToken) {
      const visitor = createHash('sha256').update(token).digest('hex');
      return transaction(() => {
        purgeRecent.run(now);
        const added = db.prepare('INSERT OR IGNORE INTO analytics_recent VALUES (?, ?, ?)').run(visitor, slug, now + windowMs);
        if (added.changes) {
          const day = dayOf(now);
          db.prepare(`INSERT INTO analytics_daily VALUES (?, ?, 1)
            ON CONFLICT(day, slug) DO UPDATE SET visits = visits + 1`).run(day, slug);
          if (readerToken) addReader.run(day, slug, createHash('sha256').update(readerToken).digest('hex'));
        }
        return Boolean(added.changes);
      });
    },
    snapshot(slugs) {
      const startedAt = setting.get('startedAt').value;
      const rows = new Map(slugs.map(slug => [slug, { slug, visits: 0, daily: [] }]));
      for (const point of db.prepare('SELECT day, slug, visits FROM analytics_daily ORDER BY day').all()) {
        const row = rows.get(point.slug);
        if (!row) continue;
        row.visits += point.visits;
        row.daily.push({ day: point.day, visits: point.visits });
      }
      return { version: 1, generatedAt: new Date().toISOString(), startedAt,
        startDate: dayOf(new Date(startedAt)), endDate: dayOf(new Date()),
        timezone: 'Asia/Qyzylorda', rows: [...rows.values()] };
    }
  };
}
