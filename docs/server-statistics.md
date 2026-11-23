# Native archive statistics

The server site uses `/api/visits` (POST) and `/api/statistics` (GET).
Statistics start with the first initialization of the analytics tables; no historical counters are imported.

`HEMA_ACCESS_DB` contains both access control and analytics tables. Keep its persistent volume across deployments and include it in SQLite-consistent backups. Never reset the database to reset statistics: that would also remove access sessions and credentials.

Daily counts use Asia/Qyzylorda. An opening of an accessible HEMA report counts once per anonymous browser token and report in a fixed 30-minute window. Tokens are random HttpOnly cookies; only hashes are stored for deduplication. Expired deduplication rows are removed on the next event. No IP addresses, search queries, titles, referrers, or access keys are stored by this collector. This is an approximate opening count, not unique people, playback starts, or watch time. Cookie clearing and unrecognized bots can affect counts.

The public statistics page supports periods, collection/title filters, daily counts and CSV. Historical services are not called by the server site's tracker or counters. The legacy GitHub publication retains its separate tracking implementation.

Checks:

```powershell
node --test server/analytics-test.mjs server/access-test.mjs server/site-test.mjs
node node_modules/svelte-check/bin/svelte-check --tsconfig ./tsconfig.json
```

Deploy `server/analytics-store.mjs` together with `server/access-store.mjs`, `server/site.mjs` and the rebuilt server UI. Restart the Node service after replacing the shell: it caches the shell at startup. The schema is additive; previous server versions can ignore the analytics tables.

Visitors can exclude their browser under Statistics → My visits. The server reads an HttpOnly preference cookie (400 days); all tabs are excluded, regardless of access sessions. Clearing cookies or changing browser/device requires opting out again. The preference is reversible and never subtracts historical aggregates. Endpoint: GET /api/statistics/preference; same-origin POST with ?excluded=1 or 0.

## Quality review (2026-11-04)

References reviewed:
- https://plausible.io/docs/metrics-definitions — distinguish people, sessions, pageviews, and engagement.
- https://developer.mozilla.org/en-US/docs/Web/API/Page_Visibility_API — visible versus background documents.
- https://matomo.org/faq/how-to/faq_17483/ — exclude known automation by User-Agent.
- https://matomo.org/faq/how-to/faq_126/ — opt-out and internal traffic exclusion.
- https://matomo.org/faq/general/configure-data-retention/ — separate temporary visitor data from retained aggregates.

Applied:
- Native tracking waits until the document becomes visible. Navigating away cancels the pending visibility listener. Hash/query changes within the same recording do not emit another opening. This does not prove attention or video playback.
- Expanded the existing basic bot filter to known scanners, Lighthouse/PageSpeed, uptime checks and command-line clients. This is heuristic filtering, not a guarantee against disguised automation.
- Expired deduplication records are purged on startup, events, and every minute while the server is running. The timer is stopped with the database. Daily aggregates are preserved. This policy concerns the analytics tables, not reverse-proxy logs or backups.
- Page copy states the exact metric. The unchanged 30-minute rule is a fixed per-recording deduplication window, not a site-wide inactivity-based session metric.

Retained: same-origin event validation, accessible-report allowlist, atomic daily upserts, server-generated dates, browser exclusion, persistent database, CSV exports, no raw IP/query/referrer collection. QA uses an isolated in-memory database; production smoke checks identify themselves as audit bots.

Deliberate limits / later work:
- Do not label these numbers unique people or watched videos. Cookie clearing and simultaneous first openings in fresh tabs can overcount; this lightweight scheme is approximate.
- Do not impose an arbitrary reading-time threshold on openings. If needed, add engaged reading or actual playback as separate named metrics with their own validation.
- Do not exclude all password holders or shared IP addresses: ordinary readers would disappear too.
- Distributed or spoofed traffic cannot be fully filtered by User-Agent. A future rate limiter should be tuned from actual abuse, with care for shared networks; no IP fingerprinting was added.
- Verify scheduled SQLite-consistent backups and restoration separately from this metric-quality change. Persistence across restarts alone is not a backup.
- Historical aggregates are not rewritten by new filtering rules. The date of this quality change is retained here for interpretation.

## Ten-second threshold (2026-11-04, requested update)

Supersedes the earlier decision to count immediately when visible. Native openings now require 10 cumulative seconds in the visible document. Background time pauses the timer; navigating to another page cancels unfinished time. Hash/query changes within the same pathname preserve the timer. Once submitted, the timer is removed. Server-side exclusion and fixed 30-minute deduplication still apply. This is a client-side qualification rule, not proof of attention or a defence against forged requests. Existing daily aggregates are retained; older openings are not retroactively qualified.

Validation: `node node_modules/vitest/vitest.mjs run src/lib/visible-visit.test.ts` covers exact boundary, hidden tabs, resumed visible time, cancellation and one-shot delivery. Browser smoke confirms no event before the threshold and one event afterwards.
