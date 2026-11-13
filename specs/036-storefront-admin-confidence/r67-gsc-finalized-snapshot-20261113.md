# Spec 036 R67 — Finalized Search Console daily snapshots (13 Nov 2026)

**Classification:** Derived defect in existing R36/A101 SEO and Article Agent monitoring; NOT a new owner annotation. Source branch `fix/spec036-gsc-snapshot-freshness-20261113` starts from production `17009bccc`. Do not edit A102 source or roll out Split-Halves as part of this fix.

## Phase 0/A — verified issue and acceptance

- The current cron hook queried **yesterday** with Search Analytics default `dataState=final`. Google's official Search Analytics API docs say finalized data is typically available after 2–3 days and recommend querying by **date** for recent available days. An empty HTTP200 response could therefore be written as an artificial zero for a date whose traffic had not finalized.
- Independent, read-only Search Console performance for 2026-10-14 through 2026-11-10 showed real traffic: `/futsal-kuala-lumpur` 423 impressions and 9 clicks; `/blog/best-futsal-courts-kuala-lumpur` 307 and 2. The latest internal `gsc_snapshots` entry for 2026-11-12 showed zero/zero. This evidence demonstrates a discrepancy, not proof of a particular historical request's cause.
- Requirements: use Google Pacific dates including DST; discover a day with finalized, observed traffic; query property-authoritative totals independently of the 500-page sample; never manufacture zero counts from missing finalized responses; preserve private cron bearer, existing database table and published articles; record the actual source date.

## Phase B — narrow implementation

- Add a read-only finalized Search Analytics query with `dimensions:['date']`, `aggregationType:'byProperty'`, `dataState:'final'` across the last 10 Pacific days; select the most recent observed date with positive impressions.
- Request exact property and sample page data for that chosen day. Return a clear retryable 502/503 without writing when Google is unavailable, has no finalized traffic day, or returns inconsistent totals/page data.
- Reuse `gsc_snapshots` upsert and all current privacy, auth and source fields. No schema change, author edits, publishing, index submissions or invented traffic.

## Phase C — source verification

- Focused `036-gsc-snapshot-accurate-totals.test.ts` tests Pacific DST boundaries, newest available date despite click-sort order, malformed/impossible dates, and no fake-zero upsert; preserve R36 exact property-aggregate assertions.
- `036-article-agent-mcp.test.ts` continues to assert admin-only read-only Article Brain diagnostics and no unsafe publishing.
- Initial 14/14 focused tests passed in clean isolated worktree; `git diff --check` clean. **Full TypeScript, hosted build, release reviewer, and production cron acceptance remain separate checks.**

## Phase D — pending acceptance

- Recheck current origin/main and review diff, run required protected main guard and compile/CI, then only merge/publish an approved exact SHA through Lovable.
- After deployed source changes, invoke the authorized daily hook with cron authority (never expose its secret), compare `captured_for` and property clicks/impressions against Search Console for the same Pacific day, and verify Article Brain + SEO admin views on mobile.
- Earlier mistaken zero rows remain historical data; do not silently rewrite or delete them without a separately reviewed backfill strategy. Search Console indexing, GA4 and AdSense approval are independent and NOT proven by this change.

Official basis: https://developers.google.com/webmaster-tools/v1/how-tos/all-your-data and https://developers.google.com/webmaster-tools/v1/searchanalytics/query .
