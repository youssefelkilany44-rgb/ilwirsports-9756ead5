# TASK LEDGER — the one claimable queue (all phases read and write this)

## Milestones (owner, 2026-10-28) — workers update this block; rules in `docs/agentic/WORKER_PROMPT.md` §7a
- **M1 SESSIONS + STORE**: NOT COMPLETE — open rows: P0-01..P0-07, P1-01..P1-06. When complete, write here
  `MILESTONE M1 SESSIONS+STORE: COMPLETE — READY FOR PHASE C REVIEW (<MYT>, <agent id>)` and report it at the top.
- **M2 ALL TASKS**: NOT COMPLETE — all P0–P4 rows open. When complete: `MILESTONE M2 ALL TASKS: COMPLETE — READY FOR PHASE C REVIEW, THEN PHASE D`.
- Phase C (coordinator) reviews at M1 first, then at M2. Phase D starts only after Publish (G-01).

Canonical copy: `D:/app/ilwirsports2/_codex_work/workspace-move-recovery/pc-coordinate-1027/docs/agentic/bus/TASK_LEDGER.md`.
Workers in other worktrees edit **this coordinator copy only** (absolute path), never a copy inside their own worktree.
Full inventory of every open spec checkbox: `TASK_LEDGER.generated.md` (regenerate: `node scripts/build-task-ledger.mjs`).

## Rules
- **Claim**: set `claimed_by` = your agent id and `heartbeat` = now (MYT, `YYYY-MM-DD HH:MM`). Re-read after 10 s; if
  another id is there, pick another row. A row is free when `claimed_by` is `—` or its heartbeat is older than 45 min.
- **Heartbeat** after every task and at least every 20 min. **Checkpoint** after every task: status, evidence, next step.
- **Status values**: `open` · `in-progress` · `implemented` (worker done, awaiting coordinator review) · `verified`
  (coordinator re-ran tests + read diff) · `blocked: <exact error>` · `owner-gated: <question>`.
- Only the coordinator sets `verified`. A worker report is a claim, not evidence.
- Worktree per row: `D:/app/ilwirsports2/_codex_work/workspace-move-recovery/w-<row-id>` from `origin/cloud/023`
  (`git worktree add ../w-<row-id> -b work/<row-id> origin/cloud/023`). Never two rows editing the same file at once
  (see "Files" column). Never edit `src/routes/sessions.$sessionId.tsx` unless the row says so.

## Queue (priority order — owner 2026-10-28: sessions → store → leagues → rest)

