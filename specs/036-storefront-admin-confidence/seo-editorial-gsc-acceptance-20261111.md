# Spec036 P1 — GSC editorial research safety / AdSense audit, 11 November 2026 MYT

## Observed source evidence
- OpenSEO project `2b3fc049-dca9-4815-be70-7c000433429f` is connected to the actual Google Search Console property `https://ilwirsports.app/` and GA4 `properties/539010945`. Read-only 28-day metrics (Oct11–Nov7): /futsal-kuala-lumpur 9 clicks, 393 impressions; /badminton-petaling-jaya 5/149; /blog/best-futsal-courts-kuala-lumpur 4/354.
- GSC URL Inspection (provider) returned / homepage submitted/indexed; /blog unknown; Obsidian article and /about discovered, currently not indexed; /privacy and /authors/yusuf-hatem unknown. Do not confuse sitemaps or app-local cron snapshots with Google indexing.
- GA4 organic 12 Oct–8 Nov: 61 sessions, 48 active users, 27 engaged sessions, zero configured key events. Prior same-length period: 29 sessions, 22 users.
- OpenSEO audit `fc583d1b-0a2d-49da-bec0-8c8cd0c97bc8` crawled 50 pages and found 46 issues: 5 heuristic thin content warnings, 8 slow responses, 13 too-long titles, 9 too-long descriptions, 8 too-short descriptions and 3 noindex pages. No confirmed Google policy violation follows automatically.
- In Gmail account nicknamed `youssefelkilany55` Google's 25 Oct AdSense email for publisher `pub-8601180242474373` says policy fixes are needed, but is generic; account-specific violation not in email. User's screenshot also generic. Current recommendation: **do not click Resubmit yet**.

## Narrow Phase B implementation in this branch
- `selectEditorialTopics` is a pure, tested selector for first-party query metrics; validates positive impressions, finite CTR/position, actual sport intent, PII/URL avoidance and caps/deduplicates source signals.
- Existing hourly Article Agent now stores ranked, classified real GSC research opportunities with `intent`, `sport` and explicit `next:improve_existing_page_or_research` instead of treating each matching keyword as a publish-ready post.
- **It does not publish new hub articles**. Product/source-specific auto publication remains under the original independent readiness/ownership/lease gates, with manual edit locks, revision backups and factual checks untouched. Source-backed autonomous daily hub writer is a separate P1 task requiring canonical, verified local facts, duplicate/crawl/consent quality gates and tests. Do not force numerical article quotas or violate scaled content abuse rules.
- Four related Vitest suites: **28/28 passed** after restoring original brittle source-inspection formatting; new selector suite 3/3. Scoped ESLint has no errors; existing inherited console warning remains. Review diff 0 blocking findings. Full 8GB TypeScript is running separately.

## Phase C/D hold
- GitHub Actions jobs fail before runner steps; investigation #30. Lovable source remains stale `cf4f48e` vs GitHub main `ee0cd8ab0`; issue #26. No safe deploy until synchronization and hosted checks pass. A49–A60 and earlier annotation acceptance remains partial; don't claim 60/60.
- Resubmit AdSense only after account-specific reason checked, genuine high-value content and trust/navigation improvements released, canonicals / real Google indexing tested, and policy attestation is actually true. Nov 16 calendar item is a **readiness checkpoint**, not automatic submission or promised date.
- Tracker: https://github.com/youssefelkilany44-rgb/ilwirsports-9756ead5/issues/33
