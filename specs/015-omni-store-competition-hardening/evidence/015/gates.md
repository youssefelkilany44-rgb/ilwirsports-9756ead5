# 015 gates

## T002 — Baseline at spec commit `78aabe9fd` (code identical to `c3fad8c6c`), 2026-10-03

| Gate | Result |
|---|---|
| `git diff --check c3fad8c6c` | exit 0, clean |
| `tsc --noEmit -p .` | exit 0 |
| `tsc` negative control (scratch file with `const x: number = "..."`) | exit 2 with TS2322, scratch removed (gate can fail) |
| Full vitest (`vitest run`, worktree `phase-c-0929`) | **26 failed / 8324 passed / 200 skipped** across 18 failing files |
| Same 18 files rerun in a **clean** detached worktree at `78aabe9fd` | 26 failed / 266 passed (17 files fail; the 18th, `attendance-challenge-p1-postgres`, passes in the clean tree — environment-sensitive, see below) |
| `scripts/verify-*.cjs` (13 PGlite harnesses) | **13/13 exit 0** |

### Known failing set at baseline (NOT regressions of 015; any NEW failure outside this list is a 015 regression)

| Test file | Cause class |
|---|---|
| `api-error-handling` | HTTP 500 vs `{ok:true}` (env: needs server runtime) |
| `blog-guides-and-byline` | source-text assertion drift |
| `catalogue-consumers-converted` | source-text assertion (42501 consumers list) |
| `commerce-reservation-cas` | source-text assertion: `rpc("finalize_commerce_quote"` |
| `def04-anonymous-support-surface` | source-text assertion `currentUserId` |
| `flex-write-authority-postgres` (1) | **stale test twin** (verified by reading the failing assertion, `flex-write-authority-postgres.test.ts:859-871`): "repeat scan after the single verifying scan" expects `denies(rpcScan(...), "match_not_ready")`, but the live `record_flex_scan` (Phase C, 2026-09-30) answers a replay idempotently with `already_scanned: true`. The PGlite harness `verify-flex-write-authority-migration.cjs` was updated for that change; this Docker-backed vitest twin was not. **T070 rewrites `record_flex_scan` (v2) and MUST update this test to the new replay contract.** Docker is available on this machine (the suite ran, 39 tests, 32 s). |
| `guest-order-reservation-survives` | source-text assertion `client.rpc("finalize_commerce_quote"` |
| `hitpay-preflight-certification` | same family |
| `league-publish` | source-text (legacy organizer check) |
| `membership-issue5-provider-lease` (10) | `No Start context found in AsyncLocalStorage` (TanStack Start upgrade, environment) |
| `notify-admins-on-sale` | source-text `notifyAdmins(` |
| `promo-code-redemption` | source-text `client.rpc("finalize_commerce_quote"` |
| `release-payment-boundaries` | source-text `isMembershipInitial && status === "ac…"` |
| `server-roster-enforcement` | needs `SUPABASE_SERVICE_ROLE_KEY` (env) |
| `store-e2e-comprehensive` | source-text `tier` (member section) |
| `t072-ga4-money-authority` | suite failed to load |
| `wave1-money-webhook-handler` (2) | `duplicate ignored` vs `ok` |
| `attendance-challenge-p1-postgres` (2, only in the full run) | environment/load-sensitive; passes in the clean isolated run |

Plan §1 listed 5 known failures; the full run shows 18 files. The extra 13 are pre-existing at the same code (verified in the clean worktree), mostly source-text assertions that drifted after Phase C/Lovable refactors and env-dependent suites. They are recorded here so 015 is judged against the real baseline, not against an optimistic list.

Raw logs: `_codex_work/phase-c-review-0929/015-baseline-*.log`.

---

## T094 — Final local gates (FR-J01 local half), 2026-10-04

Branch `feat/015-omni-store` · worktree `_codex_work/phase-c-0929` · 26 commits ahead of
`origin/main` `e4fab9988` at run time.

| Gate | Result |
|---|---|
| `git diff --check` | **clean** |
| `./node_modules/.bin/tsc --noEmit` | **exit 0** |
| `scripts/verify-*.cjs` (PGlite harnesses) | **24/24 exit 0** |
| Production build (`vite build`, 8 GB heap) | **exit 0** (nitro output generated) |
| Full vitest (`vitest run`) | **22 failed files / 39 failed tests · 979 passed files / 8694 passed tests · 258 skipped** |

### The full run was first taken WITH the build running concurrently — that run is discarded