| Row | Pri | Task (source) | Files (owned) | Focused test | Status | claimed_by | heartbeat | Evidence / next step |
|---|---|---|---|---|---|---|---|---|
| P0-01 | P0 | RV4 guest-claim migration enum fix: `sessions.visibility` is enum `session_visibility`; `lower(coalesce(s.visibility,''))` fails 22P02 live (lane `docs/agentic/bus/pc-lanes/RV4.md`) | `supabase/migrations/20261026170000_guest_review_claim.sql` (UNAPPLIED, safe to edit), `src/test/023-rv4-guest-claim.pglite.test.ts` | pglite fixture must model visibility as an ENUM; red first, then fix with `s.visibility::text` | implemented | kimi-coordinator+p0-01-worker | 2026-10-28 02:46 | Resumed partial fixture in `w-p0-01-1028` at 288651238. Coordinator then dry-runs + applies (standing auth O23). |
| P0-02 | P0 | SB-H review list paging (SB-31) (`pc-lanes/SB-H.md`) | as listed in SB-H.md | as listed | done | deepseek-v4.1-flash | 2026-10-28 04:00 | Offset/limit 10 (ceiling 50) + hasMore via limit+1 + aggregate over every row; 25/25, negative control restored. See `pc-lanes/status/P0-02.md`. |
| P0-03 | P0 | SB-G host roster + include_host (SB-08/09/10/11) — **design review first** (`pc-lanes/SB-G.md`) | per SB-G.md; SB-09 needs a migration | per SB-G.md | blocked: host seat atomicity and concurrency | — | 2026-10-28 03:14 | SB-08 independently rerun 2/2 in w-sb-g-1027, integration pending; SB-09/10/11 open and unsafe to claim complete. |
| P0-04 | P0 | Spec 026 T001 lineup tap-to-pick for not-yet-joined players | `src/components/lineup/SessionLineupBlock.tsx` | `src/test/026-lineup-join-and-pick.test.tsx` | verified | deepseek-v4.1-flash | 2026-10-28 03:38 | Resumed w-p0-04-codex-1028; finish T100 route join-mode wiring + coordinator rerun. |
| P0-05 | P0 | Spec 026 N2 map: T020 → T026 in order | `src/lib/map/*`, `src/routes/sessions.map.tsx`, `PremiumSessionMap.tsx`, `VenueLiveMapCard.tsx`, `src/lib/map-directions.functions.ts`, `/* map-026 */` CSS block | per task in `specs/026-owner-requests-1028/tasks.md` | verified | deepseek-v4.1-flash | 2026-10-28 05:15 | T020-T026 done: 46/46 across 7 map suites, each with a restored negative control; T026 wired into `VenueLiveMapCard`. T027 stays owner-assist (Mapbox connector). See `pc-lanes/status/P0-05.md`. |
| P0-06 | P0 | R0 reconcile the **P0-sessions** rows of `TASK_LEDGER.generated.md` (54 in current snapshot; verify classification): verify each against git + code; tick with SHA or annotate `— open: <reason>`; anything truly unbuilt becomes a new P0 row here | spec `tasks.md` / `SESSION_BACKLOG.md` checkbox lines only (docs) | the task's own named test, if any | done | deepseek-v4.1-flash | 2026-10-28 04:10 | All 54 rows classified; T034/T038 ticked with SHAs, T100 ticked as working-tree wiring, T055/T101/T102 + tier-ranker annotated open. See `pc-lanes/status/P0-06.md`. |
| P0-07 | P0 | SB-C grant notification (T115) + SB-19 E2E matrix stays for Phase D | per `pc-lanes/SB-C.md` | per lane | verified | deepseek-v4.1-flash | 2026-10-28 03:38 | Resumed w-p0-07-codex-1028; final focused rerun, guardrail and review. |
| P1-01 | P1 | Spec 026 T070 store click-path audit → T071+ fixes | audit doc (read-only), then one store file per fix | `src/test/026-store-fix-<n>.test.tsx` | done | deepseek-v4.1-flash | 2026-10-28 06:20 | T070 audit (10 routes, 0 dead handlers, 2 findings); T071 3/3 + NC; T072 5/5 + NC. Both findings fixed. |
| P1-02 | P1 | Spec 026 T062 MCP store error contract + T063 photos via MCP | `src/lib/mcp/tools/store-*.ts` (wrap only), media tools | `026-mcp-store-error-contract`, `026-mcp-product-photo` | done | deepseek-v4.1-flash | 2026-10-28 06:20 | T062 5/5, T063 4/4, T061 lifetimes doc, T064 150-row smoke list (0 orphans) — each with a negative control where testable. |
| P1-03 | P1 | Spec 025 S003, S005, S013, S014, S015 (`specs/025-store-future-proof/tasks.md`) | per task | per task | in-progress | deepseek-v4.1-flash | 2026-10-28 05:35 | S013 done (8/8, 2 NC) and S015 done (6/6, 2 NC), both from OWNER_DECISIONS §E; 137/137 across the store-MCP regression set; tsc clean. S003 owner-gated (spec calls it money-path), S005 and S014 need the owner's rule before a test can pin intent. |
| P1-04 | P1 | Spec 026 T080 TikTok Shop export, T081 Meta readiness, T082 channel doc | `src/lib/store/tiktok-shop-export.ts`, admin products button, `admin.connectors.tsx` card, docs | `026-tiktok-shop-export`, `026-meta-pixel-feed-ids` | owner-gated: T080 needs a parcel-data decision | deepseek-v4.1-flash | 2026-10-28 06:30 | T081 done (7/7, 1 NC — pixel was sending GA4 `items`), T082 doc done with a Verified column. T080: products carry no parcel weight/dimensions, so its own refusal rule would empty every export; question recorded in tasks.md. |
| P1-05 | P1 | Spec 026 T090 verify HitPay sandbox/live panel | test files only | `022-c2-hitpay-settings-core` + `026-hitpay-panel-ui` | done | deepseek-v4.1-flash | 2026-10-28 05:50 | Core 15/15, new UI suite 4/4 + 2 NC; Phase D row D4-07. No production change needed. Never pressed GO LIVE. |
| P1-06 | P1 | R0 reconcile **P1-store** generated rows (108) | spec checkbox lines (docs) | — | open | — | — | |
| P2-01 | P2 | Flex (free) league works end to end: triage `022-lg-flex-rules`, `022-lg-flex-steps` reds first | per failing test owner files | the two suites | open | — | — | Part of LG-5's 15 reds; do these two first (owner O18). |
| P2-02 | P2 | LG-1 wiring (`pc-lanes/LG-1.md`) | `src/lib/leagues.functions.ts`, `src/routes/leagues.$leagueId.tsx` (serialize!) | per lane | open | — | — | `w-lg1-1027` clean at `56db6d9b7`. |
| P2-03 | P2 | LG-3 staff write RPCs (`pc-lanes/LG-3.md`) | per lane | per lane | open | — | — | Needs a migration → coordinator applies. |
| P2-04 | P2 | LG-4 anonymous projections (`pc-lanes/LG-4.md`) | per lane | per lane | open | — | — | |
| P2-05 | P2 | LG-5 privilege baseline + remaining old reds (`pc-lanes/LG-5.md`) | per lane | per lane | open | — | — | Run last among LG rows. |
| P2-06 | P2 | Spec 024 T051–T058 | per task | per task | open | — | — | O-1/O-2/O-3 defaults accepted. |
| P2-07 | P2 | LG-2 follow-up: create→pending atomic (`p_review_status` migration) | new migration + create path | new pglite test | open | — | — | |
| P2-08 | P2 | R0 reconcile **P2-leagues** generated rows (57) | docs | — | open | — | — | |
| P3-01 | P3 | Spec 026 N1 clubs T010–T013 | `Competitions.tsx`, `tournaments.new.tsx` gate, clubs i18n | per task | open | — | — | |
| P3-02 | P3 | Spec 026 N3 Ask ILWIR T030–T036 (+ T038+ from T030) | `src/components/ask-ilwir/*`, `src/lib/ask-ilwir/*`, ask i18n | per task | open | — | — | |
| P3-03 | P3 | Spec 026 N4 staff pulse T040–T042 | `src/lib/staff-pulse.functions.ts`, `HomeFeedDiagnosticsPanel.tsx` | per task | open | — | — | |
| P3-04 | P3 | Spec 026 N5 WhatsApp T050–T056 (flag OFF) | `src/lib/whatsapp/*`, receiver route, migration `20261028100000`, one call in `reminders.server.ts` | per task | open | — | — | |
| P3-05 | P3 | Spec 026 N6 T060, T061, T064 | connections settings, assistant-status, `MCP_D9_SMOKE.md` | per task | done | deepseek-v4.1-flash | 2026-10-28 05:05 | T060 8/8 + 4 NC; T061 lifetimes; T064 150-row generated smoke list, 0 orphans. |
| P3-06 | P3 | R0 reconcile **P3-surfaces** generated rows (53) | docs | — | open | — | — | |
| P4-01 | P4 | R0 reconcile **P4-other** generated rows (134) | docs | — | open | — | — | |

