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
