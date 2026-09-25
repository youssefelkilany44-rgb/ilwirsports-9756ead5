# PR15 Owner Packet - 2026-09-26

Continuation of owner checkpoint [5837886109](https://github.com/youssefelkilany44-rgb/ilwirsports-9756ead5/pull/15#issuecomment-5837886109), not a new specification or phase.

## Current Verdict

| Field | Evidence-backed value |
|---|---|
| SOURCE_SHA | `0a4a683c7c9e8e64c9264c43129c9fb1b2e8e698` |
| Branch | `repair/runtime-0924`, PR15; all earlier commits retained |
| Main at ref refresh | `1b62140d4d6c833aa6c9235e3d23ea4086264ec4` |
| FOUR_SOURCE_GAPS_CLOSED | 4/4 implemented and locally tested; not deployed |
| READY_FOR_OWNER_ROLLOUT | NO: live incident unresolved, CI start reason/current billing inaccessible, target-schema preflight and coordinated cutover approvals outstanding |
| POST_PUBLISH_NOT_YET_TESTED | All existing acceptance journeys; normal login-form success and actual Deen exception also unproven |
| Payment mode | No mode/key changes; SANDBOX remains required, deployed configuration not re-certified during outage |

## Four Closures

1. **Session admission:** forward migration adds lifecycle/end_at validation after the existing session lock. Preserves active-member replay, phone/gender/private/kick rules and guarded left-rejoin. Cancelled/completed/end-time and lock-wait tests run against PostgreSQL17.
2. **Team registration:** captain and organizer raw INSERT no longer have authority. Server verifies membership/discount/roster/club; service-only RPC inserts team and roster atomically. Shared insert trigger locks season, counts all non-withdrawn teams, checks canonical price and freezes currency; existing club-entry inserts use the same trigger. Paid confirmation binds payer/amount/currency and refuses withdrawn teams. A legacy NULL currency can be filled only from unambiguous persisted `order_entitlements`, never today's mutable season.
3. **Support delivery:** message transaction writes redacted inbox/history and per-recipient/channel outbox. Existing cron-authenticated `/api/public/push-dispatch` drains leased jobs, with independent internal staff email and FCM, recipient preferences, KL-default quiet hours, bounded attempts/backoff, stable email idempotency keys and per-device acceptance tracking. Correct history ID feeds push-track; HTTPS same-origin thread links. Invalid registrations are not counted as accepted. FCM crash-after-acceptance remains at-least-once; provider acceptance is not device receipt.
4. **Refund recovery:** persisted payment/restock intent plus order-locked settlement reconciles payment, order, opt-in unshipped inventory and commission reversal atomically. Same-key retry never calls the provider again. Signed external cumulative snapshots share that boundary; in-flight ambiguous app refunds are not counted again. Fixed an existing ambiguous `id` in the reversal function. Shipping during provider wait prevents restock. Unknown legacy intent or lost fulfilment history is held for explicit review, not guessed.

## Incident Escalation

**Send to Lovable Cloud support for project backend `mvsmlwgemeyhdeaecimf`, production origin `https://ilwirsports.app`:**

> Please correlate auth, Data API/gateway, database and application-function logs for 2026-09-25 18:14-18:19 UTC (owner screenshots: feed timeout, Deen error boundary and login upstream timeout), and the request IDs below from our bounded follow-up. Identify the failing upstream dependency and whether connection-pool exhaustion, long queries, resource/usage limits, or gateway/auth incidents were involved. Please return origin/upstream status and latency, DB CPU/memory/connections/active long-query evidence, serving deployment identity, and the recommended recovery action for approval. Do not restart, resize, cancel arbitrary queries, alter roles/RLS or apply our pending PR15 migrations without separate approval.

| UTC time | Endpoint | Status / duration | Request ID |
|---|---|---|---|
| 19:38:19.777 | `https://mvsmlwgemeyhdeaecimf.supabase.co/rest/v1/feature_flags` | 503 / 11773ms | `01a0da13-3aca-7604-bcfa-223d01b2e6eb` |
| 19:38:19.791 | Same backend `/rest/v1/pwa_install_config` | 503 / 11790ms | `01a0da13-3ac9-7a5f-abd2-2fdb87cb7222` |
| 19:38:19.984 | Same backend `/rest/v1/analytics_events` (normal page telemetry) | 503 / 11978ms | `01a0da13-3acb-713f-8314-93d894f7700f` |
| 20:10:38.166 | Same backend `/auth/v1/health` | 200 / 11516ms | `01a0da30-cfdb-79ca-bf99-2442d627df8e` |
| 19:07:26 start | `https://ilwirsports.app/api/public/store-feed/google.xml` | Client timeout at 15005ms; no response headers | unavailable |

- The Data API dependency is demonstrably failing, but the underlying database/gateway cause is **UNVERIFIED**. Auth health's slow 200 does not prove password-token exchange works or show the incident is resolved.
- Managed log read `admin_get_recent_store_errors(limit=5)` failed with `oauth configuration error`; no Cloud infrastructure-log tool was available. Earlier checkpoint's minimal Cloud SQL probe returned `499 request_cancelled`; this was not repeated.
- Live `/version.json` at 19:38 UTC reported `1b62140d4d6c833aa6c9235e3d23ea4086264ec4`, not PR15. This is endpoint identity only, not a verified full deployment/runtime acceptance.
- `node scripts/pr15-incident-readonly.mjs` attempted the normal QA-member form, without token injection. It timed out before an auth response was captured. No successful login or Deen-root-cause claim. The script's submit locator was subsequently tightened to the password-containing form for the next approved diagnostic; it has not been re-run against the timing-out service.
- The one auth-health probe returned the HTTP evidence above, then Node hit a local Windows libuv shutdown assertion. Do not classify that assertion as a provider failure or a successful diagnostic process exit.
- No support ticket was submitted, no real customer was modified, no broad acceptance/load/fuzz run occurred, and no backend settings were changed.

## CI Escalation

**Owner action:** open the startup annotation on Actions job `108174542388` (run `36166226797`) and inspect current account Settings / Billing usage, effective Actions budget and payment status. Supply the annotation and current values, or authorize a read-only connector with `checks:read` and account `plan:read`. No paid-budget increase or protection bypass is requested.

- Jobs `108174542388` (auth-boot-e2e, 3s) and `108174539758` (Clean TS + Build, 2s) have `runner_id=0`, empty runner names and `steps=[]`. This is a pre-runner failure, not evidence that source tests ran and failed.
- Job-log download returns 404 `BlobNotFound`. Check runs/annotations via `gh` return 403 `Resource not accessible by personal access token`, requiring `checks=read`. Connected GitHub tool independently returns the same 403.
- Current September account usage/summary endpoints return 403 requiring `plan=read`. Candidate personal budgets endpoint returned 404; that is not proof of no budget.
- Historical Gmail alerts (2028/2000 minutes and 0.5/0.5 GB, reset date October 1) remain historical evidence only. No current quota/budget/payment verdict can be inferred from them.
- No workflow retries, budget changes, artifact deletions, checks removal or branch-protection bypass. The explicitly authorized branch push may naturally create new workflow runs; that is not a manual rerun campaign.

## Source Gates

| Gate | Result |
|---|---|
| Affected regression command, 30 named test files, `--minWorkers=1 --maxWorkers=2` | 287 passed, 3 historical skips, 0 failures |
| New `pr15-closure-postgres.test.ts` | 22/22 PostgreSQL17 tests, 0 skipped; original direct join/forged Team INSERT negative controls reproduced before migrations |
| New support worker tests | 9/9, mocked providers; no email/FCM/device delivery claim |
| Prior Flex migration | Identical git blob; prior PostgreSQL17 37/37 reused, not rerun |
| Authoritative typecheck | `node node_modules/typescript/bin/tsc --noEmit`, EXIT=0 at SOURCE_SHA |
| Production build | `NODE_OPTIONS=--max-old-space-size=8192 node node_modules/vite/bin/vite.js build`, EXIT=0 at SOURCE_SHA |
| Artifact | `.output/public/version.json` build equals SOURCE_SHA; local artifact only |
| New-file ESLint | Worker, two new tests and incident script: EXIT=0 |
| Rules of Hooks | Five changed React surfaces, including actual leagues console: EXIT=0, 0 errors; rule-only mode reports one unrelated unused exhaustive-deps-disable warning |
| Diff whitespace | `git diff --check`, EXIT=0 |
| Independent source review | APPROVED after correcting webhook compatibility, shipment race, legacy currency and FCM tracking/payload integration findings |

Type/build reused the existing detached `Temp/opencode/ilwir-validate-a37b96d` checkout and installed frozen-lockfile dependencies; package.json/bun.lock are unchanged from its earlier validated dependency snapshot. No new checkout/server or dependency installation. `npx tsc` resolved the wrong launcher; invoking the installed compiler directly passed. Canonical junctioned environment still has the three historical PGlite/matcher errors and is not the authoritative type gate. Generated validation artifacts and pre-existing test-result files were preserved, not staged. Full repository lint/full 900+ file suite and browser acceptance are not claimed.

## Migration Cutover

Exact candidate files and **Git blob hashes** (not SHA-256):

| Migration | Git blob |
|---|---|
| `20260925120000_flex_write_authority_hardening.sql` | `3096eb64a72fc0a10a19a5c8c2a12c0bde19864c` |
| `20260926100000_session_join_lifecycle.sql` | `3bb24b4a8a9118f676b7b06ae28def297ae4b7ea` |
| `20260926101000_team_registration_authority.sql` | `b5258451844ba93c8a0797fe92cc7abc4e99ae20` |
| `20260926102000_refund_local_settlement.sql` | `0e9fc00e2c12ceb991ec2e79481909ed4877a079` |
| `20260926103000_support_delivery_outbox.sql` | `074a58274ea41f4fbe9fc0e176aaf31a7695385b` |

All are **unapplied by this session**. Target inventory is not accessible; do not assume these are the only unapplied files.

1. Resolve the live incident and CI startup blocker without changing budgets/protection implicitly. Obtain target migration history, exact function/trigger/grant definitions, types and backup. Confirm current guarded-rejoin RPC, TEXT Flex token, roster constraints, entitlement binding, refund/restock/reversal, support-message sender guard, notification-history and cron schemas. Review any other pending migration timestamps separately.
2. Under explicit maintenance/SQL approval, suspend new refund/registration/scanner operations and drain active requests before modifying their boundaries. Record processing/UNVERIFIED/legacy refund rows; retain provider event identity and arrange authenticated delivery retry/reconciliation. Do not issue another refund to repair local drift. Quiesce support/cron during the schema/code switch or retain queued events for later dispatch.
3. Apply only the reviewed candidate migration train in timestamp order. The four `20260926` files explicitly contain BEGIN/COMMIT and a 5s local lock timeout; `20260925120000_flex_write_authority_hardening.sql` does NOT contain that outer wrapper or timeout. Before approving execution, establish the actual runner's transaction/error behavior and include an explicit reviewed transaction/timeout wrapper for that unchanged Flex blob when the runner does not provide equivalent protection. Do not assume a SQL-editor paste is atomic or replay a partially applied train blindly. Verify definitions, service-only grants, direct-API negative controls and existing data invariants. Do not invent restock intent or legacy currency. Unambiguous currency comes from persisted checkout bindings; other legacy cases require approved evidence-backed repair.
4. Main integration and production SQL require the exact coordinated owner approval. Main push can run the existing main-only S3 upload if configured. Under the 2026-09-26 desktop master contract, the AGENT may click Lovable Publish after that approval, healthy prerequisites and confirmed integrated source identity; older owner-click-only wording is superseded. No Lovable agent invocation is authorized by this packet.
5. Verify built/loaded deployment identity equals the merged SHA, required migration versions and SANDBOX. Verify the existing cron's schedule, canonical origin and secret plus FCM/managed-email configuration. Run owned-recipient tests before relying on external support delivery; do not invoke a broadcast or historical backfill as a test.
6. If any stage fails, retain maintenance. Recover from captured definitions with an audited forward repair; reconcile pending refund/provider/notification events. A frontend-only rollback is unsafe after Team INSERT revocation, refund-claim contract changes or Flex scan-column revocation. Never delete the outbox/ledger to clear a failure.

## Post-Publish Acceptance

Not run. After recovery and approved cutover/owner Publish, use the existing live-URL matrix, not localhost: normal supported login form and refresh alongside role-token diagnostics; exact admin order/deep links and member denial; finite-stock SANDBOX checkout/fulfilment/opt-in refund recovery; support message/unread/internal-email/device-FCM/deep-link/reply; sessions, memberships, clubs, two-user Flex and Team League. Owned fixtures only. Stop dependent journeys on the first failing smoke. Provider acceptance, device receipt, loaded build identity and money-live readiness remain separate evidence classes.

## Process Record

| Skill | Invoked how | What it changed |
|---|---|---|
| diagnosing-bugs | Skill tool | Bounded probes, explicit incident unknowns and reproducible regression seams |
| spec-implement | Skill tool | Continued existing Spec014 tasks and source/rollout split; no new spec |
| spec-converge | Skill tool after implementation/review | Scoped closure checked against existing requirements; existing external blockers retained, not relabelled complete |
| engineering-code-reviewer | Reviewer's skill tool | Found and verified corrections at webhook, shipping, currency and notification boundaries |

DID: four source closures, resilience changes, regression tests, source review, local frozen type/build and existing-branch checkpoint.

FAILED: live Data API probes; diagnostic normal-login timeout; managed OAuth log access; CI annotations/billing authorization. Earlier stale test mocks and reversal SQL defect were repaired and rerun green.

BLOCKED: underlying managed incident cause, current CI quota/start annotation, target metadata and separate owner rollout approvals.

NOT DONE: production SQL/main merge/owner Publish, successful normal-login/Deen incident replay, provider/device proof, full post-Publish acceptance, LIVE keys/money. No product-wide readiness grade.

NEXT: owner obtains the two exact support/access escalations above, then separately authorizes the coordinated code/schema rollout when the service is healthy.

Engineering self-score: 8/10 for this scoped source delivery; not a product score. Missing live/provider and target-metadata proof prevents a higher completion claim. Token/cost counters were not available; no savings estimate is claimed.