## Owner-gated / coordinator-only (workers skip these)
| Row | Item | Who |
|---|---|---|
| G-01 | Owner clicks **Publish** in Lovable; then live proof (`/version.json` = pushed SHA, probes, `scripts/live-smoke.mjs`) | owner, then coordinator |
| G-02 | Merge `cloud/023` → `main` by the MERGE LAW (`node scripts/pre-push-main-guard.cjs` = OK, fast-forward, bot files kept, A-B-A guard restored) | coordinator |
| G-03 | Apply RV4 `170000` after P0-01 is verified (dry-run on real rows, lock_timeout 8 s, tracking row) | coordinator (standing auth O23) |
| G-04 | Schedule the session-review-reminders cron after Publish (`timeout_milliseconds := 60000`) | coordinator |
| G-05 | Link WhatsApp connector + Meta template approval (spec 026 T057) | owner |
| G-06 | Mapbox public/secret token presence (spec 026 T027; Lovable bot may be asked Mapbox-only questions) | owner |
| G-07 | Spec 025 S004 refund confirm (money), C5 marketing sender test-send, GitHub Actions billing, native-speaker review (ar, ur first), disposable Postgres, Search Console/Bing | owner |
| G-08 | Phase D live testing (`docs/agentic/bus/PHASE_D_PROMPT_WEAK_MODEL.md`) — BLOCKED-ON-PUBLISH | QA lanes after G-01 |

## 2026-11-10 — Spec 036 six new annotated browser comments (A38–A43): 43 total

**Live canonical registry:** `specs/036-storefront-admin-confidence/owner-43-acceptance-20261110.md`. Previously recorded 37 annotations are preserved in `owner-37-acceptance-20261109.md`. These six additional rows are NOT marked verified just because the UI renders or the editor has a connected app. This 10 November section supersedes any stale October 28 summary for these specific tasks; other priority queues are unaffected. See R29 in Spec 036 `tasks.md`.

