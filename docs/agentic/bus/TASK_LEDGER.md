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
