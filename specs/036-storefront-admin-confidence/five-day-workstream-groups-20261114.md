# Spec 036 — November 10–14 owner annotations grouped by related workstreams

Date: 14 Nov 2026 MYT. Canonical owner annotations **A01–A109 (109 total)**: earlier O01–O19/N01–N16/S01–S02 (=37), 10 Nov A38–A48, 11 Nov A49–A69, 12 Nov A70–A91, 13 Nov A92–A102, 14 Nov A103–A109. The A102 seven screenshots are ONE broader requirement; A103–A109 are seven separate new comments. Derived R repairs and repeated clarifications are NOT extra owner annotations.

Source of owner wording: owner-37-acceptance-20261109.md, owner-43-verbatim-20261110.md, owner-48-acceptance-20261110.md, owner-59-acceptance-20261111.md, owner-69-arena-offline-goals-20261111.md, owner-82-annotations-20261112.md, owner-91-annotations-20261112.md, owner-95-annotations-20261113.md, owner-101-mvp-seo-20261113.md, a102-owner-annotations-20261113.md, owner-a103-a109-20261114.md, plus Continue Workflow Deployment and Continue Annotations Work handoffs. Status must follow live evidence, not old draft labels or counts.

## Phase A — eight related groups (no duplicate implementation)

| Workstream | Relevant owner IDs / prior source | Verified implementation or provider facts | Genuinely open acceptance | Next release order |
|---|---|---|---|---|
| G1 — Sessions, creator wizard, price/QR, sharing | A75, A88, A102–A107; legacy My Sessions/reuse | R75–R81/R102 split-host 2-level gate now live; staff ON, host OFF by default, 320/375/491 host toggle and step4 1H/2H/FULL price QA; one reusable QR paid/none all-free in source; A105 full-title slug + preserved old /join and review links live with canonical | Real opted-in free and paid host/member two-account creation/join/payment receipts and QR; session-card price strip A106 has no live configured session fixture; staff OFF/ON live control acceptance requires controlled owner flag toggle, must not switch current ON flag merely for test | P0 |
| G2 — Review, History, attendance and MVP/XP | A70–A81, A83–A86, A88–A89, A91–A92, A95–A100 | Public review/privacy-safe facts, MVP service-only DB guard and atomic settlement, 48h cron, some XP source/live ledger, History canonical review actions; PR/SQL R56–R63; no fake QR proof | Joined host and non-host vote/review in real ended session; +10 review/+40 review-attested attendance/leaderboard idempotence; winner bell/push/email recovery, host attendance authority and invalid legacy ballot; photo consent | P0 |
| G3 — Article Brain, SEO, Search Console, AdSense | A38–A39, A44–A45, A47, A93, A101; original article safety | Source-backed guides/IndexNow; eligible article cron configured; R68 AdSense review-only loader and R69 crawler-health HTTP200 live; 8-family GSC monitor; authored content protected; Google approval external | R67/R85 newest saved 0/0 snapshot can falsely hide finalized observed 2026-11-10 GSC 49 impressions. Article Agent 24/7 execution/quality and Google index observations, editorial source safety, actual AdSense decision, crawl coverage; no guaranteed indexing | P0–P1 |
| G4 — Store commerce & import/export | Original O/N store annotations, A40–A43 | Store/import staging, Apify/URL preflight, offers, health and payment audits have source coverage; price and checkout parity guards exist | Official current MY TikTok/Shopee import templates and real seller-center acceptance, rights/variant/stock provenance, Firecrawl linked project/scopes, no fake scraped goods, real guest/member checkout and discount entitlement | P1 / external |
| G5 — Clubs/venues/hubs/Golden Week | A90, A94 and R70–R74 owner hub/Ask comments; old Growth Atlas, prayer/venue map | Club public hubs and six Ask/club refinements in source, R70–74 live release receipts; validated vs hosted metric semantics separated in parts | Global regional Golden picker (GPS vs city), live bonus and reversal/reconciliation after review moderation, honest location/mosque/prayer/weather, home/play parity, mobile full club flows | P1 |
| G6 — Arena offline & sound | A53–A60, A69, A82, A87 and A83 audio follow-ups | Timer lower bound, offline service worker page recovery, nonoverlapping announcer, controlled EQ/compressor and 3 x 1.2s fulltime buzzer with safe max source/test | Real device loudness and local male voice availability, saved match state after restart and offline, noisy venue intelligibility, reduced motion/audio opt out. Browser cannot exceed hardware speaker limits | P1 / physical |
| G7 — Player identities & staff memberships | A108–A109 and R82–R84 diagnostics | A108 exact @username/UUID lookup preview, identity confirmation, admin UUID copy; A109 future automatic unique immutable handles, 42 old usernames repaired with permanent aliases (R83), last NULL handle corrected (R84); 170 profiles preserved with unchanged UUID-set checksum; no short/NULL/duplicate handles; R82 effective HitPay mode truth | Actual authorized grant/revoke mutation not executed by QA; payment rail is LIVE in runtime and must never be treated as sandbox for tests; no intentional paid transaction | R83/R84 complete, E2E grants external gate |
| G8 — Admin UX, branding, telemetry & release discipline | A46, A48–A52, old PCC/directory/analytics, P0 preview-auth, MCP/CI | Many responsive admin and source guard improvements, some live reviews. Brand OG/PWA assets and current deployment can be inspected; role gates should remain strict | Full five SEO tabs, branding/social assets staged-vs-live, editor public article view, attributed authorship, admin user directory wide columns, store/PCC Growth Atlas mobile and error drilldowns; hosted CI runner and external provider QA | P1–P2 |