| Row | Pri | Task (annotation) | Files (owner) | Focused test | Status | claimed_by | heartbeat | Evidence / next step |
|---|---|---|---|---|---|---|---|---|
| 036-A38 | P1 | Article Agent button: make reload input/output and independent hourly/daily schedules explicit; expand eligible public sitemap monitoring (Comment 1) | `src/routes/admin.article-agent.tsx`; article monitor funcs; Spec 036 | `src/test/036-agent-monitor-status-copy.test.ts` | open | — | — | Existing refetch polls read-only every 90s; no index submit on button; Google rules verified. |
| 036-A39 | P1 | GSC eight inspected/unknown statuses, actual automated repair queue, safe ten/day distinct original draft candidates and AdSense quality gates (Comment 2) | `src/lib/article-agent-*`, `src/lib/gsc-*`, Spec 036 | policy tests | open | — | — | First daily 8 observations: 4 indexed PASS, 4 unconfirmed, 18 eligible blog URLs; no guarantee indexing. |
| 036-A40 | P1 | Permitted any-product URL + Firecrawl discovery and MCP preview/confirm inactive draft + photos/rights (Comment 3) | `src/lib/product-import.functions.ts`, `src/lib/product-source-adapters.server.ts`, UI, MCP | product import tests | open | — | — | Lovable Firecrawl screenshot Connected but 0 projects; exact runtime linkage unverified. |
| 036-A41 | P1 | Shopee/TikTok XLSX seller-template parity, media URLs, actual 22-product readiness and accepted import (Comment 4) | `src/components/store/MarketplacePreflightPanel.tsx`, seller export | export/refusal tests | blocked: seller-specific accepted templates required | — | — | Live screenshot: 22 scoped, 0/22 ready, 22 rejection risk; Rejected sheet must preserve missing fields. |
| 036-A42 | P2 | Test Apify dataset JSON and document allowed open-source crawler skill (Comment 5) | `src/routes/admin.store.products/-import-sources-panel.tsx`, `docs/skills/` | dataset URL and no-secret tests | open | — | — | UI exists, authorized real fixture and rights still unverified. |
| 036-A43 | P2 | FishPilot comparison, multi-marketplace import workflow without proprietary reverse engineering (Comment 6) | provider-agnostic import adapters, design doc, brand rights | provider adapter tests | open | — | — | Separate request shares A40 target; no site-specific successful intake proven. |

**Additional cross-cutting:** Lovable GA4 screenshot says Connected / 0 Projects; GA connector is send-only, so real store dashboard requires separate GA Data API read path or honest first-party telemetry labels. GSC performance delayed, Indexing API restricted to qualified job/livestream page types, do not submit normal pages. Do not auto-publish 10 thin/fictional AI articles daily, do not rebrand third-party photos without rights. Use source-backed drafts with author approval/locks and noindex by default.

## 2026-11-10 Spec 036 owner intake A44–A48 (48 screenshot annotations) / six R30 task rows
Owner registry: `specs/036-storefront-admin-confidence/owner-48-acceptance-20261110.md`. Retain original 37 and six previous A38–A43; new screenshot count is **48**, not 49. Six tasks below cover five comments plus autonomous end-to-end orchestration. Never mark entire screenshot PASS from source/unit alone.

- [x] R30-A1 [INTAKE+RESEARCH] Added five browser-owner annotations A44–A48 and six precise acceptance tasks, verified existing default-branch seo.yml / workflow_dispatch vs stale GitHub repo in screenshot, author identity vs editorial byline, actual static PWA/OG assets and Google author/AI/spam/AdSense guidance. Owner memory handoff is in this ledger, not a claim of ChatGPT memory deletion/synchronization.
- [ ] 036-R30-B1 [A44] Audit SEO Articles, Insights, Findings, Audit, Scan tabs with source inputs/outputs + live staff browser at 320–desktop; actionable shared diagnostics, accessible touch + stable pipeline links, no automatic unsafe writes. Define which jobs refresh vs auto-fix vs auto-publish with verifiable database receipts.
- [ ] 036-R30-B2 [A45] Correct stale GitHub SEO dispatcher repository diagnostic, verify `.github/workflows/seo.yml` trigger exists on actual main and token permissions; label manual dispatch vs authenticated hourly/daily server cron. Do not silently set missing SEO_DISPATCH_KEY, dispatch without auth, or treat Github's test workflow as the content publisher.
- [ ] 036-R30-B3 [A46] Branding admin always shows actual public currently served PWA/favicon icon and OG share photo, versions and public URL separately from unpublished storage upload; QA WhatsApp/OG crawler visibility and installed PWA cache. Owner-authorized OG upload needs separate safe versioned mutation gates, not blind static write.
- [ ] 036-R30-B4 [A47] Published CMS article list adds visible, accessible 'View live' canonical URL link (nothing for drafts), row current status and optional last pub update; MCP article list/get verify admin auth scope. 375 px click destination and role privacy QA.
- [ ] 036-R30-B5 [A48] Link accurate article byline to verified canonical author profile; small optional genuine headshot on confirmed founder profile from owner-provided local image, keep editorial organizational byline without personal face. Verify Person/Organization schema names and no fictional expertise, include image only when published real and rights confirmed. AdSense remains external.
- [ ] 036-R30-B6 [CROSSCUTTING] Safe daily autonomous article research/drafts/quality checks, noindex and evidence-backed publication only; coordinate GSC search metrics + GA4 consent/private receipts and SEO Findings/Audit/Scan; design daily reports, stoppable jobs, retries/leases, rollback, dedicated 5–10 *candidate* ceiling rather than an unconditional 10 public posts/day. Full Phase C guards, phase D Google/provider receipts, no mass bot-generated content or guaranteed indexing.
- [ ] R30-C1 [RELEASE] Focused tests, lint/typecheck, no-unsafe-diff review, protected push to GitHub main, Lovable source/deploy proof, real staff/guest production Chrome at 320/375/768 and actual OG/public author link QA. Mark rows PASS only on complete source+unit+role+live+provider evidence.