The first T094 run (32–33 failed files) ran the production build at the same time. The build
regenerates `src/routeTree.gen.ts` and rewrites `public/version.json`, and the CPU contention
times out the spawn-heavy suites. That run was thrown away; the numbers below are from a
**clean** run with nothing else running. Generated artefacts (`routeTree.gen.ts`,
`public/sport-hub-qa*.json`, `reports/sport-hub-qa.json`) were restored after each run —
`routeTree.gen.ts` was verified to be a **pure reorder** (identical route set) before restoring.

### New failures found by the full run — and fixed (they are NOT in the 18-file baseline)

| File | Cause | Fix |
|---|---|---|
| `i18n-no-missing-keys` | **17 `store.pdp.*` keys** used in `ProductDetail.tsx` (the free-claim modal + digital/external PDP surfaces) were never shipped — the panel rendered raw keys | shipped all 17 × 7 locales into `STORE_ROWS` |
| `notify-events-registered` | 3 notify events fired but absent from `NOTIFICATION_EVENTS` (`store_offer_skipped`, `flex_season_no_qualifiers`, `league_staff_notice`) → email fallback silently skipped | registered all 3 with source/recipient/urlPattern |
| `privilege-least-privilege-invariant` | 10 SECURITY DEFINER functions newly reachable by `authenticated` | `recompute_league_standings` **revoked** from authenticated (service_role only; fired by a SECURITY DEFINER trigger, never called from the client); the other 9 are genuine user-facing RPCs, added to `privilege-exposure-baseline.json` with reasons |
| `mcp-registry-count`, `all-mcp-tools-registered`, `mcp-boundary-audit` | counts pinned at 65 tools / 7 helpers; 015 added 6 tools + 1 helper | updated to **71 tools / 8 helpers** |
| `mcp-capability-matrix` | 6 new 015 tools had no matrix row | added 6 rows to `specs/005-…/capability-matrix.md` |
| `migration-history-contract` | `20261003101000_product_entitlements.sql` carried a `-- 20261003102000` **forward reference** (not a backport) | rephrased to `-- migration 20261003102000` so the backport detector is not tripped |
| `flex-links` | T072's zero-qualifier notification used a hand-built `/leagues/…` path | routed through `flexLeaguePath()` |
| `public-consumer-boundary` | T015 moved the projection behind `readPublicProductRows`; the assertion still looked for the literal `PUBLIC_PRODUCT_COLUMNS` | assert the new seam (`readPublicProductRows`) — intent unchanged |
| `store-resilience` | T083's sticky bar adds a second product-name node, so `getByText` matched multiple | `getAllByText(...).length > 0` |

### Remaining failures at T094 (all classified, none an 015 regression)

| Class | Files | Why it is not an 015 regression |
|---|---|---|
| **Documented baseline (14)** | `api-error-handling`, `blog-guides-and-byline`, `catalogue-consumers-converted`, `commerce-reservation-cas`, `def04-anonymous-support-surface`, `guest-order-reservation-survives`, `hitpay-preflight-certification`, `league-publish`, `notify-admins-on-sale`, `promo-code-redemption`, `release-payment-boundaries`, `server-roster-enforcement`, `store-e2e-comprehensive`, `wave1-money-webhook-handler` | already failing at the T002 baseline; same cause classes |
| **Environment — `spawnSync … EBUSY` (4)** | `build-version-emitter`, `validate-snapshot-names`, `validate-trend-json-strict`, `whatsapp-no-inapp-rendering-regression` | each spawns `process.execPath` / `cmd.exe`; Windows refuses to re-exec the running managed-node binary under load. **015 never touched these files** (`git diff c3fad8c6c...HEAD --name-only` shows none of them), and the binaries spawn fine outside the suite |
| **Environment — workflow ENOENT (1)** | `seven-tabs-preci-workflow` | its spawned step never writes `.trend/preci-summary.md` (same spawn failure class) |
| **Full-run-only (1)** | `pdp-guest-add-to-cart-contract` | **passes 6/6 in isolation**; fails only inside the full run (cross-suite state). Same class as the baseline's `attendance-challenge-p1-postgres`. It asserts guest personalization (name/number) never reaches the URL — verified true in isolation |

4 baseline files now **pass** (fixed or no longer flaky): `flex-write-authority-postgres`
(rewritten by T070), `membership-issue5-provider-lease`, `t072-ga4-money-authority`,
`attendance-challenge-p1-postgres`.

`REAL_SALES_READY=NO` — the migrations are still unapplied and nothing is deployed. This gate
covers the LOCAL half of FR-J01 only.