## Phase B — current selected slice: R85 GSC observed truth
- Root cause: GSC finalized 9 Nov 51 and 10 Nov 49 impressions from connected OpenSEO, while gsc_snapshots still has 11 Nov/12 Nov premature cron 0/0 rows saved BEFORE finalized-day code release. Latest-by-date UI/MCP wrongly displays 12 Nov zero.
- Read-only R85 fix: 30 most recent rows, preserve raw stored history, display last day with observed nonzero impressions and explicitly report newer zero-only saved rows as UNVERIFIED, not genuine zero traffic or no indexing. Apply consistently to admin Article Agent, Home article pulse, MCP article-agent status/editorial overview and weekly report. No GSC creds, article changes, new provider fetch or DB writes.
- Actual Google Search is Pacific-dated, and submitting a sitemap/recrawl or IndexNow to its supported engines cannot guarantee Google indexing. AdSense script working is not Google approval.

## Phase C/D gate contract for every group
A. Read verbatim owner notes + current source/DB, deduplicate IDs, name observable acceptance criteria and privacy/payment boundaries.
B. Apply narrow changes in isolated worktree; tests (incl SQL PGlite, role/negative and mobile where relevant), safe rollback.
C. TypeScript 8192MB, protected prepush guard + diff review, normal GitHub PR/merge (no force), exact Lovable source SHA, publish and check x-deployment-id on BOTH domains. No local production build without explicit owner request.
D. Live Chrome guest/host/member 320/375/491/desktop, provider receipts, cron actual execution, migration tracking, no invented users/payments/rewards, update Spec036 checkboxes only when proof exists. No promise of all 109 fully accepted while outstanding third-party and physical gates remain.

## Five-day immediate sequence
1. R84 final-user repair live receipt and 320/375/491 profile QA; reconcile R82/R83/R84 and A105/A109 as complete in ledger.
2. **R85 GSC presentation truth** (this release): tests -> PR -> Lovable -> Article Agent MCP/Chrome validation. Keep historical zero rows auditable.
3. G1 controlled host/participant free fixtures, A106 tier chips and staff-ON retention; paid only with sandbox isolation or secure read-only tests (production HitPay is live).
4. G2 real joined review/MVP votes with explicit role and XP outcomes, privacy and notification negative tests; no fabricated records.
5. G3 Article Brain cron and indexing-source quality; then G5/G4/G6/G8 group releases. For each, record exact OPEN tasks rather than claiming full completion.

Official policy references:
- https://developers.google.com/webmaster-tools/v1/searchanalytics/query
- https://developers.google.com/search/help/crawling-index-faq
- https://developers.google.com/search/docs/essentials/spam-policies
- https://support.google.com/adsense/answer/12170222