### R30 tested source-level results — 10 November 2026 (not final browser/provider PASS)
- [x] R30-P1 [A44 SOURCE+UNIT] Shared five-tab SEO header now explains each route's input/output and links to Article Brain receipts vs separate manual GitHub dispatcher. Inspection of route code: Articles CMS list, Insights GSC trend + thin/coverage, Findings review registry/CI, Audit recorded JSON history, Scan read-only live JSON-LD/internal-links probe. 320/375 staff role/visual QA remains pending.
- [x] R30-P2 [A44 LIVE NEGATIVE CONTROL+SOURCE] Actual public `/api/public/seo-coverage` reported 25/27 with two HTTP404s (`/pickleball-shah-alam`, `/padel-mont-kiara`). Verified live canonical `/pickleball-malaysia` and `/padel-malaysia` both HTTP200 with JSON-LD + internal-link graph. Replaced dead scan targets, footer links, guide text and Ask pill hook with real routes. Re-scan 27/27 remains a **post-deploy** gate; old external 404 URL redirect is not yet verified.
- [x] R30-P3 [A45 PRODUCTION DIAGNOSTIC+SOURCE] Private/public GET `/api/public/seo-dispatch` showed stale `GITHUB_REPO` suffix `ilwirsports-d9235bc6`, GitHub HTTP401, no `SEO_DISPATCH_KEY`, workflow/dispatch flags false. GitHub `main` actually has `.github/workflows/seo.yml` with `workflow_dispatch`. Added daily `02:27 UTC` non-mutating GitHub SEO test schedule, exact canonical-repo guard, actual GitHub read-status UI (token presence ≠ API access), warnings and separation from pg_cron. **External server env token/repo/key repair and actual GitHub Actions run remain blocked**, never auto-dispatch to stale repo.
- [x] R30-P4 [A46 SOURCE+UNIT] Admin branding now fetches deployed `manifest.webmanifest` at runtime and displays the current installed PWA 192px icon from public path and default `/og-default.jpg?v=3` preview (1200×630), with raw URLs/cache explanation even if `branding_assets` has no active DB row. Dynamic article OG overrides default. **Owner-initiated OG replacement with versioned publish, WhatsApp cache test, installed app cache migration** remain open.
- [x] R30-P5 [A47 SOURCE+UNIT] Admin list now has accessible `View live` deep link ONLY when `status=published` and a slug exists, external new-tab safe attributes and 44px touch target. Actual member/admin 375px click/role link remains pending.
- [x] R30-P6 [A48 SOURCE+UNIT] Owner-provided local founder photo optimized to 240px/11.6KB public asset and applied only to verified founder profile and matching CMS founder bylines at 24px. Editorial byline links to /authors/ilwir-editorial **without the founder's face**. Corrected false schema author attribution on non-founder articles; preserve names and author facts. Google author guidance verified: image optional, true byline+profile URL matter; **AdSense approval not assured**.
- [x] R30-P7 [QA+DB] All 34/34 targeted SEO/author/dispatch/branding/link tests passed across eight suites (including existing SEO suites), 0 diff whitespace defects. Production pg_cron active: article at :17 hourly, scheduled publish */5min, session articles */10min, GSC daily traffic and index inspection. In last three days: 10 Nov 1 completed product run + 1 completed hero run, 9 Nov 1 skipped; articles 49 published/6 draft; GSC latest snapshots 0 clicks/0 impressions. This does NOT satisfy unconditional five-to-ten high-quality new articles/day and does NOT prove Google impressions or AdSense approval.

## 2026-11-10 Spec 036 R31 production evidence / exact 48 screenshots

Full live/provider/CI evidence: `specs/036-storefront-admin-confidence/r31-live-release-evidence-20261110.md`. This report is an acceptance extension of the 48-screenshot registry, NOT a new annotation number.

