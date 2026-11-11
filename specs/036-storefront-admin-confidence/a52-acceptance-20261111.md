# Spec036 A52 — Home Staff Pulse error details and daily Article Agent truth, 11 Nov 2026 (MYT)

This is the user's existing A52 screenshot from the 60-item append-only ledger (owner browser comment on "Today at a glance"), **not new screenshot A61**.

## Requirements and acceptance evidence

| Screenshot request | Implemented in isolated source branch | Gate state |
| --- | --- | --- |
| "People hitting errors" should explain causes, person names, and times | Staff-wide counter uses `client_error_occurrences.occurred_at` instead of old first-created grouped error rows. It counts unique **signed-in** users within 2d and 7d, labels anonymous exclusions and keeps existing 5000-row honesty cap. An admin-only link opens existing `/admin/errors` with source, route, message, first/last seen and real per-occurrence history. The admin error page has an extra bounded, read-only, authenticated name lookup from just `profiles.id,display_name,username`; raw names never appear in staff-wide response and no contact data is queried. Existing PR #27 separately repairs bearer-auth MCP error-group drilldown. | SOURCE PARTIAL; admin browser and target DB proof pending |
| Show what article agent did each day | Admin-only home card reads actual MYT-day published **all-author** article count, separate run ledger statuses completed/failed/skipped, latest saved GSC snapshot and checkedAt timestamp. Missing/failing sections explicitly say unavailable, no fake zeros. Link to `/admin/article-agent` for detailed Google URL Inspection, source/hero/ownership review, draft locks and memory. No background publishing, keyword submission, autonomous job creation, private drafts or external writes performed by this card. | SOURCE PARTIAL; hosted CI and production UI pending |
| Ensure a real hourly daily agent and 5–10 articles/day, SEO/GEO/AEO/backlinks/Google analytics | **Not achieved.** A publication quota conflicts with quality and repo's mandatory one-editorial-piece-per-drip-slot rule; Google spam policies do not support low-value mass content. No job created or quota asserted. Independent live DB read-only verification shows three active pg_cron jobs: `ilwir-article-autopilot` hourly minute17, `ilwir-publish-scheduled-articles` every five min, `ilwir-session-articles` every ten min; in trailing 24h there were 24/288/144 successful cron executions respectively, zero failures in those run entries. This proves scheduling receipts, not successful article production. Actual recently published articles: one each Nov 3, 5, 7, 10; 10 Nov product and hero agent receipts completed, 9 Nov product skipped. Quality, humanizer, uniqueness, index observation and real traffic measurement are still mandatory. | OPEN for daily volume, SEO/AEO/GEO strategy and measurable results |

## Current source and tests
- Isolated `D:/app/ilwirsports2/_codex_work/spec036-home-agent-20261111`, branch `fix/036-home-agent-20261111` from main `ee0cd8ab0`.
- `src/lib/staff-pulse.functions.ts`: real occurrence-time windows; removes raw userId list from broad staff response.
- `src/components/home/HomeFeedDiagnosticsPanel.tsx`: admin-only navigation; honest known-signed-in counts; appended `HomeArticleAgentTodayCard` only with admin Staff Lens.
- `src/lib/article-agent-home-pulse.functions.ts`: `assertAdmin` first; independent read-only article/agent/GSC projections and MYT day window; `schedulerVerified:false` in the UI until target runtime schedule can be introspected. The above cron proof was independent admin SQL and is not injected into the app.
- `src/lib/admin-error-people.functions.ts` and `src/routes/admin.errors.tsx`: ≤80 UUID admin-only public name labels, user IDs only when in admin route; no email/phone or unbounded profile fetch.
- Tests: `026-staff-pulse.test.ts`, `026-staff-pulse-panel.test.tsx`, `036-home-agent-pulse.test.ts`, `036-home-error-people.test.ts`. Current focused runs **33/33 PASS** before minor descriptive copy change. Negative controls include non-admin denial before a DB read, invalid/81 IDs, failed DB, old deduped group with current occurrence, admin-only mount, MYT day and real published-vs-run distinction.
- Full 8GB TypeScript and scoped semantic ESLint exited 0, diff reviewer 0 findings at branch PR #32. A further focused 33/33 test pass includes the explicit GSC cron-snapshot provenance UI. No local build due owner PC memory law.

## Outstanding release / acceptance
- Current GitHub Actions account/runner failure [#30](https://github.com/youssefelkilany44-rgb/ilwirsports-9756ead5/issues/30) means hosted checks have not executed.
- Lovable source mismatch [#26](https://github.com/youssefelkilany44-rgb/ilwirsports-9756ead5/issues/26) means no safe production publication can be claimed.
- Staff authentication, admin/non-admin negative checks, mobile 320/375/768/1280, timestamps and individual occurrence drilldown, name lookup privacy, successful UTC/MYT calendar and actual GSC freshness must be tested on the deployed SHA.
- Never report 5/10 daily posts until actual quality-gated publications and indexed/traffic evidence exist. Keep A52 **PARTIAL**.