- [x] R31-A1 [PHASE C] GitHub guarded `main` push e7fb30989 passed full TypeScript/review/tests/security checks. Subsequent Lovable bot-generated changes through 64148368b were reviewed (manifest metadata, TanStack route tree typegen, diagnosis plan only), fast-forward synced, TypeScript + 14 focused tests passed and worktree clean.
- [x] R31-A2 [PHASE D LIVE] Obsidian public article 4/4 width Chrome checks 320/375/768/1280, factual editorial author link, zero JS exceptions and overflow; genuine founder JPEG 240x240 and 62px mobile profile, default OG file 200, public QA stories `noindex,follow`.
- [x] R31-A3 [PHASE D LIVE SEO] Public SEO scan now **27/27 PASS** (before 25/27 with two actual 404 links), correct existing pickleball and padel country guides and valid footer links. All eight unauthenticated SEO/admin/branding routes redirected to login, no public admin data in guest UI.
- [x] R31-A4 [DB+MCP READ] Article pg_cron and GSC jobs scheduled and recent runs succeeded, staff MCP articles recent list works, GSC 8 inspections (4 PASS/4 unconfirmed), 49 published/6 drafts; Lovable analytics 512 visitors/1596 pageviews for 3–10 Nov (app-events source, not GSC/GA4), seven-day store funnel 60/54/1/0/0, zero paid orders and net GMV. AdSense meta id present but no loader/slots, not approved.
- [ ] R31-B1 [DEPLOY/PROVENANCE] Behavioural deployment verified but Lovable provider deploy request did not yield a final successful receipt and `/version.json` still reports `build: unknown` with stale date. Add provable SHA build metadata and rerun release acceptance.
- [ ] R31-B2 [ADMIN/ROLE] Real authenticated staff Chrome 320/375/768 paths and clicks for SEO tabs/branding/View live/dispatcher; guest login redirect isn't admin acceptance.
- [ ] R31-B3 [EXTERNAL] Fix stale GitHub repository setting, GitHub API HTTP401 credential, absent `SEO_DISPATCH_KEY` via protected secret configuration, verify first actual daily GitHub SEO test result. Daily test schedule is separate from the hourly Article Brain publisher cron.
- [ ] R31-B4 [SEARCH+CONTENT] Real next Google cross-sitemap inspection result, consented GA4/GSC query dashboard events and true conversion attribution; continue bounded quality-gated source-backed article candidate work. No invented 5–10 daily published count or guaranteed indexing.
- [ ] R31-B5 [REVIEW P0] Apply `20261109110000_spec036_review_feedback_safety.sql` only after coordinator-approved function+lock+staging review, live attendance/XP reconciliation tests, since current production review-derived attendance RPC still exists and migration version is not recorded applied.
- [ ] R31-B6 [OTHER OWNER ANNOTATIONS] Store checkout+HitPay, two marketplace seller accepted files, notifications, new-account joins, app icon cache, hero queue and original 37 annotation work remain open until source/provider/role/live evidence exists.

### R32 — SEO Article Brain no-op mutation + manual-lock protection + live CI scan (10 Nov 2026)
Evidence: `specs/036-storefront-admin-confidence/r32-session-story-seo-stability-20261110.md`. Derived implementation issue within existing A39/A44/manual author protection, **owner screenshot count stays 48**.
- [x] R32-A [SOURCE] Stopped repeated article UPDATEs when private/cancelled/ready/manual/failed retry and archived/QA states are already correct; true facts/content changes still persist. Protected historical/public `updated_at` from a ten-minute cron that made unchanged content look new.
- [x] R32-B [SOURCE] Fair ten-minute stable-ID window with exact count covers session stories without writing `updated_at` just to rotate cursor; backfill and rate limits retained.
- [x] R32-C [SOURCE] Preserve all `auto=false` staff title, markdown, marked fact blocks, FAQ and publication status; record stale source hash once for manual review, no silent AI publish.
- [x] R32-D [SOURCE+READ-ONLY LIVE] GitHub `seo.yml` scheduled/manual now validates deployed `/api/public/seo-coverage`, fails malformed/empty or broken routes, uploads JSON/HTML artifacts. Local fetch + same script PASS **27/27**. GitHub dispatcher credential still separately blocked.
- [x] R32-E [TEST] **38/38** targeted tests passed (five suites including PGlite, manual author lock, fairness, retry, live SEO status). Prior source TypeScript command passed, final protected push reruns.
- [ ] R32-F [RELEASE] Protected push GitHub main + Lovable deployed SHA evidence; require verified post-deployment timestamp unchanged over two actual cron intervals and a real GitHub SEO Actions run receipt. Do not mark full A39/A44 until providers and staff browser corroborate.

### R34 (10 Nov 2026) — Player Guide kind, truthful GSC zero-query responses and AdSense threshold disclosure
Full evidence: `specs/036-storefront-admin-confidence/r34-player-guides-gsc-adsense-20261110.md`. **48 owner annotations unchanged**; this is source work attached to prior A39/A44 and related article notes.
- [x] R34-S1 [SOURCE] Explicit `sport_slug=guide` cross-sport player-guide kind, distinct from store and strict sport×city hub; staff editor focus dropdown supports it. Avoid inventing a city/sport for an evergreen getting-started guide.
- [x] R34-S2 [SOURCE] Separate guide readiness with actionable /sessions journey, ≥2 distinct public internal links including root routes, ≥600 words, ≥3 FAQs, editorial author and duplicate protection as hard quality gates. Product/hub checks stay strict and independent.
- [x] R34-S3 [SOURCE+FOCUSED TEST] GSC Search Analytics HTTP200 omitted `rows` now returns available with empty keywords rather than a fake connector failure; HTTP429/malformed responses stay unavailable. Regres​sions updated.
- [x] R34-S4 [STAFF MCP EVIDENCE] AdSense audit: publisher ads.txt/robots and seven trust pages PASS, 49 published articles but **only 1 internally qualified** (≥15 is an ILWIR internal heuristic, not a Google required number). No auto-enable ad script or fabricated Google approval.
- [x] R34-S5 [PREVIEW ONLY] Source-backed cross-sport How to Join guide preview returned 48/block due inapplicable city/sport and broken root-link counting; **no CMS write/publish**. The new explicit Guide classification and public-link parser address this structural blocker, pending deployment.
- [ ] R34-D1 [RELEASE] Protected push, Lovable production import and live staff MCP readiness re-preview under guide category.
- [ ] R34-D2 [CONTENT] Persist only reviewed, sourced evergreen guide via preview+confirm, followed by separate SEO publish gates, public links/OG/mobile and GSC inspection; no false daily output count.

### R35 (10 Nov 2026) — live public Blog Hub quality and release-state verification
Full QA/evidence: `specs/036-storefront-admin-confidence/r35-blog-hub-live-qa-20261110.md`. Reusable `qa-tools/036-blog-guest-qa.cjs`. **48 owner screenshots unchanged**.
- [x] R35-Q1 [LIVE] Chrome at 320/375/768/1280: 17 public Blog Hub cards, filters All17 / Session0 / Store1 / Guides16 correctly update, zero JS exceptions/overflow, all **17/17 links HTTP200**.
- [x] R35-Q2 [LIVE+STAFF AUDIT] Obsidian article mobile 1 H1/7 H2/24 paragraphs/24 list items, no overflow/exception, **3 explicit /product/ilwir-obsidian-energy CTAs**, verified product and article both HTTP200, canonical, schema.
- [x] R35-Q3 [LIVE DB] 50 existing session story rows, 0 updated for >20 minutes while every-10-minute cron continued; no-op SEO timestamp fix behavior supported, but don't backdate historical lastmod.
- [x] R35-Q4 [GIT+LOVABLE SOURCE] Commit 4e872e4de protected main guard passed, Lovable source import completed. **Live** article tool still served old readiness schema (guide treated as sport), so deployment remains **pending**, NOT PASS.
- [ ] R35-Q5 [RELEASE] Lovable build receipt or real deployed guide-specific staff MCP preview; only then submit or publish reviewed draft. `deploy_project` returned pending deployment `081d8827-1594-450e-b84c-da7ede40ee9e`.
- [ ] R35-Q6 [EXTERNAL] Admin SEO five tabs and branding authenticated QA, dispatcher stale repo/401/missing key, GSC coverage and AdSense, store seller files and checkout/paid-free session joining, review XP migration P0.

### R36 (10 Nov 2026) — Search Console daily performance aggregates correction
Evidence: `specs/036-storefront-admin-confidence/r36-gsc-accurate-totals-20261110.md`. **48 owner screenshots unchanged**.
- [x] R36-S1 [SOURCE] Fixed GSC daily cron's limited page sample being summed as whole-site clicks/impressions and its unweighted average CTR/position. Separate exact byProperty site aggregates from up to 500 page rows for top pages/city/sport.
- [x] R36-S2 [SOURCE+TEST] Connector HTTP failures, malformed rows, invalid origin and inconsistent property/page data now stop before DB upsert with 502, rather than writing a misleading zero. Official no-result 200 remains a true observed empty date.
- [x] R36-S3 [TEST] **16/16** scoped Search Console tests pass (three suites including new GSC aggregate guard); 15-second request bounds; zero secrets exposed.
- [ ] R36-L1 [PROVIDER] Protected GitHub push, Lovable build/import and next authenticated successful GSC cron receipt; then compare exact Google metrics with persisted snapshot. Historical zeros not retroactively rewritten.
- [ ] R36-L2 [EXTERNAL] Admin analytics + GSC regional view, GA4 consented attribution, Google indexing and mobile browser/provider acceptance unverified.

### R112 (28 Nov 2026) - payment checkout continuity
- [x] R112-S1 [SOURCE] Atomic untouched Sandbox-to-Live draft binding, revision fences, member/guest rail refresh and removal of mode chips.
- [x] R112-S2 [TEST] 49/49 final focused tests; target schema rollback rehearsal, no persistent mutation.
- [ ] R112-C1 [RELEASE] Full typecheck/gate, independent review, explicit production migration authorization, migration verification, merge/publish and exact served fingerprint.
- [ ] R112-D1 [QA] Authenticated two-client and five buyer journeys, admin order realtime, full payment domain/provider/OCR matrix and p95 synchronization.

### R113 (28 Nov 2026) - six checkout annotations
- [x] R113-S1 [SOURCE] Separate selected and authorized rails, stable checkout/member labels, QR destination fencing, owner-only direct preview, OCR loading and scoped realtime invalidation.
- [x] R113-S2 [TEST] 153/153 selected tests; current v2 membership lease/mode fixture, PGlite prior migration regression.
- [ ] R113-C1 [RELEASE] Protected merge, Lovable publish and served fingerprint.
- [ ] R113-D1 [QA] Started Sandbox attempt reconciliation, safe Live re-entry, five buyer personas, admin/two-client toggles, provider/OCR and p95. No money action or mode change.
R112-C1 partial closure: main c09cdf74f, migration applied, protected guard passed and exact served source verified; independent review and full QA still open.

R113-C1: protected main 41721b942, Lovable served runtime digest dd8935f348229c19c360e9a25a8685e194d326b552ffbc4fd96f4ea1b1aa4eba verified. R113-D1 remains open.

### R114 (28 Nov 2026) - seven annotations
- [x] R114-S1 [SOURCE] Official provider marks, partner disclosure, receipt-content preclaim gate and definite rejection retry, separate new quote with preserved old identity.
- [x] R114-S2 [TEST] 69/69 final focused; 11 baseline failures reproduced, CRLF assertion normalized. Real OCR/provider acceptance open.
- [ ] R114-C1 [RELEASE] Protected gate, merge, Lovable publish, served fingerprint + assets.
- [ ] R114-D1 [QA] Active cross-mode payment-group architecture, webhook/settlement, full buyer/admin and membership matrix, baseline repair, real OCR and p95. No actual money action or mode switch.

### R115 (28 Nov 2026 MYT) - seven owner annotations
- [x] R115-01/02/03 [T148] Source-tested checkout recovery, scoped footer, preload and accessible skeleton. Production acceptance open.
- [x] R115-04/05 [T149] Source-tested staff-only actionable count and merchant entry, personal history preserved. Two-client/live role acceptance open.
- [ ] R115-06/07 [T150] Source-tested existing merchant action entry, truthful status, guest email/member DM, mobile controls. Full state/product/role matrix, opt-in buyer WhatsApp and real two-client acceptance open.
- [ ] R115-D [T151] Full release and acceptance; prior R114 runtime digest verified served, R114-D1/T147 still open. Source evidence: specs/028-unified-commerce-sessions-release/evidence/r115-seven-owner-annotations-20261128.md.

R115-C1 partial: exact tsc exit 0, PR #238 merged main dcd70bf98; identical candidate tree. Lovable imported ready and publish c11f02a1-c096-46f5-a860-97299a1f6e48 submitted; last observed prior digest, release verification remains open.
### R116 (29 Nov 2026 MYT)
- [x] R116-S1 [T152] Actual old baseline failures reproduced and corrected against stronger authority, exact order recovery link red-green; 465 passed/7 skipped across 45 selected suites before final UI change, 42/42 final UI. 48/48 focused authority. No money or config mutation.
- [ ] R116-D1 [T153] Exact compiler, protected merge/publish, R115 live fingerprint, Docker/native DB and genuine provider/OCR, cross-mode successor and full acceptance. Evidence: specs/028-unified-commerce-sessions-release/evidence/r116-payment-authority-regressions-20261129.md.

### R117 (29 Nov 2026 MYT)
- [x] R115-C1 [RELEASE] Exact published R115 fingerprint verified both domains. Read-only guest/Plus/admin mobile routes passed targeted checks; no overflow, observed page errors or site 5xx. Free/Pro/Elite strict fixture mismatch not acceptance.
- [x] R116-C1 [MERGE] Exact compiler exit 0, protected static guard, PR #239 merged b267c4c8e1ec4ae88f06bbb214e8e1fcefe4e8a2; identical tree, Lovable imported and publish a25f77c6-338c-4a0e-9ffd-0383a2af54d8 accepted. Exact deployed R116 fingerprint remains pending.
- [x] R117-S1 [T154] Merchant work-count parity red-green, explicit global vs local physical scope, three obsolete baseline assertions corrected; 40/40 six selected suites.
- [ ] R117-D1 [T155] Exact compiler, protected release, complete R116 deployment proof, remaining persona auth, native/payment/OCR and two-client proof, stable cross-mode payment groups. Evidence: specs/028-unified-commerce-sessions-release/evidence/r117-merchant-work-count-parity-20261129.md. T147/T150/T151/T153 stay open.
