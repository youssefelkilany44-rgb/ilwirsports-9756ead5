# FINAL MAIN CONVERGENCE POINTER - 2026-09-12

> **READ FIRST (2026-10-05):** `AGENTS.md` → "MERGE / PUSH / PUBLISH LAW". Before pushing `main`
> run `node scripts/pre-push-main-guard.cjs` (must print OK). Lovable's bot commits to `main`
> on every Publish / "Fix error" / "Try to fix" and has stripped the previewAuthStorage guard
> three times. Never force-push main. No TRUNCATE in refresh/cron functions.

## CURRENT RELEASE CONTRACT - 2026-09-28

The owner continuation is `evidence/store-first/RELEASE_CONTRACT.md`.
The verbatim owner request is preserved once at
`evidence/store-first/FINAL_CONVERGENCE_CONTRACT.md` (original attachment SHA-256
`F1923709EFB7BE6A359449CDF10212D18E7458C8C99E1D5168DD026A7C72527D`).
Current machine-readable status is
`specs/014-final-public-release-closure/evidence/release-progress.json`;
S01-S32 case definitions are in the adjacent Store release checklist.
The pre-Phase-B entries below and old PR body are historical. Recheck actual
feature/main refs, target schema and loaded build. Phase B is active; source,
CI, owner SQL approval, main/Lovable release, sandbox/provider/device/browser
and whole-app acceptance are separate gates. No old five-migration or
"awaiting manual model switch" pointer controls current work.

## VERIFIED RESUME CHECKPOINT - 2026-09-28

At entry to this refresh, `repair/runtime-0924` was clean at
`5939615fa22e993a9c8c6f4658c4f0ad93646ca2`, matching the remote feature ref;
`origin/main` was `08547e3b24967bace12dcb124a8b630eb50c263d` (0 behind / 90
ahead). Resolve `git rev-parse HEAD` again after this documentation-only
checkpoint; never treat the entry SHA as the new tip. Application code remains
at `e3aedea550301cfec39e324e25b543616eae396d`; the only later `src/` diff is
the test-only correction in `src/test/moderation-and-refund-invariants.test.ts`.

Manual source convergence across T-014-332 through T-014-337 found no new
source-only obligation to implement. Existing tasks remain source-tested or
partial exactly as recorded below; provider, deployed browser, inbox/device,
target schema and PostgreSQL17 independent-session gates are not source passes.
The 14 migration additions and their SHA-256 values/order are recorded in
`evidence/store-first/T-014-338.md`. Static inspection found no
`CREATE INDEX CONCURRENTLY` or `pg-delta: transaction=false`. The configured
production migration runner is still unknown.

The `spec-implement` and `spec-converge` instructions are installed, but their
PowerShell prerequisite helper and executable aliases are absent here; neither
formal command was run. The existing requirements checklists have 28 unchecked
items (not implementation-task counts). Source/spec/task cross-check was
manual; existing task files were left unchanged because the remaining
obligations are already represented by T-014-338/T-014-339. Independent Phase C
Astra review remains NOT DONE; available child-model routes do not include
Astra, so do not silently substitute another reviewer.

No SQL, main merge, Publish, credential change or live-payment action occurred.
Store acceptance remains 0/32; T-014-339 is NOT_RUN. Refresh OCR selection
after this docs-only change before the designated Phase C review.

## PREVIOUS CHECKPOINT - 2026-09-27 20:56 UTC (2026-09-28 04:56 +08)

Phase B local source batch is checkpointed; Phase C independent review has not
run. PR15 is open and unmerged. Feature branch `repair/runtime-0924` was pushed
and remotely verified at documentation head
`62f45e46a4106d7726564ecb26defa14680b17d2`; `origin/main` is still
`08547e3b24967bace12dcb124a8b630eb50c263d`. The latest application-source
commit remains `e3aedea550301cfec39e324e25b543616eae396d`; source/test
checkpoint `4e5fe6c85cc0e7a1d5c029424aa246ea5d7685ae` only fixes the refund
invariant test's source-boundary scan. The subsequent pushed checkpoint is
documentation-only.

The focused paid-order, support, quote/cart, refund, notification/realtime and
personalization run passed **227 tests in 26 files; 2 Docker-backed HitPay
tests were skipped**, not passed. Ten disposable single-connection PGlite
migration harnesses passed. Direct TypeScript no-emit exited 0; ESLint on the
changed test and `git diff --check` passed. The production client/SSR/Nitro
build passed earlier at the unchanged app-source SHA `e3aedea`; no app source
changed in this test-only checkpoint. These are local proofs, not PostgreSQL17
multi-session, provider, inbox, device or deployed-browser proof.

At exact source/test head `4e5fe6c`, GitHub returned 31 PR-triggered workflow
runs, all failed. Sampled Typecheck run `36348587438` / job `108702670089` had
`steps=null`; the separate step lookup was empty. Startup cause is UNVERIFIED,
not evidence that source typecheck failed. The first snapshot for docs head
`62f45e4` showed 31 runs: 28 failed and 3 queued; no cause was inferred from
that summary. No workflow was manually rerun and no budget or protection
setting changed.

The last current-target SQL reads returned HTTP 499 with no rows; target schema
and connectivity remain UNVERIFIED. The historical 2026-09-27 17:07Z snapshot
(PostgreSQL 17.6, 415 history rows through `20260924211019`, partial object
inventory) is not current proof. No SQL ran. Lovable still reports published
and source `08547e3b...`, last edited 2026-09-26. The live `/version.json`
probe returned HTTP 200 with `build:"unknown"`, branch
`edit/edt-e791888a-c4e6-4165-98ad-0af52032093b`, and null repo identity; the
candidate's deployed SHA is unknown and deployed payment mode is not verified.

Store S01-S32 remain 0/32 run; whole-app denominator is unreconciled. T332-T333
are source-local-tested/release-gated; T334-T337 remain source-partial with
runtime proof open; T338 target/recovery/runner/concurrency and owner gates are
open; T339 is not run. Formal `/spec-converge` is NOT DONE because its
prerequisite/alias is unavailable; scoped source obligations were manually
checked against the named tests and ten migration harnesses. The active Goal
still points to the attachment: the available Goal API changes status only,
so repository persistence does not verify a Goal update.

OCR 1.12.9 preview ran on the exact range `08547e3...` to
`62f45e46a4106d7726564ecb26defa14680b17d2`: 296 files, +22,041/-2,985;
159 files selected for review. Preview only; no code was sent. Phase C remains
NOT DONE and requires the designated Astra reviewer; no substitute reviewer
was invoked. No production SQL, main merge, Lovable Publish, credential change,
live payment or owner-only action occurred.

NEXT: after this evidence-pointer checkpoint is pushed, refresh the selection
preview against that exact final feature SHA and switch manually to Astra for
Phase C. Do not begin Phase D until that review and the separate owner gates.

## PRIOR SOURCE CHECKPOINT - 2026-09-28 03:45 +08:00 (historical)

PR15 is OPEN and GitHub-reported MERGEABLE at remote-verified feature SHA
`e3aedea550301cfec39e324e25b543616eae396d` on `repair/runtime-0924`.
`origin/main` remains `08547e3b24967bace12dcb124a8b630eb50c263d`. This narrow
T-014-334 follow-up separates promotional product reference media from a
clearly illustrative live print-placement preview; entered name/number are
shown exactly, including leading zeros, and the preview remains if media is
missing. No order, money, migration or release behavior changed.

Personalization UI/PDP suites: 15/15. TypeScript `--noEmit`: exit 0.
Production client/SSR/Nitro build: exit 0. `git diff --check`: exit 0.
Targeted ESLint still reports pre-existing Prettier findings in untouched
sections of these same files; added code lines are clean. These are local
source checks, not browser, provider, inbox, device or deployed-order proof.

Lovable reported its Supabase database enabled, but two read-only SQL requests
(target schema/history and `SELECT 1`) returned HTTP 499 with no result. Current
schema is UNVERIFIED; the last usable 2026-09-27 17:07Z snapshot is historical.
Do not retry-loop or infer health/absence. No production SQL ran. The latest
GitHub check-state request is also UNVERIFIED: this PAT cannot read check
rollups. The 39 pre-step failures previously observed were tied to `a1bf530`,
not this new head.

T-014-334 and T-014-337 remain SOURCE_PARTIAL; T338 remains partial and
owner-gated; T339 is NOT_RUN. Store acceptance is 0/32 and whole-app denominator
is unreconciled. Phase C review, complete target/recovery/runner/concurrency
gates, exact owner SQL approval, main/Lovable release, SANDBOX/provider,
inbox/device and loaded-browser proof remain open. No SQL, main merge, Publish
or LIVE-money readiness is claimed.

TestSprite CLI 0.6.0 is authenticated, but its V3 route ignores `--target-url`;
no run was sent to an unverified project environment. Formal `/spec-converge`
was not run because the prerequisite script is absent.

NEXT: continue the bounded T-014-338 gates after read-only database and GitHub
check-status access recover; no production mutation, main merge or Publish.

### Agent Feature-Branch Push Protocol

Agents must use their assigned isolated branch/worktree and avoid overlapping
file ownership. Never push `main`, force-push, or push from a dirty/unreviewed
tree. Before pushing, fetch and prove the remote tip is an ancestor of the
candidate; if not, stop and integrate/review the new commits instead of
overwriting them. After a reviewed commit, push only the named feature ref and
verify the exact remote SHA:

```powershell
git status --short
git branch --show-current
git fetch origin <assigned-branch>
git rev-list --left-right --count FETCH_HEAD...HEAD
git merge-base --is-ancestor FETCH_HEAD HEAD
git push origin HEAD:refs/heads/<assigned-branch>
git ls-remote origin refs/heads/<assigned-branch>
```

For the current Store checkpoint, the assigned feature branch is
`repair/runtime-0924`; its application-source commit is
`e3aedea550301cfec39e324e25b543616eae396d` and its feature tip when this
pointer was written is `4e5fe6c85cc0e7a1d5c029424aa246ea5d7685ae`.
The current authorization is feature-branch push only. Main merge, Lovable
Publish and production SQL remain separately gated. The agent bus is
file-based/asynchronous; do not claim live synchronization between workers.

## PRIOR SOURCE CHECKPOINT - 2026-09-27 12:07 UTC (historical)

PR15 is open on `repair/runtime-0924`. The clean local HEAD and remote branch
both equal `f65d42601a5a6ee1decb73a467f75a808a72e1d6`; `origin/main` is
`08547e3b24967bace12dcb124a8b630eb50c263d`. A name-status diff from source
checkpoint `dd11dc94b239f7dda4f731af0af59761cd9cb16f` to HEAD contains release
evidence/documentation only. Lovable reports integrated source `08547e3b...`,
not this feature; loaded custom-domain identity remains unverified.

The current GitHub workflow-run first page for `f65d426` returned 32 failures.
Typecheck run `36315892063`, job `108610408764`, has no steps; its log fetch
returns BlobNotFound. This is not a TypeScript failure and the runner cause is
unknown. Authorized browser initialization failed, so the startup annotation
and current Actions account usage/budget could not be inspected. No rerun,
budget change or bypass occurred.

A fresh SELECT-only target snapshot reports PostgreSQL 17.6, 415 migration
records through `20260924211019`, and zero recorded versions at or after
`20260925120000`. `store_paid_delivery_jobs`, `support_delivery_jobs`,
`store_product_input_drafts`, `claim_store_paid_delivery_jobs`,
`claim_support_deliveries`, `get_session_occupancy` and
`record_store_item_manufacturing` are absent. This is a bounded snapshot, not
the full manual-fragment, grants, backup/recovery or migration-runner gate.

Docker CLI 29.7.2 cannot reach `dockerDesktopLinuxEngine`; no container was
started, restarted or removed. The previously documented validation checkout
`C:\Users\joo\AppData\Local\Temp\opencode\ilwir-validate-a37b96d` is absent.
The latest direct `tsc --noEmit` attempt was stopped near 2.97 GB working set
without a result. Do not reuse the old isolated-checkout result as current
proof. The existing focused T337 run is 79/79 and the ten actual-SQL PGlite
harnesses plus four occupancy/chat PGlite files are green at source
`dd11dc94...`; none proves PostgreSQL17 multi-session, provider, inbox, device
or deployed behavior.

T337 remains partial; T338 remains partial and owner-gated; T339 is not run.
S01-S32 are 0/32 run; whole-app acceptance denominator is unreconciled. No SQL,
main merge, Publish, provider payment, device receipt or LIVE-money readiness
is claimed. The active Goal still points to the user attachment; the available
Goal API cannot change its objective, so the repository pointer is not verified.

NEXT: unblock the existing disposable PostgreSQL17 lane and current Actions
startup evidence; finish T337/T338 source and release gates, then route the
frozen PR range to the designated independent reviewer.

## PRIOR SOURCE CHECKPOINT - Obsidian Unicode normalization - 2026-09-27

PR15 feature branch `repair/runtime-0924` is remote-verified at
`1cea27a68f850705ac131512fab201547f438c1b`. This checkpoint fixes ASCII-only
printed-name normalization: Unicode case mappings can no longer turn an
unsupported input into valid A-Z text. Three focused suites pass 14/14,
TypeScript `--noEmit` exits 0, and `git diff --check` is clean. The code is
source/local tested only; candidate is not published. ESLint is not clean:
the targeted run reports existing Prettier baseline violations and
`no-control-regex` at unchanged `src/lib/product-personalization.ts:5`.
T332/T334 runtime acceptance remains open; S01-S32 are still unrun. No SQL,
main merge, Lovable Publish, provider, inbox or device proof occurred.

NEXT: Continue T337/T338 Store release obligations, then run complete scoped
spec convergence and independently review the frozen PR15 range. Keep SQL,
main, Publish and paid-provider gates separate.

## PRIOR - 2026-09-27 Store guest paid-order access checkpoint

Guest paid-order delivery now requires a confirmed link between the exact
order and the email's account before generating or sending a welcome link.
Account creation, order-link and magic-link failures leave the welcome job
retryable while the paid receipt can still be sent; the guest receipt no
longer offers a dead `/orders` CTA. Token-authorized resend also verifies
order ownership/email and refuses false success. Four paid-order negative
controls failed before the repair. Focused email/worker tests pass 42/42,
personalization tests 26/26, restock/preview tests 28/28, actual D1/D4
disposable SQL harnesses and TypeScript pass. The restock test was updated
from a stale label to the current inspected/unprinted/never-restock rule.
Owner-confirmed Obsidian modes, zero surcharge, uppercase ASCII name, exact
`07`, and irreversible printing rule are present in source; this is NOT
published-product, provider, inbox or deployed-browser proof. PR15 CI and
owner SQL/main/Publish gates remain open. See `evidence/store-first/T-014-337.md`.

## PRIOR - 2026-09-27 Store paid-email attempt binding and target preflight

The paid-email worker now binds HitPay notifications to the exact ready
`store_payment_attempts` row, frozen quote, order mode, provider reference
and payment ID. Five negative controls failed before the fix and pass after;
approved DuitNow remains independent. A read-only Lovable PostgreSQL 17.6
check found the new outbox table/functions absent, while its dependencies
exist; migration history still ends at `20260924211019`. Fourteen local
migration files follow that recorded version. The target has three current
admin/super-admin recipients and ten already-paid orders, which are not
backfilled by the new migration. Affected tests pass 56/56, the actual-SQL
PGlite harness and TypeScript pass. `b0952901d` had 39/39 GitHub workflows
fail before usable steps in the sampled job; exact Actions-side cause is
unverified. No target SQL, main merge, Lovable publish, provider or inbox
proof. See `evidence/store-first/T-014-337.md` and `T-014-338.md`.

## PRIOR - 2026-09-27 Store paid-email durability checkpoint

On `repair/runtime-0924` / PR15, an unapplied service-only paid-email outbox
captures merchant and buyer jobs atomically when an order first becomes paid.
The authenticated push cron drains it independently of support and FCM; the
worker rechecks money and current recipient role, leases jobs, retries failed
acceptance and exposes failures/requeue in admin order detail. Cron still
attempts FCM if a transactional lane fails, then reports 503. The actual SQL
passed a disposable PGlite predecessor/role/replay harness; focused new
email/cron/guest tests passed 24/24, adjacent admin/personalization tests
76/76, TypeScript and the pre-final-edit full build passed. This is
source/local proof only.
Owner-reviewed migration must precede source deploy; no SQL, main merge or
Lovable publish occurred here. Target PostgreSQL, real cron, email inbox,
device and paid-sandbox proofs remain open. See
`evidence/store-first/T-014-337.md`. Owner-confirmed Obsidian modes and
zero-surcharge printing rules match source; deployed product setup, visual
behavior and purchase persistence still require proof.

## PRIOR - 2026-09-27 Store paid-webhook crash-window checkpoint

On `repair/runtime-0924` / PR15, a signed completed Store retry no longer
vanishes solely because a dedupe claim survived a worker crash. A still-pending
order goes through the existing provider evidence and payment/order CAS; a
settled order rechecks both stored money rows and mode before retrying the
stable merchant and buyer message keys. Linked guest orders retain their guest
receipt path. Positive regressions failed before the fix; amount, reference
and unpaid-ledger controls stay closed. Focused tests 48/48 across five files,
TypeScript `--noEmit`, and `git diff --check` pass. See
`evidence/store-first/T-014-337.md`. This is source/local proof only: no
provider/inbox delivery, no durable email-failure replay without a subsequent
callback, and no Docker PostgreSQL paid-webhook integration. T337 remains open.
The CI pre-step failure, unapplied migrations, and owner main/Publish gates
below remain unchanged.

## PRIOR - 2026-09-27 PR15 CI pre-step failure checkpoint

PR15 source SHA `c6b1ea0ebceadcd718289bf843888a8eb579e07d` has 33
reported failed GitHub workflows; the prior `c83a5b457` SHA had 32/32 failed.
Sampled Typecheck, DB preflight, Vite build and Seven Tabs jobs have no steps
or retrievable logs. The exact Actions-side cause is unverified because job
annotations return 403 with this token. Direct local TypeScript and the full
client/SSR/Nitro production build pass; this does not override CI failure.
Do not merge or publish. Owner/Actions-capable reviewer should inspect the
Typecheck run `36289674997` job banner and restore CI before release approval.
See `evidence/store-first/T-014-338.md`. No main/SQL/Publish action occurred.

## PRIOR - 2026-09-27 Flex local SQL checkpoint

`scripts/verify-flex-write-authority-migration.cjs` now runs the actual
unapplied 20260925120000 SQL in disposable PGlite. Predecessor forged-scan/
insert controls, post-migration client denials, token-checked scans/replay,
anonymous/outsider/expired rejection and super-admin QR access pass. Alongside
the prior eight actual-SQL harnesses and four occupancy/chat PGlite suites,
all 13 branch migration files now have some local execution coverage. This
does not clear the Docker-blocked PostgreSQL17 multi-session suite, target
schema/legacy/backup/runner checks, or owner-gated SQL/main/Publish. See
`evidence/store-first/T-014-338.md` and continue T337/338 before T339.

## PRIOR - 2026-09-27 Team League authority checkpoint

On `repair/runtime-0924` / PR15, the unapplied 20260926101000 migration now
revokes authenticated league-team DELETE as well as INSERT, protects the
registered club/featured perk and free-approval metadata, and blocks a
non-service paid-team status reversal. `withdrawClubTeam` refuses confirmed
paid withdrawal before refund/support and checks caller authorization first.
Read-only target PostgreSQL 17.6 metadata confirms old authenticated
INSERT/UPDATE/DELETE grants and organizer policy; its prior guard lacks
featured/approval/status checks. No live mutation was attempted.
Actual-SQL disposable PGlite predecessor and role controls pass; focused
Team League tests 38/38 and TypeScript pass. See `evidence/store-first/T-014-338.md`.
The Docker PostgreSQL 17 paid-webhook test still times out at container start;
no production SQL, independent-session, provider, target RLS, deployed browser
or TestSprite acceptance is claimed. Continue Store T337/338, then T339;
main/SQL/Publish remain coordinated owner gates.

## PRIOR - 2026-09-27 Store migration compatibility checkpoint

T-014-338 has a SOURCE_PARTIAL / LOCAL_TESTED checkpoint at
`evidence/store-first/T-014-338.md`. Read-only target inspection found the
compact `join_session` guard anchor; the first 20260926100000 SQL would have
aborted. The amended migration and read-only preflight accept only the two
inspected spellings. Disposable PGlite positive/negative/replay controls pass.
New target checks confirm the D1 view column order, cart constraint and
trigger names; legacy team/refund/preview duplicate counts are zero, with
66 orders/53 items/5 cart rows. All 13 branch migration versions remain absent
from recorded history, not proof against manual SQL. A bounded retry of the
paid-webhook PostgreSQL test fails at Docker `run` timeout before assertions;
the daemon answers but test containers remain `Created`. A separate disposable
PGlite run of the actual support-outbox migration proves local fan-out, service
claim isolation and lease replay with a failing predecessor control. Neither
is provider/target/browser acceptance. The actual refund-local-settlement SQL
also passes a disposable partial/full/replay and over-capture harness with
stubbed reversal/restock dependencies. See T337 evidence.
Owner-confirmed Obsidian modes/price/printing rules remain locked; 30/30 focused
personalization/quote tests pass. This is not a full migration precheck: target
SQL remains unapplied, D1-D4 fields absent, and provider/device/browser gates
open. Continue T337/338; do not merge, publish or run production SQL.

## PRIOR - 2026-09-27 Store merchant notification checkpoint

T-014-337 is SOURCE_PARTIAL / LOCAL_TESTED at
`evidence/store-first/T-014-337.md`: paid-sale push/history failure no longer
skips the independent admin email, and an admin without a device no longer
gets duplicate fallback plus explicit paid-sale email. The failing-before
regressions and focused49/49 tests pass; TypeScript passes. Support delivery
now falls back to KL for an invalid stored timezone rather than exhausting
email/push retries; order-status resolved RPC errors now surface accurately.
Read-only Lovable target has main/connected SHA08547e3b, PostgreSQL17.6 and
no D1-D4 columns, support outbox or occupancy RPC (base-column controls pass).
The larger `hitpay-webhook-paid-order.test.ts` run stalled and was interrupted,
so its payment proof is NOT GREEN. No provider, inbox, physical device, target
SQL, deployed browser or S07-S22/S26-S30 proof. Classify that test hang and finish
337 before 338-339; do not mark Store accepted.

## PRIOR - 2026-09-27 Store-first source checkpoint

T-014-336 has a SOURCE_PARTIAL / LOCAL_TESTED checkpoint at
`evidence/store-first/T-014-336.md`: measured PDP buy-bar clearance and
PDP-only removal of the hidden-nav shell gap. Focused23/23, Chrome harness
controls15/15, TypeScript/build exit0. No candidate screen/device proof;
S31-S32 remain NOT_RUN. AppShell's hardcoded LTR direction needs the seven-tab
RTL review. Continue T337 payment/merchant/notification source without
calling 334-336 accepted or applying SQL.

T-014-335 has a SOURCE_PARTIAL / LOCAL_TESTED checkpoint at
`evidence/store-first/T-014-335.md`: D4 guarded whole-line manufacturing and
blank-only restock, admin/slip/receipt/CSV source; disposable D4 and D2+D4 SQL
harnesses PASS, focused99/99 plus occupancy5/5, typecheck and production build
exit0. D4 is UNAPPLIED. Target17 concurrency/provider/real staff browser and
334 candidate browser gates remain open. Do not activate required Obsidian
printing or treat 335 as complete. Next: Store UI/order gates336-339, then
Sessions; owner SQL/deployment approval remains separate.

Same worktree/branch/PR15. T-014-332 and T-014-333 are SOURCE_READY /
LOCAL_TESTED only; D1/D2 migrations are UNAPPLIED. T-014-333 preserves
separate same-SKU printed lines, aggregate stock, v1 payment resume and
member cart/checkout quote transport. Focused85/85, typecheck and disposable
PGlite replay pass; see `evidence/store-first/T-014-333.md`. T-014-334 has a
SOURCE_PARTIAL / LOCAL_TESTED checkpoint: PDP modes, quote-gated CTA, opaque
guest draft, receipt/admin snapshot display and quick-add route. See
`evidence/store-first/T-014-334.md`. Preview configured-line/shared-quote source
is now covered by `evidence/store-first/T-014-334-preview.md`; its new 161500 SQL
is UNAPPLIED. Draft clearing, explicit one-time support-login transfer, guest
hydration recovery and auth transition races now have local source/tests in
`evidence/store-first/T-014-334-draft-recovery.md`. Asserted browser gate and
eleven synthetic controls are now local-tested; retained4176 origin failed
dynamic import/product-link checks. See `evidence/store-first/T-014-334-browser-gate.md`.
Real375px/RTL/keyboard/back-navigation334 acceptance remains open on an approved
built candidate. Continue Store layout/order gates336-339 while carrying that
runtime dependency; do not repeat preview/draft work or reset to old SHAs.
Do not activate required Obsidian printing, apply SQL, merge main or publish
without the coordinated owner release gate. Runtime scenarios S01-S32 are
NOT RUN; no provider or target17 concurrency proof is inherited.

## PRIOR - 2026-09-26 Store-first phase boundary

Read `specs/014-final-public-release-closure/store-first-handoff.md` first.
Phase A planning is complete; owner manually switches the root before Phase B.
Luna/Sol then owns implementation/integration, with <=2 scoped workers and one
writer/browser/heavy command. Execution tasks332-339 are0/8, source332-337 are0/6;
runtime0/32 (original22
preserved plus10 extensions). Do not implement until the manual switch.
Store configuration/printing/checkout/admin/notifications/support/layout is first;
Sessions follows. Preserve source7090feb6c and all accepted privacy/auth/chat/count
repairs. PERF telemetry/onboarding are deferred unless an actual Store/security
dependency. No new spec/worktree/server or automatic expensive planner invocation.
Same repair/runtime-0924 worktree and PR15. Main/SQL/Publish require the exact
coordinated approval; branch checkpoint allowed. See plan for proposed migration
train; no new migration body or application code was written in Phase A.

## PRIOR - 2026-09-26 Repair Continuation

Start with `HANDOFF.md` and `specs/014-final-public-release-closure/evidence/release-progress.md`.
Use only `D:\app\ilwirsports2\_codex_work\repair-runtime-0924`, branch `repair/runtime-0924`, PR15.
Remote-verified source: `7090feb6c3f24575502d8031718e4f323f465347`; main remains `08547e3b24967bace12dcb124a8b630eb50c263d`.
Latest milestone: shared allow-listed public sports catalogue, instance-local coalescing/60s expiry, common browser query and genuine-empty/error distinction. Final focused72/72 across13 files, typecheck0, diff-check0;16 validation hashes match. Actor-isolated preferences a2d9b0504 and inbox/history a8104d3 remain preserved.
All four September26 migrations are NOT APPLIED; no new migration in this slice. PERF public cache and private-data prerequisite are LOCAL_TESTED; optional telemetry remains NOT IMPLEMENTED and production savings unmeasured. Server invalidation is instance-local; browser refresh occurs on stale mount/focus/reconnect or explicit invalidation, not a 60s polling guarantee. No new broad lane at the owner's low-usage checkpoint.
T-014-331 records pre-existing onboarding partial-save completion/retry failure; not fixed by cache isolation. TestSprite0.6.0/auth works, but V3 ignores frontend target-url: verify project environment/loaded candidate before running.
NOT DONE: PERF, T-014-331, target PostgreSQL17/policies/build, exact owner cutover/Publish, candidate browser/TestSprite,22 Store cases and whole-app acceptance. No workers or validation processes remain at checkpoint.
Historical entries below retain their original evidence dates and are not current release pointers.

## 2026-09-22 - Store Bundles admin-journey repair (local, not pushed)

- DID: moved `/admin/store/bundles` from the generic authenticated route tree
  into the Store admin subtree. The generated router now makes it a child of
  `AdminStoreRoute`, so it inherits the Store shell and the admin route gate.
- DID: aligned Bundle reads and mutations with the central Store role policy:
  `admin`/`super_admin` have full access, `store_manager` can read and edit,
  and `moderator` can read only. Successful create, update, and delete actions
  now record best-effort before/after admin-audit entries. Read-only staff see
  existing bundles without unusable create, save, or delete controls.
- VERIFIED: focused Store contracts passed **42/42**. Direct TypeScript,
  `git diff --check`, and a fresh Vite build passed. The generated-route guard
  checks all **22** Store-shell destinations and confirms every one inherits
  `AdminStoreRoute`.
- NOT PROVEN: no authenticated staff session, Bundle mutation, audit row,
  deployed Store shell, database RLS policy, or TestSprite candidate-build run
  occurred. This is a local source and generated-router checkpoint only.

## 2026-09-22 - Store PDP audit false-green repair (local, not pushed)

- DID: tightened `/admin/store/pdp-check` so a phone-frame preview can pass
  only after it finds the loaded PDP, an authoritative price, a primary purchase
  control, reviews, FAQ, and trust regions, with no page or region overflow.
  Missing evidence now reports a failure instead of silently passing.
- DID: added stable PDP test identifiers and a pure DOM-inspection contract with
  positive, missing-primary-CTA, overflow, and wiring coverage. A source trace
  also confirms the Store shell's `Preview` is a route link and `Deploy live`
  calls the authenticated, permission-gated deployment server function/RPC;
  homepage save, reorder, and delete controls call their respective server
  functions.
- VERIFIED: focused PDP, Store-admin five-state, and Store-flow tests passed
  **58/58**; direct TypeScript and `git diff --check` passed.
- NOT PROVEN: no authenticated Store-admin mutation, rendered product fixture,
  real deployment, payment, RLS, or candidate-deployment browser run occurred.

## 2026-09-22 - Browser-runtime and client-budget repair (local, not pushed)

- DID: corrected the release bundle gate to inspect browser assets only. TanStack
  Start emits browser code in `.output/public/assets` and Worker/SSR code in
  `.output/server`; counting both made the client budget structurally false.
  The corrected gate exposes two real debts: **732** client assets (limit 400)
  and the initial main asset at **2.14 MiB** (limit 2 MiB). Limits were not raised.
- DID: replaced the public debug endpoint's obsolete synthetic server-function
  probes. Current IDs are build-generated hashes, so it now reports only
  version/preflight state and an honest unprobed inventory. The post-build E2E
  resolves emitted IDs from the Worker manifest and rejects lookup/method-crash
  bodies hidden behind a soft HTTP-200 fallback.
- DID: changed `npm run preview` from Vite's incompatible static preview to the
  emitted Cloudflare Worker config. Local Chrome proof covered six public routes
  at 375px LTR/RTL and desktop: zero measured overflow, small visible controls,
  keyboard dead ends, thin states, or incorrect content-H1 counts. The Home
  route is deliberately excluded on loopback because the local asset binding
  serves the Capacitor shell before the Worker; it must be tested on a candidate
  deployment.
- VERIFIED: targeted bundle/debug tests passed **3/3**, TypeScript passed, a
  fresh Worker build passed, and the strengthened visual harness passed **18/18**
  via system Chrome. Contrast findings remain diagnostic because gradient and
  translucent final-paint sampling needs pixel-aware/deployed evidence.
- NOT PROVEN: no candidate deployment, TestSprite run, authenticated admin flow,
  live checkout/HitPay, or production RLS/migration action occurred.

## 2026-09-22 - Shared-shell and fallback-heading follow-up (local, not pushed)

- DID: moved generic timezone formatting into `src/lib/time-zone.ts`, leaving
  the JAKIM geometry and resolver in the Deen-only reference module. Client-
  reachable server-function helpers now import the small timezone module. A
  source-map check on the final browser build found neither the geometry data
  nor `prayer-reference` in `main`; the resolver remains a separate lazy chunk.
- DID: compacted the six translated base dictionaries without changing their
  public lookup shape, then repaired two browser-found page-heading defects.
  Chats now has one route heading, and Deen preserves its `Deen` heading while
  loading, signed-out/auth-lapsed, or showing a data error.
- VERIFIED: the targeted timezone, JAKIM, i18n, and bundle contracts passed
  **48/48**; TypeScript and a fresh Worker build passed. The browser asset
  report is **10.98 MiB** total and `main` is **1,995.2 KiB**, both below their
  unchanged 12 MiB and 2 MiB limits. Focused Chrome artifact rows for Chats and
  Deen at 375px LTR/RTL and desktop each record one H1, zero overflow, zero
  undersized controls, and no keyboard dead end.
- NOT GREEN: `scripts/check-bundle-size.mjs` still fails the unchanged
  **400-chunk** limit at **733** chunks. A route-family manual-chunk trial was
  rejected and removed because it introduced circular chunk dependencies and a
  2.43 MiB admin chunk. The local Playwright process also failed to exit after
  all focused rows completed, so the per-row browser evidence is valid but is
  not a terminal full-suite pass.
- NOT PROVEN: the local Worker fell back to sign-in due absent backend auth, so
  this validates route fallback semantics only. No candidate deployment,
  TestSprite execution, real user data, admin mutation, HitPay, RLS, or
  production migration action occurred.

## 2026-09-22 - Route UI-state asset coalescing (local, not pushed)

- DID: configured TanStack Router's supported `defaultBehavior` so a route's
  component, pending, error, and not-found UI states share one lazy asset. This
  preserves loader placement and avoids the unsafe route-family manual chunking
  experiment that created circular dependencies.
- VERIFIED: fresh Worker build and TypeScript passed; the focused
  timezone/JAKIM/i18n/bundle packet remains **48/48**. Browser assets reduced
  **733 -> 703** with total JS **10.97 MiB** and `main` **1,996.4 KiB**; source
  maps still exclude JAKIM geometry and `prayer-reference` from `main`.
- NOT GREEN: the unchanged 400-asset gate still fails at **703**. Local direct
  requests to `/chats` and `/deen` returned 200 with no client page errors or
  horizontal overflow, but they entered the expected sign-in fallback because
  the local Worker lacks Supabase variables. This is not authenticated journey
  or production proof.

## 2026-09-22 - Catalogue migration-chain continuity (local, not pushed)

- DID: repaired the historical source for
  `20260914114611_9e70aca5-1d6f-4274-b922-90d69f016948.sql`. Its self-referential
  `CREATE OR REPLACE VIEW ... SELECT * FROM same_view` applied but produced an
  infinitely recursive PostgreSQL rule until the subsequent migration replaced
  it. The migration now changes only the intended view options.
- VERIFIED: the disposable PGlite precheck completes the exact repaired step,
  reads the parent public view, then applies its successor. The source contract
  rejects the self-referential form. No production migration was replayed.
- NOT PROVEN: live migration-history state remains owner/database evidence. A
  database already recorded at the bad intermediate step still needs the
  existing `20260914114939` successor; this source correction affects fresh
  migration replays only.

## 2026-09-22 - Join-session evidence reconciliation (local, not pushed)

- DID: corrected the server wrapper's stale migration reference. Kicked-user
  protection belongs to `20260915100000_join_session_current_gender_and_kicked_guard.sql`;
  the older 20260909 draft is superseded and must not be replayed.
- VERIFIED: focused join/current-schema and waitlist integrity coverage passed
  **32/32**. The source repair reads `sessions.gender`, rejects a kicked row,
  and leaves left-to-rejoin authorization to the guarded successor migration.
- NOT PROVEN: historical release notes conflict on the current live routine.
  `docs/ai/RELEASE_POINTER.md` now contains the required read-only owner probe;
  until it runs, live join status is **UNVERIFIED**, not fixed or broken by
  inference.

## 2026-09-22 - Full local regression gate (Codex, not deployed)

- VERIFIED: `npm.cmd test` completed with **836 passed / 20 skipped** test
  files and **7,313 passed / 185 skipped** tests in 157.52 seconds. The local
  TypeScript gate, focused Profile contracts (**24/24**), and focused
  Store-admin/article contracts (**29/29**) remain green.
- SKIPPED, NOT PASSED: the 20 skipped suites are explicitly environment-gated.
  Docker is unavailable for HitPay paid-webhook and membership-RLS/lease proof;
  other skips require their own integration setup. They must not be represented
  as payment, RLS, concurrency, or provider evidence.
- NOT PROVEN: this is a local source gate. The branch is neither pushed nor
  deployed; authenticated admin mutations, real checkout/HitPay, live RLS, and
  TestSprite candidate-build evidence remain open.

## 2026-09-22 - TestSprite evidence inventory (Codex, no remote run)

- DID: verified the installed TestSprite CLI (0.6.0), authenticated project
  access, and the ILWIR Sports frontend project. Inspected its saved test
  inventory without creating, rerunning, or changing a remote test.
- EVIDENCE: existing coverage includes Store/cart, checkout, membership,
  promotions, order-admin, Store-admin-tab, and keyboard/axe scenarios. The
  inventory also contains stale or non-green evidence: its old Home Kit guest
  funnel failed after the product was renamed, and checkout payment toggle,
  fixed-amount promo, physical fulfilment, several admin order mutations, and
  performance have failed or remain blocked. Stored test statuses date from
  early September and do not cover these local commits.
- NOT PROVEN: TestSprite v3 routing reports that a frontend `--target-url` is
  ignored in favor of the configured project environment. This branch is not
  deployed there, so running now would test an older build and manufacture a
  misleading verdict. Do not call TestSprite green until a candidate deployment
  contains the intended commit and a fresh run records its actual build.

## 2026-09-22 - Profile mobile-target repair and Store-admin source audit (Codex, local only)

- DID: expanded the UX audit's retained target evidence from 20 to 100 rows,
  then repaired every measured Profile 375px target in light and dark themes.
  Row-owned actions now use a real 44px minimum height; isolated inline
  actions use the existing `tap-44` hit area rather than a global overlay.
  This covers the Profile header, honours/rank actions, failure recovery,
  upgrade and session CTAs, XP controls, companion controls, and legal
  acceptance. Separately, ran the read-only Store-admin source facts extractor:
  it found **28/28** declared Store-admin surfaces, no missing surface, and
  one deliberate no-data preview checklist (`admin.store.pdp-check.tsx`);
  the other 27 trace to table/RPC helpers within the extractor's two-hop limit.
- EVIDENCE: fresh local 375px Profile runs report **0** target offenders,
  overflow, missing focus rings, dishonest error states, and inert controls in
  each theme. The six remaining per-theme contrast warnings are explicitly
  limited to the sampler's inability to resolve final sibling-gradient and
  translucent-layer paint, plus brand treatment; they are not touch failures.
  Focused Profile contracts passed **24/24** and TypeScript passed. Focused
  Store-admin and article contracts passed **29/29**, including five state
  surfaces, permission boundaries, publish-gate positive/negative controls,
  article transitions, and admin suppression of the customer Playbook pill.
- NOT PROVEN: source reachability and static contracts do not prove a real
  admin control mutates or reads live data. The existing 25-route Store-admin
  runtime sweep requires owner-provisioned QA authentication and a candidate
  deployment; it was not run, and no credentials, deployment, production SQL,
  or write action occurred. Do not call the Store admin end-to-end ready from
  this checkpoint. The local Profile route is also not an authenticated user
  journey proof.

## 2026-09-22 - Public focus and gold-token accessibility checkpoint (Codex, local only)

- DID: restored a visible `:focus-visible` baseline for raw text-like inputs,
  selects, and textareas that sit outside the shared field component. The UX
  audit now assesses native date/time inputs once at their first focus instead
  of treating Chrome's internal segment tabs as separate controls. Raised the
  darkest shared gold-gradient stop from `oklch(0.55 0.12 82)` to
  `oklch(0.58 0.12 82)`, so black labels on that token clear the 4.5:1
  minimum at its darkest sampled stop rather than only farther along the
  gradient.
- EVIDENCE: the local 375px audit covered `/sessions`, `/clubs`, `/store`, and
  `/profile` in light and dark themes: all eight rows report zero missing focus
  rings; Sessions, Clubs, and Store have no undersized targets, honest states,
  and no detected inert controls. A Store-only rerun no longer reports the
  active `All` filter as a contrast offender. The UX-audit negative fixture
  fired all six detectors (overflow, targets, contrast, focus, states, and
  dead controls). The scoped Home tap-target test passed **5/5**. The local
  `/admin/login` axe gate passed **3/3**, including its pinned 4.12.1 engine
  and intentional negative control.
- NOT PROVEN: this is local-source evidence only, not a candidate deployment,
  authenticated/admin workflow, data mutation, checkout, or provider proof.
  The subsequent Profile mobile-target pass resolved the previously reported
  undersized targets at 375px; do not add a global hit-area overlay because
  adjacent controls could become ambiguous. The contrast sampler still cannot resolve
  sibling paint layers (the Sessions/Clubs active tab) or translucent backdrops
  (the Store member panel); the ILWIR logo mark is also a brand-treatment
  review rather than an automatic color replacement. `scripts/ux-audit.mjs`
  has pre-existing repository-wide Prettier violations, so its executable
  self-test and focused output are the validation for this narrow script edit.

## 2026-09-22 - Seven-tab public local sweep checkpoint (Codex, local only)

- DID: replaced the malformed deep-link tests' fixed 2.5-second observation
  with a bounded wait for the actual, visible `Club not found` or `Piece
  unavailable` outcome. A temporarily slow query can no longer be misreported
  as either a graceful error or a product failure merely because the test
  sampled too early.
- EVIDENCE: stable Chrome local source run passed **24/24** across seven
  cold-load rows, seven signed-out rows, seven 375px overflow rows, both
  malformed deep links, and the forged-session control. The command used
  `--trace=off` only because this Windows host's Chrome trace lifecycle is
  unstable; normal CI trace retention remains unchanged.
- NOT PROVEN: this is a public local-source browser contract, not a deployed
  build identity or backend proof. Signed-in, slow-network, offline,
  mutation, checkout, admin, provider, and TestSprite evidence still require
  a candidate deployment and owner-provisioned QA data.

## 2026-09-22 - Seven-tab keyboard journey checkpoint (Codex, local only)

- DID: added a browser journey that starts away from Home and activates every
  direct bottom-nav destination with keyboard focus and Enter. Each transition
  must land on its exact route, expose the active `aria-current="page"` state,
  and retain a visible main landmark at the owner-approved 360px floor.
- EVIDENCE: stable Chrome local E2E passed **1/1** for all seven sequential
  keyboard transitions. TypeScript, scoped ESLint, and `git diff --check`
  passed.
- NOT PROVEN: this is an anonymous navigation proof only. Signed-in data,
  mutation, checkout, and deployed browser outcomes remain separate gates.

## 2026-09-22 - Seven-tab false-green sweep checkpoint (Codex, local only)

- DID: hardened `e2e/seven-tab-sweep.spec.ts` so its slow rows reject a
  persistent loading state and fatal client errors, its offline rows reject
  browser-generated network pages, and its malformed club/product routes
  require their real `Club not found` and `Piece unavailable` outcomes. A
  forged-session row now also rejects fatal errors rather than recording them
  only as metadata.
- EVIDENCE: stable-Chrome local runs of the two malformed-route rows passed
  **2/2** with their exact expected text and zero fatal patterns. The Home
  offline negative control failed on Chrome's own network page, and the Home
  slow-network negative control failed with `busy=2`; both outcomes prove the
  prior body-length-only assertions can no longer pass without app behavior.
- NOT PROVEN: the sweep intentionally targets a deployed candidate. Local
  source has no Supabase service-role environment, so those strict offline and
  settled-data rows are not deploy verdicts. Do not mark the seven-tab matrix
  green until its signed-in, slow, offline, and break rows run on a candidate
  deployment with owner-provisioned QA identities.

## 2026-09-22 - Browser-contract reliability checkpoint (Codex, local only)

- DID: repaired the local interaction matrix so it fails when a throttled
  route lacks a loading affordance, measures only the toast change caused by a
  double-tap, and tolerates a transient missing `document.body` during
  navigation. It now uses a throttled profile that delivers the SSR shell,
  rather than treating an initial-document timeout as an app loading result.
  The primary-nav E2E had retained an obsolete five-tabs-plus-More contract;
  it now checks the owner-approved seven direct destinations, 44px targets,
  and measured inter-target gaps at the supported 360px floor.
- EVIDENCE: `node scripts/interaction-matrix.mjs --base=http://127.0.0.1:4319`
  recorded **4 PASS / 2 honestly not-exercised / 0 FAIL** with its negative
  control passed. The not-exercised rows are offline initial navigation and a
  real mutating double-click, neither of which local unauthenticated data can
  prove. `PLAYWRIGHT_BASE_URL=http://127.0.0.1:4319`
  `PLAYWRIGHT_BROWSER_CHANNEL=chrome npx playwright test
  e2e/main-nav-seven-tabs.spec.ts --project=chromium --workers=1` passed
  **4/4**. The optional browser-channel switch leaves CI on Playwright's
  default browser; it lets this Windows host avoid its observed bundled-shell
  ICU startup failure. TypeScript, scoped ESLint, and `git diff --check`
  passed.
- NOT PROVEN: the local server has no live Supabase service-role environment,
  so this is not an authenticated seven-tab, cart mutation, checkout, admin,
  provider, or deployed acceptance result. No deploy, production SQL, or
  production credential action occurred.
- NEXT: run the signed-in and deployed rows only with owner-provisioned QA
  accounts and a candidate deployment, preserving the same 360px touch-target
  contract and negative controls.

## 2026-09-22 - Purchase-emission authority hardening (Codex, local only)

- DID: closed two browser-to-service-role gaps in the GA4 purchase claim. A
  signed-in receipt now verifies `orders.user_id`; a guest receipt verifies its
  existing opaque, unexpired `guest_token`; neither raw order UUIDs nor a
  direct public server-function request can consume a claim. The un-applied
  purchase-emission migration now reserves `purchase_emitted` at RLS level, so
  public analytics inserts keep working but cannot pre-claim an order. It also
  stops before index creation if duplicate historical claims need owner review.
  The client receives only a generic `rpc_unavailable` result, not raw
  service-role/PostgREST errors. Separately, error reporting no longer imports
  the `auth-boot` dependent `current-user` module while auth boot is reporting
  its own failure.
- EVIDENCE: focused commerce and error packet: **4 files / 24 tests PASS**;
  TypeScript passed; scoped ESLint on the new/changed contract files passed.
  `node scripts/verify-purchase-emission-claim.mjs` passed **4** disposable
  PGlite cases: migration replay, ordinary-public versus reserved-event RLS,
  service-role exactly-once paid/unpaid outcomes, and duplicate-history
  rejection. `node scripts/verify-support-provider-delivery.mjs` passed **7**
  support outbox cases.
- NOT PROVEN: no production migration, real RLS/grant state, deployed checkout,
  GA4 DebugView, HitPay settlement, or multi-session Postgres race ran. The
  PGlite proofs never connect to Supabase and do not model independent cron
  workers.
- NEXT: before owner applies `20260921093000_purchase_emission_claim.sql`, run
  its duplicate-history and INSERT/ALL policy preflights against the target
  database. Keep the documented owner migration order unchanged and only
  measure purchase events after the candidate is deployed.

## 2026-09-22 - Player identity quick-sheet deferral checkpoint (Codex, local only)

- DID: kept the global player-identity context synchronous but deferred mounting
  and loading `PlayerQuickSheet` until a user selects a player. The provider's
  `useOpenPlayer` contract and close behavior are unchanged; idle customers no
  longer load the quick-profile sheet, profile-card export, or artwork.
- EVIDENCE: focused identity packet: **4 files / 36 tests PASS**; final full
  unit suite: **834 files / 7,306 passed / 185 skipped / 0 failed**. TypeScript
  passed; touched ESLint had **0 errors** (the provider retains its pre-existing
  Fast Refresh advisory because it exports both a component and the shared
  `useOpenPlayer` hook). A production sourcemap build completed with
  `main-tOmd3LtH.js` at **2,240,688 bytes / 680,848 gzip bytes**, down from
  the immediately preceding 2,350,620 bytes / 713,525 gzip bytes. The main
  map contains only `PlayerIdentityProvider`; `PlayerQuickSheet`,
  `ProfileCardExport`, `PlayerCardExportSheet`, and `PlayerCardArtwork` are in
  on-demand assets.
- NOT PROVEN: no deployed avatar-tap-to-profile journey or cold-chunk latency
  measurement exists from this local checkpoint. This changes neither profile
  authorization nor the quick-profile server reads.
- NEXT: commit the scoped source, test, and handoff update. Push only with
  fresh owner authorization.

## 2026-09-22 - Admin route search-contract split checkpoint (Codex, local only)

- DID: extracted the Player Command Center URL search validation contract from
  the 153 kB `admin-operations-registry` into
  `src/lib/admin-player-command-search.ts`. The `/admin/users` route now
  imports only its tab, sheet, and UUID validators at route-validation time;
  the registry re-exports that contract so existing resolver consumers retain
  their behavior. This keeps the registry in the lazy `AdminSurfaceGuide`
  chunk instead of the shared customer entry.
- EVIDENCE: focused route/registry packet: **3 files / 26 tests PASS**;
  final full unit suite: **833 files / 7,305 passed / 185 skipped / 0 failed**.
  TypeScript, touched-file ESLint, and `git diff --check` passed. A production
  sourcemap build completed with
  `main-CNo_F730.js` at **2,350,620 bytes / 713,525 gzip bytes**, versus the
  immediately preceding 2,465,511 bytes / 743.34 kB gzip entry. Source-map
  inspection found only `admin-player-command-search.ts` (60 mapped segments)
  in main and found `admin-operations-registry.ts` in the on-demand
  `AdminSurfaceGuide` asset.
- NOT PROVEN: no deployed `/admin/users` browser journey, real admin session,
  or Core Web Vitals result is available from this local source checkpoint.
  This does not change authentication, authorization, database, or admin
  business logic.
- NEXT: commit the scoped source and test changes. Push only with fresh owner
  authorization.

## 2026-09-22 - Root operational tooling deferral checkpoint (Codex, local only)

- DID: moved the staff lens and all operational diagnostics behind explicit
  client-side activation gates. Ordinary customers no longer load the staff
  status/RPC/realtime path unless they have already opted into the staff lens,
  and production customers no longer load analytics, SEO, performance, or
  backend diagnostic overlays unless their existing debug contract enables one.
  The existing storage keys, URLs, custom events, staff authorization checks,
  and admin analytics toggle semantics are preserved.
- EVIDENCE: focused root packet: **6 files / 51 tests PASS**; the final full
  unit suite completed **832 files / 7,303 passed / 185 skipped / 0 failed**.
  TypeScript, touched-file ESLint, and `git diff --check` passed. A production
  sourcemap build completed with an initial main asset of **2,465,511 bytes /
  743.34 kB gzip**, down from **2,496,006 bytes / 753.46 kB gzip** before these
  two deferrals. The initial source map contains only the small
  `DeferredStaffLensBanner` gate; it excludes `StaffLensBanner`,
  `use-staff-lens`, its server function, and all four diagnostic overlays, each
  of which is emitted as an on-demand chunk.
- NOT PROVEN: no deployed Core Web Vitals measurement, authenticated staff
  browser journey, or live debug-toggle click path was available from this
  local source checkpoint. TestSprite CLI `0.6.0` is authenticated, but its V3
  frontend runner targets the project environment rather than this unpushed
  branch. The build delta is not a claim about production LCP.
- NEXT: push/review only with explicit owner authorization, then measure
  customer and staff routes on the deployed candidate.

## 2026-09-22 - Home feed dependent-query concurrency checkpoint (Codex, local only)

- DID: removed the source-level three-query waterfall after the home feed's
  primary parallel read. Product artwork, visible-session capacity hints, and
  host presentation now begin together through `loadHomeFeedFollowups`; an
  individual enrichment failure preserves the rest of the feed and is reported
  through the server error path without raw row data. The same realtime event
  now refreshes both the hero's `home-feed` data and the discovery rails, rather
  than leaving the hero stale behind a discovery-only invalidation.
- EVIDENCE: the behavioral concurrency test proves all three PostgREST queries
  start before any response settles, preserves mapped imagery/counts/host data,
  skips empty `IN` queries, and exercises an error response. A dedicated cache
  contract proves a realtime event invalidates both query families. Home packet:
  **5 files / 34 tests PASS**. New files are lint-clean; direct TypeScript
  completed without diagnostics. Final unit suite: **828 files / 7,291 passed /
  185 skipped / 0 failed**.
- NOT PROVEN: no deployed latency trace, live Supabase query timing, or browser
  Core Web Vitals measurement was possible from this local source checkpoint.
  The change removes source-proven sequential dependency latency; it does not
  claim a particular production LCP or endpoint duration.
- NEXT: push/review this branch only when explicitly authorized, then measure
  the deployed authenticated home route before declaring the feed-performance
  user journey complete.

## 2026-09-22 - Support provider outbox checkpoint (Codex, local only)

- WORKTREE: `D:/app/ilwirsports2/_codex_work/release-accelerator-0922`; branch
  `codex/release-accelerator-0922`. Local commit `e466c9e84` is not pushed. No
  production mutation occurred.
- DID: extended the existing `notification_deliveries` ledger with a
  service-role-only, lease-based provider outbox. The support trigger now marks
  a delivery ready only after `enqueue_notification` accepts its in-app row.
  The existing authenticated minute hook calls the central `notify.server.ts`
  entry point, which drains FCM and internal-admin email work with per-channel
  state, bounded retry, and a stable email idempotency key. It never reads
  `support_messages`, and its metadata contains audience only.
- EVIDENCE: `node scripts/verify-support-provider-delivery.mjs` passed 7
  disposable PGlite cases: redaction, accepted-job creation, claim exclusion,
  retry, terminal non-replay, muted-recipient suppression, and migration replay.
  Focused support packet: **31/31 PASS**. `tsc --noEmit` and `git diff --check`
  passed. The harness is single-session and never connects to production.
- OWNER SQL ORDER: apply and commit
  `20260921090000_support_notification_fanout_repair.sql`, then
  `20260921093000_purchase_emission_claim.sql`, then
  `20260921100000_support_notification_preference.sql`, then
  `20260921110000_support_provider_delivery_outbox.sql`. Do not execute these
  from an agent worktree. The first migration's enum addition must commit before
  any support message is processed.
- NOT PROVEN: production grants/RLS, live cron invocation, provider email,
  physical-device FCM, and inter-process crash recovery. FCM is at-least-once
  across a crash after provider acceptance but before durable attempt recording;
  ordinary retries exclude already-recorded successful token tails. Do not call
  the provider legs live until those owner/deployment checks pass.

## 2026-09-22 - Support notification preference checkpoint (Codex, local only)

- LOCAL COMMIT: `7cece7dab` on `codex/release-accelerator-0922`; this commit is
  **not pushed** and no production mutation occurred.
- DID: added the owner-gated, append-only
  `20260921100000_support_notification_preference.sql`. It adds default-on
  `profiles_private.notif_support` and maps the `support` enum through the
  existing `SECURITY DEFINER` preference gate. The setting, reset-defaults,
  generated types, direct dispatcher, and campaign dispatcher now carry the
  same field.
- EVIDENCE: focused preference/migration packet **52/52 PASS**; disposable
  PGlite migration execution passed the three required outcomes
  `false -> denied`, `true -> allowed`, `minimal mode -> denied`; full unit
  project **825 files / 7,279 passed / 185 skipped / 0 failed**. TypeScript and
  `git diff --check` passed before the final full suite.
- OWNER SQL ORDER: apply and commit
  `20260921090000_support_notification_fanout_repair.sql`, then
  `20260921093000_purchase_emission_claim.sql`, then
  `20260921100000_support_notification_preference.sql`. Do not run any here;
  this is source-only ordering for the owner package.
- NOT PROVEN: a database trigger cannot itself execute TypeScript provider code.
  In-app support notification + preference behavior is locally exercised; FCM
  and email provider attempts remain a separate deployed/provider proof and
  must not be inferred from the enqueue row.

## 2026-09-22 - Release-test integrity checkpoint (Codex, local only)

- WORKTREE: `D:/app/ilwirsports2/_codex_work/release-accelerator-0922`
- BRANCH: `codex/release-accelerator-0922`, commit `f8aed5160`, based on the
  release candidate; this commit is **not pushed**.
- DID: made required admin route and invite-surface guards fail when their source
  file disappears; re-enabled the stale `normalizeHomeFeed` unit coverage against
  its current `{ sessions, mvps, clubs }` contract; restored the real home-skeleton
  assertion; and made the RLS network proof opt-in and fail loudly once requested
  instead of swallowing a transport failure.
- EVIDENCE: focused feed packet **5 files / 32 tests PASS**; focused admin/invite
  packet **4 files / 51 passed / 1 intentionally skipped live probe**; full unit
  project **824 files / 7,276 passed / 185 skipped / 0 failed**; direct TypeScript
  completed without diagnostics; `git diff --check` passed.
- RUNTIME BOUNDARY: the deployed admin screenshot showing `PLAYBOOK 1/4` is not
  reproduced by this candidate source: `__root.tsx` excludes `pathname.startsWith("/admin")`,
  and the guard passed. Treat that as a stale-deploy/owner verification item, not
  proof that the source fix regressed.
- NOT DONE: no production SQL, Lovable Publish, main merge/push, deployed
  TestSprite, authenticated browser acceptance, HitPay settlement, email delivery,
  or physical-device FCM proof. Generated sport-hub reports and local Ruflo runtime
  artifacts remain deliberately unstaged.
- NEXT: obtain owner authorization before pushing `f8aed5160` to the release
  branch, then verify the remote SHA; deployment/runtime gates remain separate.

## 2026-09-22 - Release accelerator checkpoint (Codex)

- WORKTREE: `D:/app/ilwirsports2/_codex_work/release-accelerator-0922`
- BRANCH: `codex/release-accelerator-0922`, based on candidate
  `implement/014-final-public-release-closure` at `5075d12acd483caf82c195d81bf86b8b9f44f510`.
- DID: fixed `vitest.config.ts` to derive its alias root from `import.meta.url`; the
  ESM-safe loader no longer depends on the undefined Node `__dirname` global.
- EVIDENCE: focused commerce/boundary suite **5 files / 64 tests PASS** with
  `node node_modules/vitest/vitest.mjs run --configLoader runner --project unit ...`
  and no preload shim; direct `node node_modules/typescript/bin/tsc --noEmit` completed
  without diagnostics; `git diff --check` passed. The full unit project on the parent
  candidate completed **823 files / 7,267 passed / 194 skipped / 0 failed**. The
  disposable commerce precheck completed **35 behavior cases PASS**, and the public
  view repair chain applied and replayed successfully in the disposable PGlite database.
- TOOLING LIMIT: the local Ruflo skill is present, but no `ruflo` executable is installed
  or discoverable; `ilwir-codebase-workflow` is absent from the local skill index. Neither
  capability is claimed as executed.
- NOT DONE: no production SQL, Lovable Publish, main merge/push, HitPay sandbox settlement,
  deployed TestSprite run, authenticated browser acceptance, email-provider delivery, or
  physical-device FCM proof. Those remain owner/deployment gates, not source-green claims.
- NEXT: review commit `b119d97f9`, then push only the feature branch if authorized; owner
  applies the two Spec 014 migrations and publishes the candidate before deployed proofs.

## 2026-09-22 - Feature-only push verification (Codex)

- PUSHED: `implement/014-final-public-release-closure` fast-forwarded from
  `5075d12acd483caf82c195d81bf86b8b9f44f510` to
  `61de8e6dc30c704b8a74daa662007c04b308cc01`.
- EVIDENCE: direct `git ls-remote` verification returned the same
  `61de8e6dc30c704b8a74daa662007c04b308cc01` for the remote feature ref. No main
  ref, Lovable publish, production SQL, or credentials were touched.
- LOCAL_ONLY: the three generated sport-hub QA reports remain unstaged in the
  isolated worktree and were intentionally excluded from the push.
- NOT DONE: owner/deployed gates remain unchanged: production migrations, deployed
  TestSprite, HitPay settlement, authenticated browser acceptance, email delivery,
  and physical-device FCM proof.

## 2026-09-15 - current read-only convergence checkpoint

- WORKTREE: `D:/app/ilwirsports2/_codex_work/ilwir-final-0915`
- BRANCH: `ilwir-final-0915` -> `codex/commerce-kernel-convergence`
- LOCAL_HEAD: `9a0b3bf67d113b56ff3abfa3b92d3366d08af905`
- FEATURE_REMOTE_SHA: `9a0b3bf67d113b56ff3abfa3b92d3366d08af905` (direct `git ls-remote` verification)
- ORIGIN_MAIN: `9600f8976714cedbcbfd4d55c8aeabbd9fbff640`; no main merge was performed.
- LIVE_READ_ONLY: products `12` / active `4`, variants `45`, orders `59`, paid orders `9`, memberships `6`, billing intents `46`.
- LIVE_SCHEMA: `sessions.gender`, `joins_locked`, and `qr_token` exist; `sessions.gender_restriction` does not. Live `join_session` still reads the retired column, so the join path remains a production P0 until the owner-gated migration is applied and postchecked.
- LIVE_PRIVILEGES: `create_notification` remains service-role-only; authenticated still has `EXECUTE` on `restock_order_items` because the least-privilege migration is not applied.
- MIGRATION_HISTORY: no rows for `20260914040000`, `20260914090000`, `20260914163500`, `20260914200000`, `20260914210000`, or `20260915100000`. No SQL was executed.
- CURRENT_EVIDENCE: focused source regressions passed 7 files / 81 tests; admin article publish-gate passed 1 file / 3 tests. The admin Store source inventory found handlers or links for the listed controls, but this is not deployed browser/runtime proof.
- OWNER_BOUNDARY: do not apply production SQL, publish Lovable, merge/push `main`, or claim deployed TestSprite/HitPay/FCM proof from this worktree.
- NOT DONE: live migration application/postchecks, deployed admin/store journeys, fresh deployed TestSprite run, sandbox payment settlement proof, and physical-device FCM delivery.

## 2026-09-15 - club chat RLS convergence checkpoint

- SOURCE_CODE_CHECKPOINT_SHA: `4fa3f9661bf00ada0cbbeb87cd9500db2feb0072`
- FEATURE_REMOTE_CODE_SHA: `4fa3f9661bf00ada0cbbeb87cd9500db2feb0072`
  (verified with `git ls-remote` on `codex/commerce-kernel-convergence`).
- DID: moved club-chat access, block, message, and mute reads to the
  request-scoped Supabase client; kept service-role use to bounded channel
  control metadata/provisioning and display-only profile columns. Corrected
  `about_membership` to remain explicitly unshipped.
- EVIDENCE: focused club/chat/section suite passed 85/85; direct TypeScript
  passed; `git diff --check` passed; feature-only push and remote SHA verified.
- NOT PROVEN: owner application of
  `supabase/migrations/20260904120000_club_chat_schema.sql`, deployed chat
  reachability, or live PostgREST/RLS behavior.
- NEXT: owner applies the chat migration and opens a deployed room as a member;
  no production SQL or main merge was performed here.

## 2026-09-15 - PDP navigation lifecycle checkpoint (latest code)

- SOURCE_CODE_CHECKPOINT_SHA: `32d331a15f710b22ec71740c89bea87a7b13ae09`
- FEATURE_REMOTE_CODE_SHA: `32d331a15f710b22ec71740c89bea87a7b13ae09`
  (verified with `git ls-remote` on `codex/commerce-kernel-convergence`).
- DID: made the shared `BottomNav` publish/release its `--bottom-nav-h` token
  when the route enters or leaves `/product/*`, so PDP sticky purchase bars do
  not inherit a stale or missing bottom-nav offset after navigation.
- EVIDENCE: focused layout/mobile suites passed 54/54; direct TypeScript passed;
  `git diff --check` passed; the 8 GB Vite/Nitro production build passed.
- LOCAL RUNTIME LIMIT: the local `/store` route rendered, but its backend
  overlay reported the expected missing local `SUPABASE_SERVICE_ROLE_KEY`.
  This is not production proof.
- NOT PROVEN: browser rendering on this host (Chromium ICU startup failure),
  deployed TestSprite (credential-file `EPERM` and no deployed target), live
  PostgREST/RLS, production SQL, HitPay settlement, and FCM device delivery.
- NEXT: keep working from this isolated feature worktree; do not merge main,
  publish Lovable, or apply production SQL without owner authorization.

## 2026-09-15 - fresh Lovable runtime recheck

- `origin/main`: `9600f8976714cedbcbfd4d55c8aeabbd9fbff640`.
- Direct remote feature SHA: `6552972142ec3b257064039a37475b73fac8ec87`.
- Live migration history returned zero rows for `20260914040000`,
  `20260914090000`, `20260914163500`, `20260914200000`, `20260914210000`,
  and `20260915100000`.
- Live schema has `sessions.gender`, `joins_locked`, and `qr_token`, but no
  `gender_restriction`; live `join_session` still selects the retired column.
- Live privileges still grant `authenticated` EXECUTE on
  `restock_order_items`; `create_notification` remains service-role only.
- Live counts are products `12` (`4` active), variants `45`, orders `59`,
  sandbox-paid orders `9`, memberships `6`, and billing intents `46`.
- The P0/P1 source packet passed `19` focused files and `193/193` tests.
- The full unit project then passed `788` files (`19` skipped) and `7,038`
  tests (`172` skipped), exit `0`; the skips are the existing Docker/HitPay
  server-proof cases.
- `npx.cmd tsc --noEmit --pretty false -p tsconfig.json` passed with exit `0`.
- `npm.cmd run build` passed through Vite client/SSR and Nitro Cloudflare
  generation with the repository's 8 GB heap; only existing bundle-size,
  client-directive, and PWA glob warnings were emitted.
- NOT PROVEN: owner SQL application/postchecks, sandbox checkout runtime
  proof for promo/welcome discounts, deployed browser/TestSprite journeys,
  HitPay settlement beyond existing rows, and FCM device delivery.

## 2026-09-15 live recheck (read-only)

## 2026-09-15 MCP boundary reconciliation

The feature tip now includes `fae3748b3a22ed7748ef5be676591a0a01a0e8db`.
The MCP inventory was reconciled from the current registry: 65 non-helper tools
are imported and registered, including the three marketplace-import tools omitted
from the old 62-row document. The read-only audit now allow-lists the three
getter RPCs and rejects an arbitrary state-mutating RPC in its negative control.
Focused evidence: `mcp-boundary-audit.test.ts`,
`all-mcp-tools-registered.test.ts`, `mcp-registry-count.test.ts`, and
`all-routes-mounted.test.ts` passed with 20/20 tests. The checkpoint was pushed
to `codex/commerce-kernel-convergence` and verified with `git ls-remote`.
This closes the source/documentation gate only; provider runtime, deployment,
and owner-gated SQL remain unproven.

The same reconciliation pass confirmed Spec 006 S-C11f was already implemented:
`ClubActionTiersView` uses the localized tier keys and the focused club/i18n
coverage passes 11/11. The task ledger now records it as source-complete while
browser and screen-reader delivery stays external.

Resume from `D:/app/ilwirsports2/_codex_work/ilwir-final-0915` on the feature
branch only. The exact live migration-history query returned no rows for the
six owner-gated IDs `20260914040000`, `20260914090000`, `20260914163500`,
`20260914200000`, `20260914210000`, and `20260915100000`.

Direct live evidence: `sessions.gender` exists and observed values are `any`
and `male`; `sessions.gender_restriction` is absent, but live `join_session`
still selects it. Both `anon` and `authenticated` can select `sessions.qr_token`.
`authenticated` can execute the SECURITY DEFINER `restock_order_items(uuid)`.
The live XP trigger still awards the verified-attendance event on status alone.

Owner SQL order is: restock least privilege -> deliberate attendance XP draft
-> QR column revoke -> attended-at server boundary -> current-schema join repair.
Do not execute production SQL from this worktree. The Flex policy migration is
not in that order because its applied state/effect remains unverified.

The source checkpoint is `44afcde1a81a1c8853d3a2e4feb47e69b19a6d4f`, which also
adds a regression ensuring a later QR check can upgrade a host-attested row.
The current local release contents are source checkpoint `44afcde1a`, build
checkpoint `550e20033`, and the release pointer checkpoint
`b8888625501875077027c06ead0b1f3d9d0fa1b3`. That feature checkpoint was
pushed and verified with `git ls-remote`; it is not deployed or published.

## CURRENT POINTER - 2026-09-15

Read `docs/ai/RELEASE_POINTER.md` first. The current isolated source/build
candidate is `550e20033` on `ilwir-final-0915`, with the release pointer
checkpoint `b8888625501875077027c06ead0b1f3d9d0fa1b3`; the latest
source-code checkpoint is `44afcde1a81a1c8853d3a2e4feb47e69b19a6d4f`, based on
verified `origin/main` `9600f8976714cedbcbfd4d55c8aeabbd9fbff640`. It includes
the join-schema repair, session-capacity reconnect repair, best-effort session
notifications, refund regression coverage, and the membership-aware Flex rating
history fix. It is not deployed, published, or applied to production SQL.
The latest store checkpoint also makes cancel/refund restock failures visible:
a rejected or resolved-error privileged RPC writes an admin audit and returns an
actionable reconciliation error rather than false success; live restock
persistence and retry remain owner/runtime evidence gaps.
The host side of `joinSession` now also uses the central quiet-hours,
preference, dedupe, in-app, and FCM enqueue ladder for joined/waitlisted
outcomes; real device delivery remains unproven.
The full unit project completed with 788 files passed, 19 skipped, 7,037 tests
passed, and 172 skipped. Direct `tsc --noEmit`, the repository `npm.cmd run
build` wrapper, and the 8 GB Vite/Nitro production build all passed after the
Node-native prebuild fix. The browser
project remains blocked by the host Chromium ICU startup error
(`Invalid file descriptor to ICU data received`), not a collected unit failure.
TestSprite CLI `0.6.0` is installed, but `testsprite auth status` is blocked by
`EPERM` reading `C:\Users\joo\.testsprite\credentials`; no deployed target was
available, so no TestSprite run is claimed.
The project delegation fleet at `.delegate/config.json` is validated and
trusted: `plan` uses Codex Astra, `advisor` uses OpenCode Muse, `feature` uses
Codex Luna, and `worker` uses AGY Gemini. Setup does not dispatch workers.
The reproducible disposable SQL gate is `npm.cmd run qa:commerce:precheck`.
It provisions ignored PGlite `0.5.8` when needed, then runs the public
catalogue boundary, public-read repair, and commerce migration harnesses; the
current run passed the boundary, public-read repair `10/10`, and migration
behavior `35/35`. This does not prove production RLS/PostgREST or
multi-session concurrency.
Earlier source packets include `cd7ed4fdc5d8d411edcb58e43de29d2f0243573f`:
HitPay admin/runtime readiness checks now follow the same mode-specific
credential resolver as checkout, while returning only booleans and mode.
Focused payment coverage is 26/26 plus an adjacent 69/69 provider-boundary
batch; direct TypeScript remains green.
and `9340f8925a459b9160b6aab299748b9a4eb3aa34`:
the Club banner back control is now safe-area-aware, inline-start aligned,
and high contrast without changing the shared 44px hit target. Club/UI
focused coverage is 33/33; browser rendering is still blocked by host ICU.
The checkpoint below is historical context and must not override the current
pointer.

## CURRENT LOCAL CHECKPOINT - 2026-09-12

Resume from feature branch `codex/wave0-convergence-0912` in the isolated
worktree, with `origin/main` at `b0228b4ccc8783850d535ca007089af59c9b10d4`.
The candidate is ahead of main and must not be merged to main or published
without the remaining runtime gates. The current source checkpoint is
`2cc8f4c16`. It extends the Store/MCP read-failure wave with fail-closed admin
Audit, Products, Settings, and Bundle surfaces; complete product-audit event
coverage; verified publish/draft rollback; retention failure reporting; a
truncated-order guard for the admin overview; and public-catalogue consumer
hardening for wishlist and review paths.
The focused Store/MCP/UI gate is 12 files, 62 passed, and 27 skipped; the
post-checkpoint MCP integrity/read gate is 2 files and 9 passed.
The latest full local unit run reached 748 passed and 19 skipped files, with
6,694 passed and 172 skipped tests; one existing build-version-emitter test
timed out under full-suite load but passed 7/7 in isolation. Treat that as a
suite-load classification, not a green full-suite gate.
The direct TypeScript compiler, focused regression gates, public catalogue
verifier, Prettier, and `git diff --check` pass.
The repository `npm run typecheck` wrapper remains blocked on this Windows host
because it invokes unavailable `bash` and `true`; run `npx.cmd tsc --noEmit`
directly for the compiler gate. Browser Storybook remains blocked by Chromium
ICU startup. `WARP_EXTERNAL_REVIEW_BLOCKED` and the later redacted advisory
runs are recorded in `docs/ai/DECISIONS.md`; do not treat Warp advice as source
inspection. PR #1 at `18bf4065c45484555907f4062766d5b68522630a` is integrated
on this feature branch, not merged to `main`.

The Fable relay was run with `claude-5-1-fable-medium`; Astra was attempted
with `gpt-6-astra-high` but Warp reported exhausted AI credits before returning
an advisory. Neither external run changed files or authorizes a release. No
production SQL, Lovable Publish, live HitPay cutover, deployed TestSprite run,
or browser deployment proof was performed in this wave. TestSprite `0.6.0` is
present, but local auth is blocked by `EPERM` reading its credentials and no
deployed target is available.

The current Store boundary wave (`2cc8f4c16`) makes existing-product admin
mutations fail closed on an uncertain pre-read; resolves wishlist product data
through the public catalogue contract; prevents review eligibility from using a
revoked caller-scoped raw embed; preserves unavailable wishlist rows without
private product metadata; and adds negative-control tests for importer truth and
feed filtering. Astra's source review still requests owner/runtime proof for
wishlist and review access, the intervening migration replay, and the remaining
Home/SEO child-error paths. These are not release-green from source tests alone.

The previous implementation checkpoint `189e889164729277e1e079b2e21b115e8f40bb2d`
added the admin schema metadata RPC and the public catalogue boundary
reconciliation. The previous local source checkpoint `b3fb4c84c5607343e170a31f79875f3cab9f9e3`
adds the next bounded Store hardening slice: product SEO draft saves no longer
report success before the second write, bundle cart writes propagate
lookup/update/insert failures, and Store admin staging, schedule, analytics,
offers, and discount reads fail closed instead of fabricating empty or zero
data. The fresh focused Store gate is 102/102; the full suite, browser project,
and deployed runtime remain separate evidence classes.
The source/test contract checkpoint `fb7341f50` also closes the auth-boot,
mock-contract, stale release-assertion, and security-regression test drift
found during the full-suite classification. The two migrations are
`NOT_APPLIED` owner gates. TestSprite `0.6.0` is present, but local auth is
blocked by `EPERM` reading its credentials and no deployed target is available,
so no deployed TestSprite run is claimed.

Importer PR #1 (`18bf4065c`) was independently reviewed and integrated into
the feature branch as `b94810e01`, with `1bfd04f5c` preserving the explicit
`supabaseAdmin` service binding required by the revoked-catalogue scanner. The
importer/MCP focused gate passed 11 files and 80 tests; the post-resolution
negative-control batch passed 5 files and 44 tests; the full unit gate remained
green after integration. PR #1 is not merged to `main`.

The deployed Store snapshot exposed a shared-shell defect: the customer
membership Playbook pill was suppressed on `/store` and `/product` only, so it
could float over `/admin/*` even while admin bottom navigation was hidden.
`74f085e7a` scopes the pill out of every admin route and adds a regression
contract. The admin-shell/root-hydration gate passed 3 files and 10 tests; the
full unit gate remained green. This is source plus deployed-observation
evidence; the feature branch is not published.

The same deployed browser audit exposed React hydration error #418 on
`/profile`. Source review identified `XpGuidanceCard` reading a dismissal key
from `localStorage` during render, which could make the first client tree differ
from SSR. `30fc16c03` defers that read to an effect and adds a regression
contract; the focused gate passed 3 files and 7 tests, and the full unit gate
passed 6,644 tests. The fix is not deployed, so the live profile proof remains
open.

`56051318d` also closes a low-risk importer truth defect: the legacy Apify
dataset mapper no longer invents `Untitled #N` for a missing source title, and
the bulk admin action excludes title-less rows before draft creation. The
focused importer batch including this negative control passed 17 tests; no
live marketplace extraction or draft write was attempted.

`44d230aec` adds the missing `orders.paid_at` projection to the Store admin
morning briefing and a regression contract; its focused gate is 14/14. The
full unit gate then passed 6,650 tests with 172 skipped and zero failures after
the ESLint contract timeout was hardened at `e860515b9`. The previous
`107b6ef32` checkpoint fixes the admin Articles list Publish/Unpublish path. The browser
now sends only `{id, status}`; the server loads the current article explicitly,
runs the SEO gate against stored content, applies a narrow optimistic-
concurrency status update, and audits the result. The focused transition gate
passed 3 tests; the current full unit gate passed 6,650 tests.

`16d62f592` makes the MCP `admin_store_overview` tool fail closed when any KPI
query or its feed read reports an error, instead of returning partial zero or
empty data. Its focused contract gate passes 4/4. This is source/test evidence
only; the deployed admin response and live grants remain unverified.

`13e07be4e` extends that boundary to filtered admin product feeds and the
customer orders/boosts and rewards MCP reads. Query failures now return an
explicit `store_read_failed` or `feed_failed` result instead of empty rows or a
zero balance. The combined focused MCP gate passes 7/7.

`ff1912015` closed the remaining Store admin rollback-preview count fallback:
the live product, collection, and homepage-section count reads now propagate
Supabase errors instead of displaying fabricated zero counts. The focused
Store/MCP read gate passes 4 files and 24 tests, and the full unit gate passes
6,655 tests. The subsequent `9c2083806` checkpoint closes the additional MCP
product/import diagnostic paths identified by the read-only audit; see the
current checkpoint above for the 11-file, 60-test proof.

The current source hardening includes defensive defaults in
`src/components/seo/RelatedContent.tsx`; its public-club regression passes 5/5.
The service role retains private raw-table access and now has explicit read
access to the rebuilt public views; anon/authenticated raw catalogue access is
removed by the owner-gated migration. No production SQL, Lovable Publish,
HitPay live cutover, or main integration was performed.
Keep production SQL, Lovable Publish, HitPay live cutover, and main integration
closed until their explicit evidence exists. Read `docs/ai/RELEASE_POINTER.md`
before taking the next lane.

Read `docs/ai/RELEASE_POINTER.md` first. It is the current source-of-truth
pointer for branch ancestry, SQL gates, runtime evidence, and the 001-011 task
inventory. The checkpoint material below is historical context only.

---

# MUSE SPARK 1.3 ROOT CHECKPOINT - 2026-09-08 (historical)

- Canonical `codex/commerce-kernel-convergence` @ `d8b241ee1`, remote-verified
  after push. Deployed still orphan `bd2b35f2d` â€” NOTHING in this branch is
  live. All six Â§3 migrations + three DRAFT SQL still unapplied (live probes:
  store_public_products 404, sports/sponsors/clubs 200-with-0-rows, sessions 3,
  leagues 4, league_seasons 4).
- Five fresh-context workers (depth one) audited the merged tip; root reviewed
  and integrated. P0 FIXED: billing page's cancel was fail-open (customer told
  "auto-renew off" while provider could keep charging) â€” now consumes the
  provider-first fail-closed cancel; toast states auto-renew is still ON on
  provider refusal. P1s FIXED: receipt-status error+retry, guest-receipt
  retry, ChatModeration focus trap, MotionConfig reducedMotion=user app-wide,
  dead tournament handleRegister removed, realtime failure telemetry deduped
  per (uid,reason)/session (the 46k storm = every retry cycle of every mount
  reporting while the shared socket flapped).
- GATES: tsc 0 Â· unit 6393/0 (703 files) Â· build exit 0 Â· precheck 35/35 Â·
  owner-apply 513 PASS.
- Store money path audited CLEAN by worker A (server-computed amounts, quote
  hash, webhook HMAC+amount verify; no client money reaches a write).
- NOT PROVEN: sandbox payments (no HITPAY_* env â€” BLOCKED_EXTERNAL), deployed
  browser/TestSprite (needs Publish), realtime socket-drop root cause (needs
  post-deploy logs), membership history drafts (owner applies), club invite
  entity (absent â€” possibly intentional).
- NEXT: owner applies six Â§3 migrations + three drafts â†’ Publish â†’ verify
  version.json == d8b241ee1 â†’ production QA (store home/PDP/cart/admin,
  realtime NEW-error baseline, adsense re-audit) â†’ credentialed sandbox E2E â†’
  HITPAY_LIVE_CUTOVER_READY decision.

# LUNA BROWSER DEFECT WAVE + RELEASE QA — 2026-09-08 (integrated into canonical by root)

# LUNA BROWSER DEFECT WAVE â€” 2026-09-08

DID: Live BROWSER QA against deployed `bd2b35f2` (84 rows / 7 widths). Fixed accepted-tree defects:
- `/compete` mobile overflow containment (`overflow-x-hidden` / min-w-0 cards) + IntroSplash paint containment
- Legal `/privacy`+`/terms` hydration risk: freeze `COMPANY.copyright` year; stabilize LegalReader minute estimate
- Root `#main-content` clips horizontal overflow

EVIDENCE: BROWSER live deploy measured 17 defects (compete overflow 5â€“60px; privacy/terms React #418). UNIT 32/32 focused; TYPECHECK 0. LOCAL browser re-proof of fixes NOT run (deploy lag). NOT PROVEN on live until Publish.

NEXT: Astra review/integrate; Publish to clear deploy lag; re-run `node scripts/luna-browser-qa.mjs`.

---

# LUNA RELEASE QA CHECKPOINT â€” 2026-09-08

| | |
|---|---|
| WORKTREE | `/workspace/ilwirsports-9756ead5-luna-qa` |
| BRANCH | `codex/luna-release-qa-0908` tracking `origin/codex/commerce-kernel-convergence` |
| BASE / CURRENT ROOT | `6bd18509890c66b295bfd6e09859746ed25d3d4d` verified on remote feature branch |
| DEPLOYED SHA | `bd2b35f2d7b7bb7f8b23057b9cbdee9055d5f76e` (`branch: "__orphan__"`) â€” NOT this tree |
| ROLE | Merged-tree release QA + defect executor under Astra |

## Worker classification (recovered, not re-run)

| Worker | SHA | Status |
|---|---|---|
| Money | `48ec6725a` + follow-up `21fc1d07e` | ACCEPT â€” already integrated on root |
| Clubs | `e11e760c5` | ACCEPT â€” already integrated (`be8b05c29`) |
| AdSense | `4e4320a88` (includes `94815406d`) | ACCEPT â€” already integrated; this wave fixed residual TS on readiness test |
| UX Hypatia | `e8066f1d5` | REJECT / returned for revision â€” object not present in this environment |
| Popper helper renames | luna-0908-membership | PENDING / UNAVAILABLE â€” no newer commit object recovered here |

## DID this wave

1. Recovered exact root at `6bd18509` in isolated worktree (not main).
2. Repaired catalogue injection scanner: `src/server/import-draft.ts` is covered by a real injection contract with negative control instead of a blanket exemption.
3. Fixed 4 TypeScript diagnostics in `src/test/wave1-adsense-readiness.test.ts` from integrated AdSense work.
4. Ran targeted money + catalogue gates green.

## EVIDENCE

- UNIT: 102 passed across catalogue/money/import suites; later 28/28 on scanner + adsense readiness.
- TYPECHECK: `NODE_OPTIONS=--max-old-space-size=8192 npm run typecheck` â†’ 0 errors.
- STATIC: `node scripts/verify-owner-apply-sql.mjs` â†’ PASS, 513 migrations / 0 offences.
- SQL harness: NOT RUN â€” `.qa/commerce-sql-runtime` / PGlite package absent in this environment.
- BROWSER: NOT RUN this wave after prior interrupted local server session.
- LIVE_DB / SANDBOX_PROVIDER / DEVICE / TestSprite billed run: NOT PROVEN.

## ASTRA / LUNA CONTINUATION CHECKPOINT - 2026-09-10

- DID: completed OpenCode integration checkpoint `2728d7453`, docs checkpoint `137d36bed`, and the follow-up production-build fix. Signed-action HMAC now uses Web Crypto rather than a static Node crypto import reachable from the browser graph; the `sa1.payload.signature` contract and fail-closed secret behavior are preserved.
- EVIDENCE: signed-action + guest-resume `17/17`; full focused gate `93/93`; full unit `6535 passed / 172 skipped`; webhook file standalone `22/22`; strict typecheck `0` errors; production `vite build` exit `0`.
- SEPARATION: realtime hub `9a3741e89` remains separate from canonical QA artifact deletions; no QA deletion was staged here.
- NOT DONE: no HitPay request, sandbox payment, webhook delivery, production migration, Lovable publish, TestSprite run, or deployed browser proof. The full unit run retains the known live-membership network-control failure and one webhook timeout under suite load; the webhook file passes standalone `22/22`. T007/T017/T033 remain open.
- PUSH: feature branch `codex/commerce-kernel-convergence` is verified at `9c38de462822e4f1dbbd94a680868d83515aa893`; no main merge, Lovable publish, or production migration was performed.
- NEXT: owner deploys the candidate and supplies the gated HitPay sandbox request/payment/webhook evidence; then rerun deployed browser/TestSprite proof. Keep T007/T017/T033 open until that evidence exists.

## NOT DONE

- Popper helper-rename commit still unavailable here; do not invent SHA.
- Hypatia UX probes still unavailable / previously rejected.
- Browser journeys across store/compete/clubs at 320â€“desktop.
- Full unit suite / production build / publish / production SQL apply.
- Payment release blockers named by Astra (membership callback amount/RPC, provider-reference binding, general commerce audit schema mismatch) remain open.

## NEXT EXACT ACTION

1. Root review this branch diff.
2. If accepted, push to `origin/codex/commerce-kernel-convergence` (no force).
3. Then browser-walk guest store at 375px on a local server, or recover Popper/Hypatia tips if present on another machine.

---

---


# ASTRA ROOT RELEASE CHECKPOINT - 2026-09-08 09:15 MYT

- Current owner packet: attachments/16583bec-07a8-4343-9657-7dfb66c75cd9/pasted-text.txt. Same root worktree and approved remote feature branch; no production SQL/publish performed.
- Accepted/integrated Money 48ec6725a, Clubs e11e760c5, Money test follow-up 21fc1d07e, AdSense corrected 4e4320a88 (includes 94815406d). Root read these diffs. UX e8066f1d5 was returned for revision, NOT integrated.
- Root implemented checked reconciliation writes into webhook_events; 200 only after durable record, otherwise release dedupe and 500. Payment ledger lookup/update/missing-row failures now stop order fulfillment. Admin health reads webhook_events rather than incompatible session-payment audit rows.
- LIVE_DB read-only confirmed payment_audit_logs requires actor_id and payment_id references participant_payments. The general commerce logPaymentAudit helper still uses that incompatible table: NOT FIXED globally. No migration was applied.
- ROOT verification: latest targeted 100 passed / 2 failed; both failures came from an attempted catalogue scanner exemption which root removed rather than weakening the guard. Before that attempt, 92 passed / 1 failed (catalogue guard). Payment handler 22 cases PASS; imported worker tests include checked-ledger failures and raw JSON signature/dedupe. TypeScript PASS on root runtime edits. SQL harness 35 PASS and static owner-apply scan 513 PASS.
- Full suite before latest worker test integration: 6168 passed, 6 failed, 185 pending. Four failures were stale payment mocks/source-shape checks, now fixed and targeted PASS. One live membership RPC failed due sandbox network. One catalogue scanner flags src/server/import-draft.ts lines20/34 injected admin client; actual product-import.functions.ts:904 passes supabaseAdmin. Guard still RED: improve the scanner with a real injection contract test, not a blanket exemption. Full final suite/build NOT rerun.
- TestSprite0.6.0 installed; auth verified via escalation (sandbox EPERM was not invalid credentials). No TestSprite MCP callable; CLI needs deployed candidate, current branch undeployed. No billed test executed.
- Root remote be8b05c2951ea380dd493bbfbda5d62bf9f21f7e was verified after initial integrations. This document's commit contains later reviewed integration; verify remote after push.
- Pending workers: Popper helper renames in luna-0908-membership (16 '-' files + imports), Hypatia UX probes in luna-0908-ux. Request final checkpoint, read their newest commits before merge. No replacement workers needed. AdSense worker stopped at4e4320a88, Money at21fc1d07e.
- Release remains RED: membership callback amount/RPC errors, provider-reference/mode binding, monotonic paid/fulfilled transitions, dedupe crash/release failure recovery, general commerce audit schema mismatch, full PostgreSQL concurrency/PostgREST embeds, sandbox/provider and deployed browser proof remain NOT PROVEN.
- At final usage read only4% remained. No new implementation; finish commit/push/handoff. No reset redeemed. Preserve three unrelated sport-hub reports.
- NEXT EXACT ACTION: verify this checkpoint SHA on remote; collect/review helper and UX worker commits; repair catalogue injection scanner with negative controls; run targeted then final full gates. Do NOT apply SQL or publish until payment/release blockers are closed.

SKILLS: Fable5.1 loaded (scoped verification); code-review loaded (root diff/spec review, not its two-agent workflow); codex-orchestration loaded (bounded Luna reuse); testsprite-verify loaded (deployed-target gate). No full new Spec Kit chain claimed; continuation of existing006/011 plan.

# ASTRA WAVE 1 CHECKPOINT - 2026-09-08

This supersedes earlier no-subagent and empty-live-store statements.

- Owner packet: `C:/Users/joo/.codex/attachments/178612ae-2d6a-460c-b0ac-7bc73ee6713d/pasted-text.txt`. Astra root + maximum five isolated Luna workers; no force push, no code/DB mismatch cutover.
- ROOT WORKTREE: `D:/app/ilwirsports2/_codex_work/astra-final-convergence-0907`, branch `codex/astra-final-convergence-0907`. Reconciled Opus remote `6281e232eb93734247034b8d40fa5ce752b18ace`, preserving all five Muse merges and payment fixes. Old full-suite result on 5461f04e2 was 5880 pass / 3 fail / 185 pending; two ageMinutes failures were already fixed by Opus, the other was a live RPC network failure. Do not report that old run as current.
- ROOT IMPLEMENTED: `186d8ce132c8a72d49b1bcdacfda97c283d044ac` importer stable request identity, actor/payload-bound recovery after lost response, no overwrite on retry, preserved preview/error/retry UI. Both server save entry points now require requestId UUID. Remote verified at this SHA after push. Tests: 22 normalizer/persistence; separate 8 persistence/UI retry PASS. No real admin DB write was attempted.
- REVIEWED/INTEGRATED: `9230fc540` incorporates Luna membership worker `5d87b7c66665e79eaa7439fc15a4ae2d2fb31308`: bracket helper rejects wrong-match/invalid-score results; consumer/persistence evidence. Root targeted 21 tests PASS. NOT competition persistence completion: four pure modules still have zero runtime consumers. Existing bracket writer is nontransactional; do not wire a helper cosmetically or redesign at low usage.
- ROOT GATES: 35 SQL fixture cases PASS on 6281e232e; 43 automation/provider/closed-order targeted tests PASS. Final TypeScript PASS after importer fixture type correction and competition integration. Full merged-suite/build/browser acceptance NOT DONE.
- LIVE_DB: exact runbook preflight returned claim_can_be_set=service_role through Lovable connector (query role postgres). Catalogue view and store_payment_attempts table absent; orders.quote_snapshot absent. Read-only count 12 products / 48 orders. No production migration applied. This does not prove the owner's separate SQL Editor role.
- LIVE BROWSER (Luna, not root acceptance): deployed bd2b35f2d7b7bb7f8b23057b9cbdee9055d5f76e, __orphan__; Store/PDP links and MYR79 visible. Historical zero-product claim is stale. /compete measured 381px at375px; multiple visible main landmarks on several routes. No auth, cart mutation, purchase, join or admin proof.
- PAYMENT RELEASE BLOCKER: provider-amount-check allowed absent money and webhook updated payments before verification. Astra authorized Luna1 to require exact amount plus explicit currency before financial writes, fail closed on dedupe DB failure, preserve retry on lookup failure. This worker patch MUST be read and tested before merging. Official source: https://docs.hitpayapp.com/apis/guide/online-payments . Membership branch and provider-reference linkage require separate review.
- USAGE: actual shared allowance reached11%; all workers instructed to checkpoint, no new implementation. No reset credit redeemed. Worker commits are NOT automatically accepted.

## Worker Recovery

All worktrees are under `D:/app/ilwirsports2/_codex_work/`; each branch starts `codex/`.

| Lane | Worktree / branch suffix | Agent | State |
|---|---|---|---|
| Money | luna-0908-money | 01a07e43-c3a5-7e11-887e-1186089508f3 | 48ec6725a WIP, worker reports183 tests; NOT root-reviewed/merged |
| Membership | luna-0908-membership | 01a07e43-c4ac-7fb1-9868-834332bb17e0 | 5d87b7c integrated; runtime wiring deferred explicitly |
| Clubs | luna-0908-clubs | 01a07e44-47c6-7451-b79c-28867d6ddedf | e11e760c5, worker reports65 tests; NOT root-reviewed/merged |
| AdSense | luna-0908-adsense | 01a07e44-48cd-75b2-ada5-4f79dfda404f | 94815406d WIP, worker4 tests; live audit RED, empty articles sitemap; NOT merged |
| UX | luna-0908-ux | 01a07e44-4a55-7843-95d2-714bdd4a4d3c | e8066f1d5, browser1 failed/1 not run, later run interrupted; NOT merged |

All workers completed their checkpoint. Four unreviewed commits remain local on isolated branches, deliberately excluded from runtime integration. Root reviewed the live store-375.png artifact: real product visible, crowded first screen. Root checkpoint ce3835eab93c57de3c87391951859dd22ecedeac was remote-SHA verified before this documentation update. Do not confuse the local worker commits with remote deployment.

NEXT: read worker terminal handoffs/branch tips, review one complete diff at a time, targeted gate after each accepted merge, then full gate/build/browser. Preserve 3 generated sport-hub report changes. Publish ONLY after coupled SQL/payment/provider/browser acceptance. No speculative checkbox completion for Specs001-011.

## Previous Opus Checkpoint

Everything below it is still accurate about earlier work. This block supersedes
it on SHAs, on state, and on what to do next.

| | |
|---|---|
| CURRENT SHA | this document's own commit â€” run `git rev-parse HEAD`. The work below ends at `6a7b85dd5`. |
| REMOTE SHA | pushed to `origin/codex/commerce-kernel-convergence`, verified with `git ls-remote` after every push |
| DEPLOYED SHA | `bd2b35f2d7b7bb7f8b23057b9cbdee9055d5f76e` â€” **not this branch**, `branch: "__orphan__"`. Older than everything here. |
| SESSION | 16 commits, `5461f04e2..6a7b85dd5`. All five Muse lanes merged; none are stranded any more. |
| DIRTY | 8 files from other agents (sport-hub QA reports, e2e probes, `used.tmp`, `test-results/`). Untouched, unstaged, not reverted. |

## GATES ON THIS TREE

```
tsc --noEmit                                        0 errors
vitest run --project unit          6,137 passed / 0 failed / 180 skipped (700 files)
verify-commerce-migrations --release-precheck       PASS 35 / 0 failed
verify-owner-apply-sql                              PASS, 0 offences (513 migrations)
adsense-content-audit                               ran against LIVE â€” see ADSENSE below
```

The branch tip I inherited was **red**: `automation-jobs.ts` referenced an
`ageMinutes` that was never defined, so tsc failed at HEAD, and
`user-streaks-fail-closed.test.tsx` read the real clock and broke when the date
rolled to 2026-09-08. Both fixed.

## STATUS BY DOMAIN

Evidence class in brackets. **Nothing here is DEPLOYED, LIVE DB, SANDBOX
PROVIDER or DEVICE** â€” no migration is applied, no build is published, no
payment has ever been made from this environment.

| Domain | State | Evidence |
|---|---|---|
| STORE | Code ready, **RED to ship** â€” blocked on owner apply + Publish | STATIC Â· UNIT Â· SQL FIXTURE |
| HITPAY | One provider boundary for every domain; amount and currency now verified before `paid`; late payment on a closed order recorded, not retried | STATIC Â· UNIT |
| INVENTORY | Reservation/release/sweeper unchanged; sweeper's 42501 fixed last session | SQL FIXTURE |
| MEMBER CHECKOUT | Unwalked | none |
| GUEST CHECKOUT | Unwalked | none |
| ADMIN STORE | TODAY / CATALOG / ORDERS / GROWTH / AUTOMATE / HEALTH; HEALTH gained "No payment is waiting on a human" | STATIC Â· UNIT |
| IMPORTER | URL â†’ normalize â†’ ADMIN DRAFT, never auto-publishes | UNIT |
| MEMBERSHIP | Provider calls fixed. Lifecycle module merged with **ZERO consumers** and no schema to persist into | UNIT only |
| FLEX | Entry credential fixed. `flex-journey.ts` wired only to the wizard | UNIT |
| TEAM | Wizard creates a DRAFT via existing `createLeague`. `team-league.ts` has no other consumer | UNIT |
| TOURNAMENT | Wizard confirmation-gates existing `createTournament`. `tournament-bracket.ts` has no consumer | UNIT |
| CLUBS | Announcement delete param, owner-aware posting auth, MYR plan display, owner Danger Zone | UNIT |
| SESSIONS | Host Session Signal: audience, frequency cap, last send, status | UNIT |
| FCM | Reuses the one existing stack. **No device has received anything** | none |
| EMAIL | Single-domain guard added | UNIT |
| ADSENSE | **NO.** Fabricated claims removed, canonicals fixed, trust nav on `/` | STATIC + LIVE MEASUREMENT |
| UI | Sign-in gates return you to what you were doing (10 surfaces) | UNIT |
| TESTS | 6,137 pass, 0 fail | UNIT |
| MIGRATIONS | **All six still pending.** Nothing from this release is in production | LIVE DB probe |

## WHAT THIS SESSION ACTUALLY FIXED

**One HitPay boundary.** The Store resolved its credential per mode through
`assertHitpayReady()`. Competition entry, Flex entry, all three membership
recurring-billing calls, the refund adapter and the admin replay tool read
`process.env.HITPAY_API_KEY` / `HITPAY_SALT` directly while deriving their host
from the mode. On the live flip the shop would have charged live while every one
of those posted the **sandbox** key to `api.hit-pay.com` â€” per-domain failure,
the hardest kind to see, because the store working makes the cutover look
successful.

**A signature is not an amount.** The webhook marked orders `paid` on a valid
HMAC and never compared the sum HitPay reported against `orders.total_cents`.
Mismatch now refuses and leaves the order pending; a payload that simply omits
the field still fulfils, and says so.

**A cancellation that did not cancel.** `hitpayCancelRecurring` returned `false`
when HitPay was unconfigured; all three callers discarded it and answered
`{ok:true}`. The customer was told auto-renew was off and kept being charged.

**Signing in returns you to where you were.** Ten surfaces bounced to `/login`
with no redirect, including both paid registration journeys.

## OWNER ACTIONS â€” 3, unchanged

1. `supabase/migrations/APPLY-ORDER-VERIFIED.md` â€” run Â§2 pre-flight, then the
   six files in the Â§3 order, checking each expected row.
2. **Publish**, then `curl -s https://ilwirsports.app/version.json`.
3. `/admin/store` â†’ the two health cards answer in one line whether the shop is
   visible and whether any payment is stranded.

## ASTRA â€” EXACT FIRST ACTION

Run the four gates above. They take about three minutes and they are the only
honest starting point, because the branch you are inheriting was red when I
inherited it.

Then pick ONE of these, in this order:

1. **Wire `membership-transitions.ts`.** It models the entire lifecycle â€”
   effective tier, upgrade, downgrade-at-period-end, renewal, failed renewal
   into grace, expiry, cancellation â€” with 0 consumers and no billing-history
   rows to persist into. It needs a migration, so it is the one piece here that
   is genuinely owner-gated. Design the schema first.
2. **Walk a checkout in a browser.** Everything about the store is STATIC and
   UNIT. Nobody has ever completed one.
3. **`sitemap-articles` is advertised and submits zero URLs.** Either ship real
   articles or stop advertising the section. Do not add thin pages to fix a count.

Do NOT re-audit the catalogue boundary, the 42501, the HitPay credential
boundary or the amount check. All four are implemented, gate-green and
mutation-tested.

## STILL UNMERGED â€” named, not stranded by accident

`feat/a2-r16`, `feat/a3-r16`, `feat/a4-r16` all branch from `14017de8b`, three
days and one commerce kernel ago. `hotfix/warp-vitest-bootstrap` is
`bd2b35f2d` â€” the currently DEPLOYED build. Merging any of them is a decision,
not a cleanup; I did not make it at the end of a session.

## NOT PROVEN

No checkout run. No webhook delivered. No sandbox payment â€” no HitPay
credentials exist in this environment and none were requested. No email, no
push, no device. No browser walk of anything, including the ten sign-in flows
and the competition wizard. Local SQL is a fixture. Every migration is pending,
so the live site is exactly as it was.

---

# ASTRA ROOT INTEGRATION CHECKPOINT - 2026-09-07

This block supersedes older status below. No subagents were spawned.

- WORK HERE: `D:\app\ilwirsports2\_codex_work\astra-final-convergence-0907`, branch `codex/astra-final-convergence-0907`. Base `19b01a058fa3e3809029f9f0e338ccca416adabf`; remote canonical branch verified at that base before this checkpoint.
- Lane A `90fe6007c` complete diff reviewed and merged with root corrections. This is an integration checkpoint, NOT Store/Admin completion or release approval.
- Corrections: hidden draft flags explicit; long import slugs retain random suffix; brand-only titles stay valid; mutable input cannot change import provenance; source-price label does not claim acquisition cost; uncertain save response no longer claims no write occurred.
- Health now uses the canonical commerce quote and per-variant stock invariants. Missing signature/outcome evidence stays unknown; 2xx plus recorded error fails. Webhook deliveries are not described as a durable automation ledger. Messaging configuration alone never reports verified delivery.
- Catalogue: reproduced private objects leaking through allowed metadata arrays; fixed SQL element validation and malformed top-level metadata. Original admin metadata preserved. Column-grant negative control already passed, so no speculative ACL change was made.
- VERIFIED: 35 SQL behavior cases PASS (partial fixture, apply + replay); 513-migration owner-apply static scan PASS; targeted Lane A tests 44 PASS / 6 files; TypeScript PASS after regenerating ignored repo-info with Git Bash. Full unit gate is running; final result must be recorded before checkout.
- Local dependencies reused via node_modules junction to workspace-move-recovery. `.qa/commerce-sql-runtime` junction reuses approved PGlite 0.5.8. No new dependency installed.
- NOT DONE: migration preflight / full PostgreSQL + PostgREST / browser acceptance / HitPay sandbox replay / production apply or publish. TestSprite MCP is not exposed here; deployed CLI testing would test the old build, not this branch.
- Lane A gaps: save retries need persisted request idempotency and recovery; preview is lost on save error; audit write is best-effort; automation helper is not a persisted outbox; no real admin UI or persistence acceptance. Do not mark its spec tasks complete based on helper tests.
- NEXT: finish gate, commit and push HEAD to `origin/codex/commerce-kernel-convergence` (no force), verify remote SHA. Continue this same integration worktree; preserve old shared-worktree dirt.
- NEXT LANES: B `61126d032`, C `0abbc3ae0`, D `6356f808f`, E `15441b7dd` are NOT merged/reviewed to acceptance. Review complete diffs in that order. B's pure membership/competition helpers still require persistence, money and capacity proof. Root owns consequential decisions.
- Usage read at 16% remaining: checkpoint only; no broad new lane. No usage-reset credit redeemed.

## Historical Reconciliation

- New owner instruction: single root, no subagents, review/integrate Muse lanes A-E. Source attachment: `C:\Users\joo\.codex\attachments\51a80020-4288-4a2d-8e0c-87bdd2196606\pasted-text.txt`.
- Recovered current local `66981936c`, preserving Opus SQL fix `ff70645d5`. The previous catalogue-blocker notes are historical: the current migration implements the public views. Do not reintroduce the function-level JWT SET clause.
- Freshly executed: release-precheck 33 SQL cases PASS; owner-apply static gate 513 migrations / zero offences PASS. Neither is full production/PostgREST proof.
- Strengthened the three Muse probes to assert catalogue links, prices, PDP navigation, API/runtime errors and 375px overflow. Local browser attempt on :4186 hit the 65-second global deadline (one test did not run); no new browser acceptance claim.
- Five-hour usage reset externally and was read at 93% remaining; no credit redeemed. Continue in a clean root integration worktree, preserve unrelated dirty files, and inspect complete lane diffs before merging.
- NEXT: verify remote; checkpoint these probe changes; create clean `codex/astra-final-convergence-0907` integration worktree; review A, B, C, D, then E if coherent. Follow `supabase/migrations/APPLY-ORDER-VERIFIED.md` for any later cutover; do not infer approval/readiness from fixture PASS.

# Prior Opus Checkpoint - 2026-09-07

The block underneath is still accurate about **what** was built. This one
supersedes it on **SHAs, on why the owner-apply failed, and on what is left**.

| | |
|---|---|
| WORKTREE | `D:\app\ilwirsports2\_codex_work\workspace-move-recovery` |
| BRANCH | `codex/commerce-kernel-convergence` |
| SQL FIX COMMIT | `ff70645d5` |
| CURRENT SHA | this document's own commit, one ahead of `ff70645d5` â€” run `git rev-parse HEAD` |
| REMOTE SHA | pushed to `origin/codex/commerce-kernel-convergence`, verified with `git ls-remote` |
| DEPLOYED SHA | `bd2b35f2d7b7bb7f8b23057b9cbdee9055d5f76e` â€” **not this branch, older than every fix**. `branch: "__orphan__"` in `/version.json`. |
| MIGRATIONS PENDING | **all six.** Nothing from this release is in production. |
| STORE | **RED.** Blocked on owner apply + Publish, not on engineering. |
| ADSENSE | **NOT READY.** 350 URLs submitted, ~93 thin. The fixes are written; none are deployed, so the live numbers are unchanged. |

## THE SQL-EDITOR 42501 â€” found, fixed, fenced

The owner's apply attempt in the Lovable / Supabase SQL Editor failed with:

```
42501: permission denied to set parameter "request.jwt.claim.role"
```

**One statement, one file.** `20260906112000_commerce_inventory_scope.sql`, at
`release_expired_reservations()`, carried a function-level
`SET "request.jwt.claim.role" = 'service_role'` clause. PostgreSQL evaluates that
as DDL at `CREATE FUNCTION` time; the Editor's role is refused it, and the whole
migration aborted. Because every file is wrapped in `BEGIN â€¦ COMMIT`, **nothing
was partially applied** â€” there is no wreckage to clean up.

It was **not** a stray test line. `20260821140000_stock_reservation.sql` schedules
that sweeper on `pg_cron` every five minutes; pg_cron runs it as `postgres` with no
JWT, so `auth.role()` is `NULL`, and once `20260906110000` lands
`guard_commerce_quote` rejects any sweep touching a quoted order. Without the claim
the sweeper breaks; with the DDL clause the migration cannot be applied.

**Fix:** the claim is now raised *inside* the function body with
`set_config('request.jwt.claim.role','service_role', true)` and restored on both the
success and the exception path. That is the same privilege every PostgREST request
already exercises; only the DDL form is refused. The order-quote guard is not
relaxed.

**UNVERIFIED â€”** the run-time form has not been executed against production.
`APPLY-ORDER-VERIFIED.md Â§2` is a one-statement read-only pre-flight that settles it
before anything is applied. Also unprobed: whether that `cron.job` row is actually
live (`cron.job` is not readable with the anon key).

**The line this draws, and the gate that holds it:** production owner-apply SQL now
carries migration DDL/DML/functions/grants/policies only. RLS impersonation â€”
`SET`/`set_config` of `request.jwt.*`, `SET ROLE`, `SET SESSION AUTHORIZATION` â€”
belongs to `scripts/verify-commerce-migrations.mjs`.

```bash
node scripts/verify-owner-apply-sql.mjs
```

Scans all **513** migrations for statements the Editor role would refuse, with
comments stripped, and proves itself on a known-bad and a known-good fixture before
judging a real file. **PASS, 0 offences.** Mutation-tested against the real file.

`20260907040000` also gained the VERIFY row the runbook claimed it had and it did
not â€” the doc promised the owner a result no statement produced.

## GATES ON THIS TREE

```
node scripts/verify-owner-apply-sql.mjs                        PASS, 0 offences (513 migrations)
node scripts/verify-commerce-migrations.mjs --release-precheck  PASS 33 / 0 failed
```

Cases 24 and 25 cover `release_expired_reservations()` directly â€” cron sweeping
without a JWT, and caller settings restored on failure â€” and both still pass in the
new form. Unit (5,849 passed / 0 failed) and tsc (0) were green on `dcd4db3e0` and
were not re-run for a change that touches only SQL and one new script.

## â†’ THE CANONICAL RUNBOOK

**`supabase/migrations/APPLY-ORDER-VERIFIED.md`.** It is the single source of truth:
exact order, what must not be re-run, the exact file per step, the exact expected
row per step, the read-only pre-flight, the post-apply probes, and rollback per step.
If another document disagrees with it, that document is stale.

Do not re-run `20260906060000_public_read_league_seasons.sql` â€” it is applied.
`20260906050000` is undetermined but idempotent, and it goes last.

## OWNER ACTIONS â€” 3

1. Run the Â§2 pre-flight, then apply the six files in the Â§3 order, checking each
   expected result before starting the next.
2. **Publish**, then `curl -s https://ilwirsports.app/version.json` â€” a push to the
   branch is not a deploy.
3. Open `/admin/store`: the "What a logged-out visitor sees" card answers in one
   line whether the shop is actually visible to a stranger.

## UNTOUCHED DOMAINS â€” nothing was started and abandoned

Flex League Â· Team League Â· Tournaments Â· Clubs beyond the anon read fix Â·
Membership and competition payment journeys Â· FCM Â· Email lifecycle Â·
Product importer Â· Store automation Â· App-wide UI pass Â·
Spec 001â€“011 task classification. **No half-finished work in any of them.**

## NOT PROVEN

No checkout run. No webhook delivered. No sandbox payment (no HitPay credentials
exist in this environment; none were requested). No email, no push. No browser walk
of a storefront that has no products in it. Local SQL is a fixture, not production.

## CONTINUATION BOUNDARIES

**Muse / next implementing agent â€” start here.** Everything in this checkpoint is
SQL and documentation; no application code changed. Do **not** re-audit the
catalogue boundary or the 42501 â€” both are implemented, gate-green and
mutation-tested. Pick a single untouched domain from the list above and run the full
Spec Kit chain on it. If the migrations are still unapplied when you start, take
`/admin/store` or the importer: neither needs a deploy to be worth doing.

**Astra â€” first action.** Run the two gates above (they take under a minute), then
open `APPLY-ORDER-VERIFIED.md`. If the owner has applied the migrations, run
`node scripts/adsense-content-audit.mjs` and compare against the ~93-thin baseline.
If they have not, do not apply them yourself â€” that is owner-gated â€” and do not
start a second lane on the store.

**Both:** 11 pre-existing dirty files from other agents are untouched, unstaged and
not reverted. Leave them that way. Stage explicit paths only; never `git add .` in
this worktree.

---

# CURRENT â€” Opus 5 root convergence, 2026-09-07

**This block supersedes the "MIGRATION PRECHECK: FAIL" line below.** Astra's
checkpoint under it is preserved verbatim because its architecture decision is
the one that was implemented; only its status is out of date.

| | |
|---|---|
| WORKTREE | `D:\app\ilwirsports2\_codex_work\workspace-move-recovery` |
| BRANCH | `codex/commerce-kernel-convergence` |
| HEAD | `e8eb37e0` â€” see `git log ac02125e6..HEAD`, 15 commits |
| REMOTE | same, verified with `git ls-remote` |
| DEPLOYED | `bd2b35f2d7b7bb7f8b23057b9cbdee9055d5f76e` â€” **not this branch, and older than every fix below** |
| DIRTY (not mine) | `AGENT_RESUME_GUIDE.md` (Astra's checkpoint, now committed with this one), 3 sport-hub QA reports, 3 e2e probes, `reports/2026-09-05-owner-readiness-audit.md`, `reports/commerce-kernel-unit-results.json`, `used.tmp`, `test-results/*`. Not staged, not reverted. |
| MIGRATION PRECHECK | **PASS â€” 33 cases / 0 failed** (`node scripts/verify-commerce-migrations.mjs --release-precheck`), was 28 PASS + `PUBLIC_CATALOGUE_EXPOSES_INTERNAL_METADATA` |
| UNIT | **5,849 passed / 0 failed / 180 skipped**, 670 files |
| TYPECHECK | **0 errors** |
| BUILD | not re-run this pass |
| BROWSER | live site only, at 375x812 and via curl. No local dev server: `.env` holds the publishable key only, and Nitro SSR needs service keys. |
| SANDBOX PROVIDER | **none**. No HitPay credentials exist in this environment. No charge, no live key, no key requested. |
| LIVE DB | anon publishable key, read-only probes. No write, no service key, no `psql`. |

## THE ONE THING THAT MATTERS

**The public catalogue is dark in production, and has been since migration
20260815072840.** Measured today with the anon key:

```
GET /rest/v1/products         -> 200 []      GET /rest/v1/sports   -> 200 []
GET /rest/v1/product_variants -> 200 []      GET /rest/v1/clubs    -> 200 []
GET /rest/v1/product_images   -> 200 []      GET /rest/v1/sponsors -> 200 []
https://ilwirsports.app/store -> 200, zero /product/ links, zero prices
https://ilwirsports.app/      -> 200, 397 characters of visible text
```

Controls from the same probe and key: sessions 24 rows, leagues 4, venues 81,
tournaments 1, profiles rows. So this is denial, not an empty database â€” and RLS
denies silently, which is why nothing ever alerted.

## SHIPPED THIS PASS â€” 12 commits, `ac02125e6..4dea630ac`

1. `eb612fd30` **public catalogue boundary.** Migration 4 rewritten from an
   unsafe raw-table policy into `store_public_products` / `_images` /
   `_variants` / `_packages` security-barrier views with a type-checked metadata
   ALLOWLIST, and `revoke all` on the four raw tables from anon **and**
   authenticated. Children are fetched explicitly, never embedded â€” a failed
   PostgREST embed returns a product with no price under HTTP 200.
   Mutation-tested both halves.
2. `f45d160b5` **sports / clubs / sponsors public reads.** `clubs` gets
   column-level anon SELECT that excludes `suspended_by` / `suspended_reason` /
   `suspended_at`. New harness `scripts/verify-public-read-repair.mjs`, 10 cases.
3. `e181e8e48` **one monetary authority.** Both quote entry points now resolve
   with the service client, as `createQuotedOrder` already did â€” they were
   comparing one hash across two views of the catalogue. Removed a hardcoded
   `subtotal >= 25000 ? 0 : 1000` shipping policy from `Cart.tsx`.
4. `65ee2bcbe` **venue pages + `/markets`.** Venue bodies render the factual
   summary that already existed for the meta description; sitemap and page now
   share `isSubstantialVenue`; `/markets` no longer 307s to empty query params.
   New `scripts/adsense-content-audit.mjs`.
5. `3bd8edf96` **homepage.** `HomeSkeleton` was grey rectangles, and it is what
   the server renders. `HomeIntro` gives it the copy already in its own `<head>`.
6. `6408281ba` **`/host` de-indexed** (a client-side redirect stub into a
   sign-in wall) + the probed apply order in `APPLY-ORDER-VERIFIED.md`.
7. `5501619e9` **HitPay cutover salt.** The webhook read `process.env.HITPAY_SALT`
   while checkout resolved `HITPAY_LIVE_SALT` / `HITPAY_SANDBOX_SALT`. The flip
   to live would have 401'd or 500'd **every** delivery.
8. `aceeda4e3` **the revoke's blast radius.** Cart, wishlist, reward ladder,
   bundle stock gate and a browser-side admin read all reached the catalogue
   with the caller's credential and would have 42501'd. Standing gate added.
9. `56decc54b` **offers snapshot + gate v3.** `getStoreOffersPublic` read
   `store_gwp_offers` with the publishable key, which returns `[]` in
   production. `cartSubtotalCents` returned 0 on a failed read, which rejects a
   valid reward code.
10. `fa8236cd6` **every Power-Up PDP 404'd** â€” three of the four URLs in
    sitemap-products.xml. The view, the PDP and the sitemap now share one rule.
11. `20be34485` **a11y**: the `/compete` step dots were 6x6 buttons.
12. `4dea630ac` **eight webhook side effects** were `console.warn` and nothing
    else. They stay non-fatal and now write an audit row.
13. `cc07f7b3d` **/admin/store opens on TODAY** â€” money that landed, then work
    owed, with the dispatch SLA taken from the existing helper rather than a
    second opinion. "Today" is Kuala Lumpur's.
14. `e8eb37e08` **the check nobody had written.** `/admin/store` now asks the
    database with the PUBLISHABLE key what a stranger sees, including the
    control that the private table is still denied. Run against production just
    now it correctly reports: views absent (migration unapplied), and `products`
    answering 200 with 0 rows â€” the grant still in place, only RLS hiding the
    data. This is the monitor for the exact outage that emptied the storefront.

## OWNER ACTIONS â€” 3

1. **Apply migrations, in this order.** Full detail and the per-file probe that
   determined each verdict are at the top of
   `supabase/migrations/APPLY-ORDER-VERIFIED.md`.
   `20260906110000` â†’ `20260906111000` â†’ `20260906112000` â†’ `20260907040000` â†’
   `20260907050000`, then optionally `20260906050000`.
   `20260906060000` is **already applied** â€” do not re-run it.
   *Until `20260906112000` runs, every quote fails: the live `store_volume_tiers`
   row has `product_id = NULL` and the engine rejects an unscoped campaign
   rather than discounting the whole catalogue.*
2. **Publish.** The migration and the code that reads its views are one change
   in two places. Verify with `curl -s https://ilwirsports.app/version.json`.
3. **Then one sandbox checkout**, 3 x Signal Jersey, and re-run
   `node scripts/adsense-content-audit.mjs`.

## NOT PROVEN

Everything that needs a deployed build or a payment provider. No checkout was
run, no webhook was delivered, no sandbox payment was made, no email or push was
sent, and no browser walked the storefront â€” it has no products to walk. Local
SQL is a fixture; unit tests are unit tests. **Applying these migrations makes
the store possible, not proven.**

Also untouched, in the owner's stated priority order: store admin surface and
the automation brain (priority 3), membership payment journeys, competition
payment journeys, Flex/Team/Tournament screen-by-screen UX, the club journey
beyond the read fix, FCM and the email lifecycle, and Spec 001-011 task
reconciliation.

## ADSENSE â€” NO

Integration is green and always was (`scripts/adsense-probe.mjs`: ads.txt,
loader, meta tag, real slot). That probe cannot fail for the reason the
application was rejected. `scripts/adsense-content-audit.mjs` measures what
Google actually reviews â€” visible text per URL, sampled across every sitemap
section. Today: **350 URLs submitted, ~93 of them thin.** Products 375 chars,
venues 489, homepage 397, `/host` 324, `/markets` 0 (it redirects). The fixes
above address products, venues, the homepage, `/host` and `/markets`; none of
them are deployed, so the numbers still describe the live site. Re-measure after
Publish. **Do not resubmit** â€” that is the owner's action, and only after the
numbers move.

## EXACT NEXT ACTION FOR ASTRA

Do not re-audit the catalogue boundary; it is implemented, gate-green and
mutation-tested. If the owner has applied the migrations and published, run
`node scripts/adsense-content-audit.mjs` and the anon probe first â€” they tell
you in one minute whether the store is alive â€” then walk a sandbox checkout.
If the owner has NOT applied them, take the store admin surface (priority 3),
which needs no deploy to build.

---

# ROOT FINAL CONVERGENCE CHECKPOINT - 2026-09-10

The final Astra review rejected two payment-boundary defects; root corrected both and reran the
focused gate. Membership initial activation now shares `hitpay:membership-initial:<intent.id>`
between the authenticated return path and the initial active webhook. Manual approval remains
`manual:<intent.id>`, and renewal deliveries retain provider-event identities. Payment ledger
status updates now compare-and-set against the status observed in the same read, so a late
failure/pending delivery cannot overwrite a concurrently committed success.

Evidence after those fixes: focused final review 126/126 tests across 11 files; disposable
commerce migration precheck 35/35 behavior cases with replay; TypeScript no-emit PASS; earlier
direct Vite build PASS; owner SQL static guard PASS for 516 migrations. Full unit remains 717
passed, 19 skipped, 1 live Supabase control blocked by network EACCES. PGlite is a single-session
fixture and does not prove full production schema, PostgREST roles, or multi-session races.

Remote pre-push refs were read: feature `codex/commerce-kernel-convergence` at
`ea6d75d9d2bfdbec2fdf7fc29fe1c5820606df46`, `main` at
`8bc6043f6b22ed98c66a5696a962b3d1aa5736cf`. Root may push the feature ref only. Do not merge
main, publish Lovable, apply production SQL, call HitPay, or spend TestSprite credits in this
checkpoint. After the scoped commit, verify the remote feature SHA directly.

DID: final Astra P1 defects fixed; evidence and portability docs reconciled.
EVIDENCE: focused 126/126; migration harness 35/35; tsc PASS; direct Vite build PASS; owner SQL
static PASS; remote refs read.
NOT DONE: production migration/RLS/PostgREST proof, two-session concurrency, HitPay sandbox paid
flow, receipt/deployed browser/TestSprite proof, Lovable sync/publish, remaining broad specs/lanes.
NEXT: feature ref was pushed and verified at `c090a7d081ee73b8ee677d1ddf78eabea37fbb33`.
Hand owner the four ordered commerce migrations only after staged full-schema/concurrency and
provider gates pass.

---

# Current Astra Migration Precheck - 2026-09-07

## Low-Usage Catalogue-Only Checkpoint

- Owner narrowed this continuation to catalogue security only. Entry usage check showed 9% remaining, not the prior 27%. No reset consumed; no other lane opened.
- Root architecture chosen in `specs/006-store-commerce-operations/catalogue-boundary-decision.md`: explicit security-barrier public view with SQL metadata allowlist; revoke raw anon/ordinary-authenticated table reads; preserve private model and staff-authorized server/service access. This is DECIDED, NOT IMPLEMENTED. Migration 4 remains unsafe and blocked.
- Tightened all three Muse catalogue probes: product links and MYR prices are required; PDP URL and price asserted; 375px overflow asserted; API/runtime failures asserted. Removed response-body/query-URL logging from the data probe.
- Verification: 9 targeted catalogue/projection unit tests and 28 migration-harness SQL cases pass. These do not validate the proposed view or close the failing release-precheck. Browser result is recorded in the follow-up checkpoint below.
- NOT DONE / smallest blocker: implement and execute-verify the documented database catalogue boundary. Do not report PASS or hand the owner RUN 1-4 instructions. Preserve the feature branch and do not open another lane.

This section supersedes older root/Muse checkpoints and owner-apply instructions.

- **MIGRATION PRECHECK: FAIL. Do not apply the four migrations or publish checkout.**
- Worktree: `D:\app\ilwirsports2\_codex_work\workspace-move-recovery`; branch `codex/commerce-kernel-convergence`; remote `youssefelkilany44-rgb/ilwirsports-9756ead5`.
- Complete Muse diff `b79249942..95e870e89` reviewed. Remote verified `95e870e894a299d02c7ef08225de1b489c5491aa` before this repair. Current checkpoint is the subsequent commit; verify HEAD/remote directly.
- Live version: `bd2b35f2d7b7bb7f8b23057b9cbdee9055d5f76e`, branch `__orphan__`; nonsense-path control returned 404. Not this branch.
- Fresh read-only DB evidence: 48 orders, 14 payments, newest payment Aug 27; 12 products / 4 public; zero active pending/pending-review legacy holds at observation time. Recheck at cutover.
- FULL UNIT finished: 5,738 passed / 0 failed / 180 pending, 5,918 total in `.qa/commerce-full-20260907.json`. Shared branch advanced during the run, so exact SHA attribution is not pinned. Prior 27 failures are historical. Build/typecheck completed before this SQL-only repair.
- FRESH: 70 targeted unit tests pass; 28 SQL cases plus four-migration replay and preservation of 48 synthetic orders / 14 synthetic payments pass. Synthetic rows are not production data.
- FIXED: database cron had no JWT and quote guard blocked expiry. Migration 3 now scopes the service claim to the ACL-protected sweeper function, restores caller context on normal/exception exits, rejects anon/authenticated calls and preserves paid orders. The order guard stays strict.
- Harness executes captured production pricing, Flex commission and sweeper definitions in `scripts/fixtures/commerce-production-triggers.sql`. Full schema, other side effects and separate-session concurrency remain UNVERIFIED.
- RELEASE FAILURE: `node scripts/verify-commerce-migrations.mjs --release-precheck` exits 1: `PUBLIC_CATALOGUE_EXPOSES_INTERNAL_METADATA`. Raw metadata contains importer trace/provenance; PDP uses wildcard projection. Do not remove/skip the assertion. Migration 4 is explicitly marked not approved.
- Root next contract: preserve complete admin metadata; implement an explicit public database field/metadata boundary, not JS-only redaction. Test direct anon AND ordinary authenticated access, service/admin access, list/PDP/SEO/feed consumers and PostgREST embedded relationships. No destructive metadata cleanup or browser service key. Luna inventory is evidence, not architecture approval.
- Muse browser probes are incomplete: one has no assertions; price text can substitute for real product links; overflow is logged, not asserted. Keep good changes, strengthen probes before UI acceptance. Venue context and review empty-filter behavior remain under review.
- No production SQL, main merge, Lovable publication, live keys/charges, notification blast or AdSense resubmission. No TestSprite run against this undeployed branch.
- Usage last read: 27% five-hour remaining. Finish checkpoint; do not start broad architecture. No reset credit consumed.
- NEXT: catalogue boundary, full-schema/two-session SQL proof, remaining PDP/admin/refund/recovery integration, then owner-gated sandbox deployment proof. Continue Store Admin/Importer and AdSense per latest priority, preserving the membership/league/club/FCM program. Spec 006/011 runtime tasks remain open.

## Prior Root Checkpoint (Historical)

This block supersedes the historical sections below for the current Store work.

- Objective: finish the Spec 006 commerce kernel before broadening to other domains.
- Worktree: `D:\app\ilwirsports2\_codex_work\workspace-move-recovery`.
- Branch: `codex/commerce-kernel-convergence`; baseline `a4ae43b713cea428429081c8b79eb6520800b936`.
- Code checkpoint SHA: `5742dbc5144756934f7f717893a79c5284fe48aa` (initial checkpoint `2ac49908f45ddc05b52a0849d9612b13894616b5`). A later docs-only HEAD may contain this status update.
- Latest verified remote checkpoint before this pass: `55cd004620013decc764117b43c2c59da003b699`. Owner explicitly approved pushes to `youssefelkilany44-rgb/ilwirsports-9756ead5`, feature branch only. Push succeeded and `git ls-remote` matched. No merge, publish or production migrations are authorized.
- Last observed deployed SHA: `80d8b1ee59e4958c6fef94bc7beeba3fada12a96`; recheck `/version.json` before any published test.
- Store: RED for release. Local implementation is not an applied migration or deployed journey.
- UNIT: latest four core commerce suites passed 50 tests; promo/payment contract suites passed 47. A fresh full gate, typecheck and build are running for this pass; record terminal results before checkout. Earlier 67-test gate belongs to the previous checkpoint.
- BUILD: production Vite/Nitro build at code checkpoint `5742dbc5144756934f7f717893a79c5284fe48aa` completed with exit 0. The Cloudflare Wrangler main-override warning remains; this is build evidence, not deployment evidence.
- Prior full unit run: 5698 passed, 27 failed, 185 skipped, 657 files. Luna inventoried all 27: eight environmental (seven emitter scratch-path failures, one live anonymous RPC network denial), fifteen stale/repaired source-location or DOM assertions, four requiring promo/payment SQL proof. Root reviewed retargeted guards; assertions were not skipped to obtain green.
- Subsequent focused runs repaired and passed the Cart DOM and volume parity checks; the full suite has NOT been rerun, so the earlier full-run failure count is not a current all-green result.
- LIVE DB: `payments.user_id` remains NOT NULL, incompatible with guest payment inserts. Last measured ledger: 14 rows, newest Aug 27. No fresh payment proof.
- Pending, NOT applied: `20260906110000_commerce_quote_snapshot.sql`, `20260906111000_store_payment_attempts.sql`, `20260906112000_commerce_inventory_scope.sql`.
- SQL: owner-approved isolated PGlite 0.5.8 installed under `.qa/commerce-sql-runtime`. `node scripts/verify-commerce-migrations.mjs` passes 23 cases and migration replay. It executes the real migration set against an explicitly partial schema fixture; legacy pricing/side effects are stubbed. No production connection or writes. This does NOT prove multi-session concurrency or full schema parity.
- Corrected: quote/stock/promo/welcome finalize atomically; quote-policy stock survives product flag changes; quote ownership/mode immutable; guest ledger ownership checked; ready-attempt retry needs ledger and fresh payability; standalone promo counter RPCs no longer writable by arbitrary authenticated clients.
- Read `specs/006-store-commerce-operations/commerce-migration-review.md` for ordered candidate files, rollback boundaries and remaining gates. Active legacy holds (including old digital holds) must be reconciled before cutover. No apply instruction is approved yet.
- BROWSER: local `/store` opened at `http://127.0.0.1:4186/store`, but remained in its catalogue loading state during inspection. No successful product/checkout or mobile visual claim. TestSprite CLI 0.6.0 is installed; no MCP available and no matching deployed build, so no fresh paid suite was run. HitPay CLI was not found on the current command path.
- Preserve the authoritative files: `commerce-quote.ts`, `commerce-quote.server.ts`, `commerce-order.server.ts`, `commerce-payment.server.ts`, and the three migrations above.
- Preserve integer cents, explicit PRODUCT -> ORDER -> SHIPPING, immutable quote/hash, physical-only shipping qualification, one payment attempt, and mandatory ledger persistence before exposing a provider URL.
- Unrelated pre-existing dirty files: three sport-hub QA reports, `reports/2026-09-05-owner-readiness-audit.md`, `used.tmp`. Do not stage or revert them.
- NOT PROVEN: SQL application/rollback/concurrency, fresh sandbox purchase/webhook/sweeper/refund, PDP quote parity, admin/refund/notification parity, browser/mobile/RTL behavior, full TestSprite, or Store GREEN.

## Push Protocol For All Agents

1. Work on your named branch/worktree. Run `git status --short`, `git branch --show-current`, and `git remote -v`; preserve other agents' dirty files.
2. Run the relevant tests and typecheck. Stage explicit owned paths only; never `git add .` in the shared worktree.
3. Commit a coherent checkpoint. The owner approved this feature branch and exact destination on 2026-09-07; run `git push origin HEAD:refs/heads/codex/commerce-kernel-convergence` from this branch only. Record the full SHA and verify `git ls-remote origin refs/heads/codex/commerce-kernel-convergence` matches it. Other branches need their own scope authorization. Never force-push or bypass a rejected push through another tool.
4. The connected repository is `youssefelkilany44-rgb/ilwirsports-9756ead5`. A feature-branch push is a backup/review checkpoint, NOT a claim that Lovable main or the live app changed.
5. Coordinator reviews the diff and dependency order before integrating into `main`. Do not merge migration-dependent code into the active Lovable branch before its cutover is approved and validated.
6. After integration, verify the Lovable editor revision separately. Publish is a separate owner-gated action; verify the published `/version.json`, then run sandbox journeys. Do not prompt Lovable to rewrite the patch or spend its AI credits as a substitute for Git sync.
7. Every handoff records DID / EVIDENCE / FAILED / BLOCKED / NOT DONE / NEXT plus branch, SHA, pending migrations and exact failed tests. The agent bus is file-based and asynchronous.

Lovable's official [GitHub integration documentation](https://docs.lovable.dev/integrations/github)
confirms default-branch sync and branch switching. After the approved branch push,
the owner can select this branch in Lovable for review; this is not a production
publish, and an editor branch still must not execute checkout against an
unmigrated database. Do not disconnect/reconnect or rename the linked repository.

## Skills Used In This Checkpoint

| Skill | Invoked how | What it changed |
| --- | --- | --- |
| fable-5.1-intelligence-superpowers | Read installed SKILL.md | Evidence and scoped checkpoint discipline |
| spec-specify, spec-clarify, spec-plan, spec-tasks, spec-analyze, spec-implement, spec-converge | Read each installed SKILL.md | Spec 006 amendment and Spec 011 missing plan; no claim that absent generic scripts ran |
| engineering-payments-billing-engineer | Read installed SKILL.md | Snapshot, cents, payment and ledger boundary review |
| impeccable | Read SKILL.md, craft-floor and harden references; ran context.mjs and detect.mjs | Quote summary, failure states, localized labels; detector returned no findings for selected files |
| testsprite-verify | Read installed SKILL.md; checked CLI version | Prevented a stale-deployment test being misreported as verification |

Self-score: 6/10 for this local checkpoint, not a release-readiness percentage.

## Next Three Actions

1. Preserve the verified feature-branch checkpoint. Finish any remaining full-gate failures with actual assertions and review, not skips or broad rewrites.
2. Complete full-schema/multi-session PostgreSQL review and remaining commerce integration (zero-total policy, provider recovery, PDP/admin/refund/outbox parity). The partial PGlite fixture does not close those gates.
3. Only after that review: request one ordered migration approval, integrate/deploy the reviewed code, and prove a fresh September sandbox payment row and paid-order survival after the sweeper.

---

# ðŸ§­ ILWIR â€” AGENT RESUME & HANDOFF (read this FIRST, every session)

**Owner:** Youssef. **App:** ILWIR Sports (ilwirsports.app). **Updated:** 2026-08-19.
**When Youssef says "resume":** read this file top-to-bottom, then continue from "WHAT'S LEFT".
Any agent (Claude / Codex / ChatGPT / Gemini / cloud) can drive from here. **Some agents have
no vision â€” a "How to verify without screenshots" section is below. Use it.**

---

## ðŸ¤ MULTI-AGENT PROTOCOL â€” THIS FILE IS THE SHARED LEDGER (mandatory for EVERY agent)

**If you touch anything under `D:\app\ilwirsports2\`, you MUST update THIS file so the next agent
(and Youssef) sees what changed without asking.** This is how we stay one team on one page. Youssef
should never have to re-explain a decision or re-discover what an agent did.

**On every session in this repo:**
1. **Check in** â€” read this CURRENT STATE block first (it supersedes older sections).
2. **Work** â€” follow the standing gates (Gitâ‰ Live, owner-gated actions, no blind green-ing, verify live).
3. **Check out (before you stop)** â€” update the CURRENT STATE block and the ledger line below with:
   `DID:` what shipped Â· `EVIDENCE:` proof (test counts / probe / commit sha, not "should work") Â·
   `NOT DONE:` what you deliberately left Â· `NEXT:` the next safe step Â· `STATE:` in-main vs live.
   Mark owner-gated items clearly. Keep it terse; move stale detail into the dated sections below.

**Append-only ledger (newest first â€” one line per meaningful change):**
- `2026-09-01 Codex` DID: **Compete gateway icon semantics** â€” Flex Ladder now uses `Swords`, Team League uses `Goal`, and Tournaments retains `Trophy` in `src/routes/compete.tsx`; removes the abstract lightning/shield pairing in favour of literal competition cues. EVIDENCE: `npx tsc --noEmit` completed with no diagnostics; targeted Compete unit tests **53 passed / 0 failed**. NOT DONE: no rendered browser verification, no commit, no push, no publish; file-level ESLint still reports six pre-existing `no-explicit-any` errors in Compete data-loading code. STATE: local uncommitted change in `workspace-move-recovery`.
- `2026-08-30 Claude` DID: **Session money rules** `2074b8405` â€” a paid session can no longer exist
  without a DuitNow QR (one rule in `src/lib/session-payment-rules.ts`, enforced at all THREE doors:
  `createSession`, `updateSessionPaymentQr`, `updateSessionFields`; edit doors check the patch merged
  over the stored row). "Split equally" now actually divides â€” there is no `fee_mode` column, so the
  host's total is divided by capacity AT CREATION and the per-head value is stored (no migration);
  rounds up so the host is never short. Player-side the QR moved out of the "upload receipt" branch
  and is visible from idle, with honest copy when the host never uploaded one. Live sessions already
  in the broken state get a host banner that opens the sheet focused on the QR uploader.
  Also fixed the companion: "How i book session" hit the catch-all because the router matched the
  literal "how do i" and had no booking vocabulary; rules extracted to `@/lib/ask-ilwir/intent.ts`.
  EVIDENCE: vitest **3838 passed / 0 failed** (407 files), tsc **0 errors**, build **exit 0**.
  NOT DONE: none of it is live-verified in a rendered page â€” the local dev browser is signed out and
  password entry is off-limits, so the wizard fee step, the player QR panel and the host banner are
  test- and build-verified only. Leagues/tournaments have the SAME bug class on their
  `duitnow_receipt` rail (asks for a receipt reference, shows NO payment destination at all) â€” NOT
  fixed: there is no payment-destination column on seasons/tournaments, so it needs a migration +
  organizer upload UI, which is owner-gated. STATE: in-main, NOT live until Publish.
- `2026-08-19 Claude` VERIFIED: `fcm_tokens` RLS permits the self-heal upsert â€” INSERT `WITH CHECK
  (auth.uid()=user_id)`, UPDATE `USING (auth.uid()=user_id)` (migration `20260530215354`). So the FCM fix
  (5d7a55c) is sound end-to-end: client persists â†’ RLS allows â†’ notifyUser reads it â†’ Send-test passes.
  Confirms "no device" was the cache-short-circuit, NOT RLS. RESIDUAL EDGE (rare): if the SAME device token
  row already exists under a DIFFERENT user_id, the ON CONFLICT(token) DO UPDATE is blocked by the UPDATE
  USING clause (multi-account-same-device) â†’ would need a service-role reclaim or delete-then-insert; not the
  owner's single-account flap. STATE: docs-only (verification).
- `2026-08-19 Claude` DID: **store batch (owner's store push)** â€” (a) **Founding-30 deadline REMOVED**:
  campaign now closes ONLY at 30 claimed (cap-only, honest, premium), no "31 Aug" date, 7-locale copy
  rewrite + guard test locks `is_closed: filled >= FOUNDING_LIMIT` & `not.toContain(FOUNDING_CLOSES_AT)`.
  (b) **Country-aware delivery**: new `store-shipping.ts` (`resolveShippingRegion` MY/SG/BN/TH/ID/INTL),
  cart shows "calculated at checkout" pre-address, checkout gets a country `<select>`, per-country rate
  read from `shipping_rates`, "Shipping"â†’"**Delivery**" term (EN/AR/TR), preview RM15â†’RM10. Migration
  `20260819120000_shipping_regions_my10.sql` seeds MY=RM10 (free>RM250) + SG22/BN28/TH35/ID38/INTL50
  (owner-tunable estimates). (c) `specs/one-link-product-importer/spec.md` (spec-kit specify) for the
  Shopee/AliExpress one-link importer (draft-only, needs_review, never auto-publish).
  EVIDENCE: full unit **2430 passed / 0 failed** (one earlier flaky server-fn-smoke green on rerun); tsc 0;
  commits `d3b8883`,`83bb6ab` pushed. NOT DONE (owner-gated): migration NOT applied; Publish; TestSprite
  (placeholder key â€” won't run live/create orders without owner); **admin sale EMAIL leg missing** (admins
  get in-app+push only); admin store design pass (needs vision); live checkout verify (needs publish+auth).
  NEXT: owner apply migration + Publish â†’ TestSprite guest+tier sandbox â†’ build importer per spec. STATE: in-main.
- `2026-08-19 Claude` DID: store #16 cart-surface tick â€” cart read-path projection audit COMPLETE.
  `getCart` select (cart.functions.ts:29) vs `normalizeLive` consumer (Cart.tsx): every field read is
  projected (no "OneÃ—30" under-projection). Found+fixed the one real divergence: Cart took
  `product_images[0]` RAW while feed/SEO/bundles/offers/preview-cart ALL sort by `position` first â†’
  admin image reorder made the cart row show a non-primary image. Fix in `normalizeLive` (sort by
  position, mirrors the 5 sibling consumers) + regression test (unordered images â†’ primary renders).
  EVIDENCE: cart-populated-crash-probe 2/2 (new parity case) + cart-member-savings 7/7; tsc 0 errors.
  MARKETING TICK: FCM fix + this cart fix both NO-GO for video/Canva (invisible/sub-visible backend,
  doctrine Â§2) â€” next video stays = next VISIBLE hero moment (Arena / tier unlock / prestige).
  NOT DONE: authed live-render probe of /cart (no account creation â€” hard rule); TestSprite (standing
  placeholder-key block). TOOLING NOTE: `npx tsc` is BROKEN on this box (resolves fake `tsc@2.0.4`) â€”
  use `node node_modules\typescript\lib\tsc.js --noEmit -p tsconfig.json`. NEXT: next #16 surface or
  tier-perk enforcement triage (~18 perks, enforced nowhere). STATE: in-main (live on next Publish).
- `2026-08-19 Claude` TESTSPRITE STATUS (for ALL agents â€” do NOT claim a run you didn't do): the
  **TestSprite MCP is configured with a PLACEHOLDER key** (`REPLACE_WITH_...`) â†’ `check_account_info` returns
  "Invalid API Key". Real key is in `.secrets_vault/testsprite.md` but the MCP only reads config at startup
  (needs the key set in MCP config + restart â€” interactive action), OR use the **TestSprite CLI** which can
  hit the deployed URL: `export TESTSPRITE_API_KEY=$(grep -oE 'sk-user-[A-Za-z0-9_-]+' /c/Users/joo/.secrets_vault/testsprite.md|head -1)`;
  project `889b0e3a-12c8-45c0-8df1-c92072318442`; FE tests `--target-url https://ilwirsports.app`. LIMITS: the
  MCP tunnels a LOCAL app; the paid "purchaseâ†’admin-notify" leg can't be E2E'd without HitPay live/sandbox keys
  (owner-gated) + Publish â€” that leg is covered by `notify-admins-on-sale.test.ts` (5/5) instead. Last real run
  2026-08-19: 3 pass / 3 fail (pre-publish).
- `2026-08-19 Claude` TRUTH UPDATE: kit title is **"ILWIR Obsidian Energy"** (NOT "Obsidian Black" â€” superseded;
  "Energy" = benefit/identity noun, higher-conversion than a color word). Rename "ILWIR Home Kit" in
  Adminâ†’Storeâ†’Productsâ†’Edit. Saved to brain (authority tier 3).
- `2026-08-19 Claude` DID: **FCM device-registration flap FIXED** `5d7a55c` (owner reported the live bug:
  "device registered" then "No device registered yet", looping). ROOT CAUSE: `getDeviceToken()` short-
  circuited on the cached token and NEVER re-wrote `fcm_tokens`, so a first-persist miss (auth not hydrated)
  left the device stuck registered-client/absent-server forever; Re-register just returned the stale cache.
  FIX: self-heal re-upsert on every cache hit + new `reRegisterDevice()` (clears cache â†’ fresh token+persist)
  wired to the Settings Re-register button + `persistToken` no longer silently succeeds on null uid. NOT a
  send-config issue (that returns `fcm_not_configured`, not "no device"). EVIDENCE: 32/32 fcm tests green.
  STATE: in-main â€” reaches customers on next Publish (owner). Owner should then re-test: Send test â†’ `ok:true`.
- `2026-08-19 Youssef+Claude` OWNER-DONE: promo migration `20260818160000` APPLIED (SQL "success, no rows");
  products PUBLISHED (Google feed `/api/public/store-feed/google.xml` live with XP boosts + Home Kit);
  SEO articles page live (1 draft). REMAINING SEO/CLUSTERS: see guidance note below.
- `2026-08-19 Claude` NOTE: **Article Clusters / Entity Backfill explained.** Pipeline = sportâ†’cityâ†’clubâ†’
  session graph â†’ grounded draft articles. Generator BLOCKS synthetic/empty-city by DESIGN (needs a sport+city
  pair with â‰¥1 real session AND â‰¥1 real club). It outputs 0 right now because **every session's City = "â€”"
  (unset)** in Entity Backfill. To make it output: (1) Adminâ†’Entity Backfill: SELECT sessions â†’ type city
  (e.g. Kuala Lumpur) â†’ Apply (currently "Apply to 0" = none selected); (2) seed clubs (step 2); (3) Article
  Clusters â†’ Generate (Dry run first). All owner admin ops, not a code task. Optional follow-up: add in-UI
  helptext on /admin/article-clusters. Draft Sport City Hub article has Sport/City "â€”" for the same reason.
- `2026-08-19 Claude` TRUTH: product title â€” the kit line is **"ILWIR Obsidian Black"** (Signal Jersey RM79 /
  Match Kit RM119 / Complete Player System RM149; Black/Emerald/Gold). Rename "ILWIR Home Kit" title in
  Adminâ†’Storeâ†’Productsâ†’Edit (owner-gated admin data). Saved to brain (authority tier 3). Do NOT keep calling it
  "Home Kit".
- `2026-08-19 Claude` DID: store #16 â€” CLOSED the customer-read projection audit. `store.functions.ts`
  listing query (L26) projects `product_variants(id,size,color,sku,stock,price_cents,...)` = full;
  PDP query (L64) uses `product_variants(*)` = every column. Both CLEAN â€” "OneÃ—30" fix intact, no
  under-projection possible on the storefront. Combined with getProductSeo (prior tick), all 3 customer
  read paths verified. EVIDENCE: grep+read of both selects vs consumers. NOT DONE: n/a â€” audit complete.
  NEXT: next store #16 surface (cart/checkout edge or a backlog item). STATE: docs-only.
- `2026-08-19 Claude` DID: store #16 loop tick â€” `.select()` projection audit of the customer read path.
  Verified `store-public.functions.ts::getProductSeo` (line 50) projects exactly what it consumes
  (variant price_cents/stock â†’ min/max price + totalStock for JSON-LD Offer; no id/size needed) = CLEAN,
  not the "OneÃ—30" class. Admin store queries use `select("*")`/explicit lists = safe. EVIDENCE: read fn
  body 30â€“104, consumers matched. NOT DONE: interactive variant-picker path (store.functions.ts) not
  re-audited (quick-add already fixed per memory). NEXT: spot-check store.functions PDP variant query next
  tick. STATE: docs-only (no code change).
- `2026-08-19 Claude` DID: handoff-hardening pass under limit pressure (weekly quota ~96%) â€” no new code;
  (a) refreshed the WHOLE-APP "WHAT'S LEFT" snapshot below; (b) created portable `AUTOMATION_DOCTRINE.md`
  (the 24/7 build+marketing operating model, reusable on other projects); (c) logged the prayer founder-note
  as now-valid because the **Deen tab is live to all users** (Youssef confirmed) â€” content trigger = when
  Youssef next posts, no video (scout NO-GO stands: invisible backend, performative-faith risk).
  EVIDENCE: files written on disk (this file + AUTOMATION_DOCTRINE.md + marketing brain append). NOT DONE:
  no TestSprite live run (owner/valid-key gated); no new store feature this tick. NEXT: on next wake, resume
  store #16 polish from the WHAT'S LEFT list. STATE: docs-only (nothing to Publish).
- `2026-08-19 Claude` DID: (a) admin sale-ping â€” HitPay webhook now notifies the OWNER (in-app+push,
  deduped) on every paid order via new `src/lib/notify-admins.server.ts`; (b) tierÃ—product checkout
  matrix test (5 tiers Ã— 3 real products) against the REAL `computeStoreOrderTotals`. `faecac0`.
  EVIDENCE: 55 blast-radius tests green (17 matrix + 5 notify + existing). NOT DONE: nothing red.
  NEXT: more store #16 polish + TestSprite checkout flow. STATE: in-main (webhook admin-ping reaches
  admins on next Publish).
- `2026-08-19 Claude` DID: prayer path-A (state-guarded JAKIM zone resolution) `4c97311`; #36 test-debt
  fully closed 57â†’0 (2399 pass). EVIDENCE: full `vitest --project unit` green + 32-coord geo probe.
  NOT DONE: nothing red left. NEXT: store backlog #16 + tier/checkout TestSprite. STATE: in-main (prayer
  reaches customers on next Publish).

---

## âš¡ CURRENT STATE â€” 2026-08-19 (READ THIS BLOCK FIRST, it supersedes older sections)

**Worktree:** `D:\app\ilwirsports2\_codex_work\join-hotfix` Â· branch `main` Â· push via `./team-push.sh "<msg>"`.
Tree = 0 tsc errors. **PUBLISHED to prod + live-verified 2026-08-19 (pm):** owner clicked Publish;
`GET /api/public/schema-smoke` â†’ `ok:true` (profiles "permission denied" class GONE live), promo build
live, `GET /api/public/firebase-config` â†’ 200 with all 6 keys SET. Store fixes now reach customers.
Fix commits (b00e40eâ†’685397c: checkout=cart member discount + server-exact rounding, PRICING_CONSTITUTION,
constitution v1.0.0, profiles `country` drop `643cb6e`, promo `supabaseAdmin` `685397c`) â€” all LIVE now.

**#36 TEST-DEBT â€” FULLY CLOSED 2026-08-19 (57 failing â†’ 0).** Full unit suite now **2399 passed / 0
failed** (180 skipped = DB-gated + by-design). 9 commits (`79281af` â†’ `4c97311`),
each a REAL fix or a verified-intentional update (never blind green-ing):
- stale guards: promo signature, PermissionDeniedView `useNavigate` mock, staff-lens `useAuth` gate,
  play-page adsterra defaults, clubs `FeatureUnavailableExperience` rename, capacity `.eq().in()` chain.
- source-guards â†’ current source: i18n retry label, SWR skeleton cond, StickyActionBar (DRY extract),
  `.leaflet-active` opt-out, debounce key, static-sheen motion policy, milestone toast anchored on invariant.
- 28 snapshots regenerated (AvatarTier `ring-0` base + Arabic walkthrough i18n) â€” diff verified as
  styling/translation ONLY, no structural regression.
- **portability:** `scripts/validate-snapshot-names.mjs` â†’ Node walk (was bash/find, Windows-broken); 3
  DB-backed suites (qr-waitlist / session-unlock-matrix / unlock-predicate-e2e) now SKIP cleanly without
  local Postgres (guarded the `describe.skip` collection-time `psql` calls).
- âœ… **Pushed** `685397c..4c97311` (Claude, networked). Test/script-only + prayer-lib â†’ safe, no Publish
  needed for tests; the prayer-lib change reaches customers only on next Publish (owner gate).
- **Prayer red tests â€” RESOLVED (see below). Zero red remain.**

**ðŸ”´ #1 RULE FOR EVERY AGENT â€” GIT â‰  LIVE.** Pushing main does NOT reach customers. `ilwirsports.app`
runs the last **Publish**ed Lovable build. Migrations are applied by hand by the owner. Every status MUST
say "in main" vs "live for customers". If Lovable shows **"Try to fix" on profiles â€” DO NOT click it**.

**STORE STATUS = ~90% built, LIVE.** Remaining 10% is OPERATIONAL, not build:
1. **HitPay live keys** (#29, owner) â€” admin Payments HitPay control absent until keys set.
2. **Publish 4-6 products + submit feeds + GSC/SEO run** (#13/#14/#15, owner ops).
3. **#4 digital checkout**: correct + live; if XP Boost still asks shipping, set `product_kind='power_up'`
   (admin data, not code).
4. **amount/free-ship promo migration `20260818160000`** â€” owner applies in Lovable Cloudâ†’SQL.

**OPEN TASKS (tracked, cross-agent):**
- **prayer JAKIM zone precision â€” âœ… DONE 2026-08-19 (path A: district/state-guard), commit `4c97311`.**
  Root cause was naive nearest-centroid leaking across state borders (an inland Pahang point â†’ Terengganu's
  TRG03 at ~70km). Fixed exactly how the mainstream MY apps (waktusolat.my / official e-Solat) do it:
  **detect the STATE by point-in-polygon over gazetted state boundaries, then take the nearest gazetted-zone
  centroid WITHIN that state**, with a global-nearest fallback when the state can't be resolved (offshore /
  simplified islands) so a MY venue never loses its zone. New data `src/lib/prayer-jakim-states.data.ts` = 16
  state polygons simplified (~500m, ~22KB gz, holes preserved so KL/Putrajaya resolve over Selangor) from the
  authoritative `mptwaktusolat/jakim.geojson`. âš  We deliberately do NOT reuse that source's per-district
  `jakim_code` â€” it mis-maps Ipoh's Kinta district to PRK01 vs official e-Solat PRK02; we trust only its state
  geometry and keep zone codes from the app's official-verified centroid list. **Verified against 32 coords**
  (every state + FT split + contested inland point): Ipohâ†’PRK02, Bentongâ†’PHG04, 4.5,102.5â†’PHG03,
  Labuanâ†’WLY02, Bangkok/Singaporeâ†’null â€” all correct. Global (non-MY) accuracy already handled by the
  existing authority-plan (MUIS/Diyanet) + MWL/ISNA calc fallbacks. **Reaches live prayer times only on next
  Publish (owner gate).** Tests: `prayer-reference` + `prayer-canonical` GREEN.

**TestSprite (last live run 2026-08-19): 3 pass / 3 fail** (pre-publish). Re-run post-publish to confirm
promo/digital now green. CLI: `export TESTSPRITE_API_KEY=$(grep -oE 'sk-user-[A-Za-z0-9_-]+' /c/Users/joo/.secrets_vault/testsprite.md|head -1)`;
project `889b0e3a-12c8-45c0-8df1-c92072318442`; FE tests individually with `--target-url https://ilwirsports.app`.

**GUARD TESTS (keep green):** `store-order-totals`, `profiles-column-grants`, `promo-code-service-role`.
**Full suite:** `npx vitest run --project unit` â€” the plain `vitest run` is hijacked by the storybook
browser workspace, ALWAYS pass `--project unit`.

**DEPLOY-SCRIPT DECISION (Youssef asked):** an auto-publish-on-push headless bot is NOT recommended â€”
it removes the safety gate (bad commit â†’ instant to customers), needs stored creds + a fragile 24/7
browser, and violates Gitâ‰ Live. KEEP publish as a deliberate owner gate; agents batch + verify, then
flag "PUBLISH NOW". A publish-on-demand script the owner triggers is the only safe automation, worth it
only later. Do not build the auto-on-push bot.

**FCM:** path fully wired + fail-closed (`/api/public/firebase-config` â†’ SW â†’ `sendTestPushToSelf`).
Green-light needs owner: prod FIREBASE_* env + service account, Publish, then Settingsâ†’Notifications
enable + "Send test push to self" â†’ `{ok:true,pushed>=1}`.

---

## ðŸ—ºï¸ WHOLE-APP â€” WHAT'S LEFT (consolidated snapshot, 2026-08-19) â€” the one list to resume from

Compressed from the master ledger (`D:\yusuf\mh islam\ilwir\progress.txt`) + the last ~2 months of sessions.
**Code is ~90% done across the app; the true remaining work is OPERATIONAL (owner-gated) + a short polish tail.**

**A. OWNER-GATED (only Youssef can do â€” agents cannot; flag "DO NOW" when ready):**
1. **Publish the app** â€” makes prayer path-A + admin sale-ping + any batched fix LIVE. (Everything in `main` waits on this.)
2. **HitPay LIVE keys** (#29) â€” swap testâ†’live in admin Payments; until then no real money moves.
3. **Apply promo migration `20260818160000`** (amount/free-ship codes) in Lovable Cloudâ†’SQL.
4. **Publish 4â€“6 store products + submit catalog feeds + run GSC/SEO** (#13/#14/#15) â€” ops, not build.
5. **FCM green-light** â€” set prod FIREBASE_* env + service account, Publish, then Send-test-push (`ok:true`).
6. **Mass-email real users / cart-recovery send** â€” HARD GATE, explicit per-send approval only.

**B. POLISH TAIL (agent-safe, verify-live, batch then flag Publish):**
- Store #16 finish: sweep remaining PDP/cart edge cases; confirm every Supabase `.select()` projects the
  fields the component reads (the "OneÃ—30" class of bug â€” mocked tests miss it, check live render).
- TestSprite re-run of checkoutâ†’paidâ†’admin-notify **after** next Publish (needs valid key from vault; owner-gated).
- Tier-perk enforcement gap: ~18 perks advertised, enforced nowhere (3 fixed). Triage build-vs-delist per perk.
- Deen tab: **LIVE to all users** â€” prayer times now e-Solat-exact. Marketing trigger only (no code left here).

**C. MARKETING (always-on, runs while coding â€” see `AUTOMATION_DOCTRINE.md`):**
- Scout every shipped feature (`ilwir-marketing-scout`) â†’ go/no-go vs `memeory/memory/ILWIR_MARKETING_BRAIN.md`.
- Prayer feature = NO-GO for video/Canva (backend, performative-faith risk); founder text post only, when posted.
- Next video effort â†’ next VISIBLE hero moment (Arena, tier unlock, prestige), not backend fixes.

**D. KNOWN NON-TASKS (do NOT "fix" â€” already correct by design):**
- RBAC fully built (6-role enum); `admin.security-findings.tsx` is intentionally localStorage/demo.
- Standalone apparel intentionally archived (un-archiving = dupes). Auto-publish-on-push bot = rejected (Gitâ‰ Live).

---

## â­ NEXT SAFE SEQUENCE (any agent â€” incl. Codex/weaker models â€” start HERE)
Do these in order. Each is self-contained; verify + commit + push after each.
1. **Confirm sync:** `git -C D:\app\ilwirsports2\_codex_work\join-hotfix fetch origin && git log origin/main --oneline -5`.
   The newest commit is the truth. `origin/main` HEAD as of 2026-08-14 pm â‰ˆ `8ed41da`
   (tree = **0 tsc errors**, verified). Recent: **full app-wide Sparklesâ†’DiamondIcon purge DONE**
   (126 files, `8ed41da`), team-push helper (`35898a5`), admin-store TABS crash fix, referral
   pending-schema type shim. Human-only blocker: run the **3-criticals SQL**
   (profiles PII revoke + chat-media policy drop + realtime_topic_authorized) from migration
   `20260628035557` + the `20260814020000_referral_growth_loop` migration in Supabase SQL editor.
2. **PENDING SQL â€” hand Youssef these to run in Lovable Cloudâ†’SQL editor (he runs them, not you):**
   - âœ… done: referral_events + grant_membership_days; video primary; celebration grant; jersey category.
   - â³ **league_teams payment leak** (from migration 20260720170000 lines 194-287) â€” CRITICAL.
   - â³ **profiles payout+phone REVOKE** (see Â§SECURITY) â€” CRITICAL PII.
   - â³ **realtime_topic_authorized** + chat-media (rest of migration 20260628035557) â€” CRITICAL.
3. **Push CONFIG** (Youssef): the 7 FIREBASE_* secrets incl. FIREBASE_SERVICE_ACCOUNT_JSON â€” unblocks ALL push + the referral notify.
4. **Referral UI polish** (optional): a Profile "Invite & earn" card showing `ilwirsports.app/join?ref=<user_id>` + WhatsApp share whose message states the reward. Backend already built (redeemReferral/startTrial live).
5. âœ… **DONE â€” sparkleâ†’DiamondIcon purge** (126 files, `8ed41da`). DiamondIcon is now a `forwardRef`
   lucide drop-in (accepts LucideProps, matches `LucideIcon` type in `icon={}` positions). Only leftover:
   a `DiamondIcon as SparklesIcon` alias in `sessions.$sessionId.tsx` + `_tabs.sessions.tsx` (renders a
   diamond correctly; rename the alias if you want zero "Sparkles" strings â€” cosmetic).
6. **DESIGN pass** (needs the Browser pane displayed for screenshots) â€” VoiceOS-grade dark+light.
7. **Per-event push audit** (only AFTER push config is live): host/session/player notifications actually fire.
Full backlog + priorities: `D:\yusuf\mh islam\ilwir\progress.txt`.

## ðŸ¤ TEAM OF ONE â€” roster, capabilities, and the PUSH-RELAY PROTOCOL
There is NO live model-to-model handoff. The team acts as one through **files**: git `origin/main`
(code) + THIS guide (plan/method/ledger) + Claude memory + `00_Brain/AGENT_BUS.md` (async check-in/out).
Open any agent pointed at `D:\app\ilwirsports2`, say "read AGENT_RESUME_GUIDE.md and continue" â†’ it
resumes from Â§NEXT SAFE SEQUENCE. No prior chat memory needed â€” everything durable is here + in git.

### Roster (who's who + what each CAN do)
| Agent | Seat / model | Edits files | Commits (local git) | **Pushes to GitHub** | Notes |
|---|---|---|---|---|---|
| **Claude Code** | Opus 4.8 / Sonnet 5 | âœ… | âœ… | âœ… **has network** | judgment-heavy: security, design, SQL. The default **pusher**. |
| **Codex (root)** | GPT-5.6 Luna xhigh | âœ… | âœ… | âŒ **sandbox blocks :443** | fast mechanical work (purges, wiring). Commits locally, canNOT push. |
| Codex Planner | Claude Fable-5 (was 4.8) | plan only | â€” | â€” | needs Claude CLI `/login` (Pro/Max) or it errors "not authenticated". |
| Codex Advisor | GPT-5.6 Sol high | review only | â€” | â€” | approves/revises the plan. |
| Youssef (human) | â€” | âœ… | âœ… | âœ… | runs SQL/secrets (agents can't), final call. |

### âš¡ PUSH-RELAY PROTOCOL â€” how Codex's work reaches prod (PROVEN, use every time)
Codex's sandbox blocks outbound `:443` (config `[windows] sandbox="elevated"`, no `network_access`),
so `git push`/`git fetch` **fail inside Codex**. Do NOT wait on Codex to push. Instead:
1. **Codex** (or any network-blocked agent): edit + `git commit` locally in `_codex_work/join-hotfix`
   (commit works offline). If it can't even commit, just leave the working-tree edits â€” that's fine.
2. **A networked agent** (Claude, or Youssef in a real terminal): `cd _codex_work/join-hotfix`,
   `git fetch origin main`, verify the diff (typecheck + read-back), `git add`+`commit` any loose edits,
   `git push origin main`. Lovable auto-deploys from `main`.
3. Stamp the new HEAD in Â§NEXT SAFE SEQUENCE line + append a CHECK-OUT to `AGENT_BUS.md`.
Evidence this works: 2026-08-14 Claude relayed Codex's commits `7375ca5`,`58c9906` and its uncommitted
7-file gallery/sessions sparkle purge â†’ pushed as `6db160f`. Codex never touched the network.

**One-command push (any networked agent OR Youssef):** from `_codex_work/join-hotfix` run
`./team-push.sh "msg"` (bash) or `.\team-push.ps1 "msg"` (PowerShell) â€” fetches, commits loose edits,
pushes, never force-pushes. This is the easy button for the relay.

**To let CODEX push DIRECTLY (Youssef applies â€” the harness blocks agents from editing ~/.codex):**
add to `C:\Users\joo\.codex\config.toml`:
```toml
[sandbox_workspace_write]
network_access = true
```
Verified against OpenAI docs. TWO caveats: (1) the Codex **App** sometimes ignores this (works in CLI) â€”
GitHub issue #13373; (2) with network on, `git push` updates the remote then may error on the local
tracking-ref â€” issue #21869 (push still reaches GitHub). Because of (1)+(2) and that it grants the sandbox
outbound network, **the relay stays the guaranteed path**; direct-push is a convenience, not a dependency.

**Collision rules:** one writer per file at a time; `git fetch` before starting; commit small + push
often; never force-push; later agent rebases/merges, never clobbers. Weaker models: follow Â§0 (SQL rule),
Â§2 (method), verify-live, no fake done. Youssef catches skipped work.

### ðŸ“’ LIVE LEDGER â€” what each agent did / what's left / what's next (keep current)
- **2026-08-14 (Claude, this session):** pushed `875eab2`(home-rail purge), `6db160f`(gallery/sessions
  purge relay), fixed admin-store `TABS` crash (`09a1057`), cleared all 14 tsc errorsâ†’0 (`2ebbd3c`),
  relayed Codex `7375ca5`+`58c9906`, wrote the 3-criticals SQL + referral migration for Youssef,
  diagnosed + confirmed Claude-CLI auth (subscriptionType emptyâ†’`pro` after `/login`).
- **2026-08-14 (Codex):** built Profile invite card + session-share privacy fix + gallery/sessions
  sparkle purge (all relayed to prod by Claude). Planner seat was auth-blocked until `/login`.
- **2026-08-14 (Claude, later):** built one-command push helper `team-push.sh/.ps1` (`35898a5`);
  completed full app-wide Sparklesâ†’DiamondIcon purge (126 files, `8ed41da`) via codemod + made
  DiamondIcon a forwardRef lucide drop-in; 0 tsc errors throughout.
- **LEFT:** VoiceOS design pass (dark+light, needs Browser pane); per-event push audit (after
  FIREBASE_* secrets); the 3 human-only SQLs + secrets; optional `SparklesIcon` alias rename.
- **NEXT:** Â§NEXT SAFE SEQUENCE step 6 (VoiceOS design pass).

## 0) THE ONE RULE YOU MUST NOT FORGET â€” SQL / migrations

**Lovable does NOT reliably apply repo migrations to the production database.** This single fact
has caused ~90% of "built but dead in prod" bugs this whole project (store, notifications, venue
badges, celebrations, grants). So for ANY DB change:

1. **Commit the migration** to the repo (so it's codified) **AND**
2. **Hand Youssef the exact SQL** to paste into **Lovable â†’ Cloud â†’ SQL editor** (he runs it; it
   takes effect instantly on prod). He is fast at this â€” just give him a clean ```sql block.
3. **Never assume a migration applied.** Verify: anon/authed probe, or ask him to run a `select`.
4. After grants/policies: end with `NOTIFY pgrst, 'reload schema';`.

**Symptom decoder:** `permission denied for table X` (42501) = missing GRANT (migration didn't
reach prod â†’ give the grant SQL). Empty rows but no error = missing/!wrong RLS policy.
`service_role has BYPASSRLS but STILL needs a table GRANT` â€” dashboard-created tables often lack it.

---

## 1) WHERE THE CODE IS + HOW TO SHIP

- **Git worktree (where commits happen):** `D:\app\ilwirsports2\_codex_work\join-hotfix`
- **Branch:** `main`. **Remote:** GitHub `youssefelkilany44-rgb/ilwirsports-d9235bc6`.
- **Workflow:** edit â†’ `npx tsc --noEmit -p tsconfig.json` (typecheck, grep your files) â†’
  `git add -A && git commit` â†’ `git push origin main`. **Lovable auto-deploys `main`.**
- **push â‰  deploy.** There's a rebuild lag (minutes). The live site serves the OLD bundle until
  it rebuilds. **To beat the edge cache when verifying:** open a FRESH tab / add a `?fresh=<rand>`
  query. The in-app preview pane caches hard â€” a brand-new preview_start tab gets the newest build.
- Stack: TanStack Start + React 19 + Supabase (Lovable Cloud) + Cloudflare + Capacitor. Server
  fns via `createServerFn({method}).middleware([requireSupabaseAuth]).handler(...)`; react-query.
- Tailwind v4 oklch tokens in `src/styles.css` (dark default + `.light` day mode).

---

## 2) HOW I WORK (copy this method â€” it's why it's been reliable)

**The loop, every task:**
1. **Pick + REPORT skills** from BrainOS (Youssef wants skills named each turn). Coding=`ponytail`;
   UI=`no-ai-slop`,`design-ui-designer`,`high-end-visual-design`,`taste`,`impeccable`; testing=
   `webapp-testing`,`testing-reality-checker`; research=`study-first`; marketing=`marketing-conversion-ops`.
2. **Study-first: measure/read before changing.** Trace the symptom to the failing STAGE, don't
   patch blind. (`study-first` skill is deployed to all agent dirs â€” its "BUILDING USER-FACING
   WORK" section has the role/membership test matrix + "study the winners" rule.)
3. **Honest batches.** Big asks = multi-session programs; SAY so. No fake "done", no silent scope cut.
4. **Verify LIVE with evidence** (fresh tab). Prove it. Then commit SMALL, push, report.
5. **Save to memory** (see Â§6) so the next agent resumes cold.
6. **Standing rules:** obsidian/gold/emerald premium (Nike/Apple), reduced-motion safe, no clutter,
   **awrah rule** (full compression tights covering knees in every generative sports visual),
   HitPay stays SANDBOX until Youssef says, never message the Lovable agent without per-turn auth,
   never enter passwords / create accounts (hard limit â€” so authed-role live testing needs Youssef).

**How to verify WITHOUT screenshots (no-vision agents):**
- `get_page_text` / `read_page` (DOM) â†’ check text/structure rendered.
- `javascript_tool`: `document.body.innerText` regex; `performance.getEntriesByType('navigation'/'resource')`
  for speed; `fetch(url,{method:'HEAD'})` for asset 200/404; `read_console_messages onlyErrors`
  + `read_network_requests` for 401/500. This is how I found the shadow bug + the 9.5MB images +
  the guest 401s â€” all without a single screenshot.

---

## 3) STATE â€” SHIPPED THIS PROGRAM (do NOT rebuild; all on `main`, typecheck-clean)

Guest checkout un-shadowed (checkout.tsx needed `<Outlet/>`) Â· welcoming checkout copy ("joining
ILWIR", not "guest/no account") Â· membership guestâ†’login guard (was raw 401 dump) Â· back-arrow
dead-end fix (`src/lib/safe-back.ts` `goBackOr`) Â· guest-401 gating (getProductExtras is auth-only)
Â· compete empty states guide Â· **leagues animated explainer** (`components/compete/LeagueSeasonExplainer.tsx`)
Â· **verified-buyer reviews** (`lib/store-reviews.functions.ts` + PDP composer; gated on fulfilled
order, NO fake reviews) Â· **WebP images on PDP** (`<picture>` webp+png fallback; 9.5MBâ†’~1.2MB) Â·
sticky buy bar visible on desktop (IntersectionObserver) Â· trust-row de-slop (Sparkleâ†’meaningful
icons) Â· **1.37MB looping home-kit film** (ffmpeg 21.7MBâ†’1.37MB) Â· celebration poller backoff Â·
store video cover falls back to product image (no black). **Verified LIVE:** guest checkout renders
form+HitPay; leagues explainer; store recovered.

**DONE via SQL (Youssef ran):** video wired (`primary_media='video'`); celebration grant+policy.

---

## 4) WHAT'S LEFT â€” priority order (pick up here)

1. **ðŸŽ¨ DESIGN PASS (Youssef's #1)** â€” VoiceOS-grade (voiceos.com: near-black minimalist, huge type,
   whitespace, depth used ONCE tastefully, high-contrast pill CTAs). Apply to DARK **and** LIGHT.
   Kill remaining slop. **BLOCKED for no-vision agents / when the preview pane isn't displayed** â€”
   needs screenshots to iterate safely. If you can't see, DON'T blind-edit design (that makes slop).
   Skills: `no-ai-slop`,`design-ui-designer`,`high-end-visual-design`,`impeccable`,`taste`.
2. **App-wide Sparkle purge** â€” decorative `Sparkle`/`Sparkles` in **139 .tsx files** = AI-slop.
   Replace with MEANINGFUL icons (not a new decorative icon everywhere). Did PDP trust row. Top
   offenders: sessions_.$sessionId.payments, sessions.new, VenuePickerSheet, onboarding, gallery.
3. **âš¡ "a" TTFB** â€” live PDP TTFB ~2.6s (warm) + cold-start; images WERE 9.5MB (fixed on PDP, NOT
   on store cards â€” `SmartImage` still serves PNG; wrapping it in `<picture>` is risky, it's app-wide
   + ref-forwarding + gallery signed-URLs â†’ measure first). Profile `getProduct`'s heavy embeds.
4. **ðŸ”´ SECURITY criticals (from Lovable scan 2026-08-13) â€” fix CAREFULLY (don't break standings):**
   - **CRITICAL: `league_teams` payment leak â€” FIX READY, awaiting Youssef to run the SQL (2026-08-13).**
     The correct fix already exists in committed migration `20260720170000_flex_matches_and_league_team_privacy.sql`
     (drops `USING(true)`, adds `captain reads own` SELECT, `list_public_league_teams()` SECURITY-DEFINER
     RPC returning ONLY safe cols, guard-update trigger) â€” it just never reached prod. VERIFIED by code
     trace it won't break standings: public reads already use the RPC (`lib/public-league-teams.ts`),
     organizer/admin management uses the surviving `organizer manages` FOR-ALL policy, captains read own.
     The exact SQL block to run is in the chat / re-extract from that migration (lines 194-287) + `NOTIFY
     pgrst,'reload schema';`. After running: open a standings page, confirm teams still list. Spot-check
     `staff-surfaces.functions.ts:122` league_teams read (staff-not-admin) â€” route via RPC if it goes empty.
   - **WARNING: session share-card endpoints** (`/api/public/og/session/$id`, `/join/$slug`) return
     title/venue/time/headcount for private/unlisted/club-only sessions to anyone with the ID/slug â€”
     add a visibility check.
   - Ignored-but-real (Youssef ignored, revisit): payment receipt files accessible by user-ID;
     any authed user can subscribe to any Realtime topic; private gallery files downloadable by URL.
5. **Guest checkout full chain** â€” form renders live; a real sandbox submit (createGuestOrderâ†’HitPay)
   not yet exercised (creates a real order row; do only with Youssef's OK).
6. **Admin "Shopify/Shopee" pass + one-link importer** (Kopy/PagePilot-style) â€” NOT built. Admin store
   11-tab maze already grouped (`admin.store.tsx` Catalog/Storefront/Publish/Insights/Config). Deeper
   admin needs Youssef's login (I can't auth) â†’ code-audit only from me.
7. **Membership growth (ledger I2) â€” RECHECKED 2026-08-13:** âœ… ALREADY BUILT: 3D tilt tier cards
   (`<TiltCard>` in membership.tsx), Barakah Fund block, price-reframe, inheritance lines, perk deltas,
   guestâ†’login guard. âŒ NOT built (all need DB migration + HitPay + auth to verify â€” do as a focused
   build, give Youssef the migration SQL): **7-day ILWIR+ trial** (no trial columns on membership
   table â€” only unrelated arena_pro_trial), **founding-100 locked price** (needs a real member count â€”
   no fake scarcity), **gift memberships**, usage-driven upgrade nudges. `get_active_membership_tier`
   RPC is the membership seam â€” do NOT casually change it; trial must slot in via that seam.
8. **Flying-cart 3D animation** â€” Youssef calls current one "rubbish thrown anywhere". Fires only on
   authed add-to-cart (guest Buy-now navigates to checkout). Needs a logged-in session + visual
   iteration to refine (tie to cart open/close, tone down). Don't blind-tweak.
9. **Reviews UGC** â€” submission built; fills as real buyers purchase. Product copy rewrite (Youssef
   sent rich "Muhammad FC 2026 Home Kit â€” Obsidian Elite Edition" copy) â†’ structure into PDP sections
   + short display title; apply via admin/SQL.
10. **Marketing + Canva (STANDING, run alongside coding):** canonical Marketing Brain at
    `D:\app\ilwirsports2\memeory\memory\ILWIR_MARKETING_BRAIN.md`. Expand video packs V09â€“V17 to full
    template, produce Canva assets (connector LIVE), build-in-public devlogs. Awrah rule on ALL visuals.
11. **AdSense:** approved, Auto ads ON (Youssef toggled) â†’ ads warming up. ads.txt correct. No code
    blocker. TTFB/page-speed helps AdSense + SEO (#1 in Malaysia goal).

### ðŸ”” PUSH NOTIFICATIONS â€” SCAN VERDICT (2026-08-14): code complete, likely CONFIG
notifyUsers (`lib/notify.server.ts`) â†’ sendFcmMessage (`fcm.server.ts`) â†’ reads `fcm_tokens` â†’ FCM.
Client `fcm.ts` has full SW(`/firebase-messaging-sw.js`, exists)+getToken+VAPID. Dispatch route
`api.public.push-dispatch.ts` old 401 ALREADY FIXED (cron-secret Bearer). So "push broken" â‰ˆ prod
CONFIG, not code. CHECK (founder): Lovable Cloudâ†’Secrets has all 7 â€” FIREBASE_API_KEY, _AUTH_DOMAIN,
_PROJECT_ID, _MESSAGING_SENDER_ID, _APP_ID, _VAPID_PUBLIC_KEY, and **FIREBASE_SERVICE_ACCOUNT_JSON**
(the server sender â€” missing = nothing delivers). Then /admin/push diagnostics (token counts+config),
pg_cron dispatch job + CRON_SECRET, and on-device permissionâ†’fcm_tokens rowâ†’push-test. Fix config FIRST
(unblocks ALL push incl. referral notify), THEN audit per-event wiring (host/session/player) with push live.

### ðŸš€ GROWTH REFERRAL LOOP â€” BACKEND BUILT 2026-08-14 (commit 0aa5583); UI wiring left
BUILT: migration `20260814020000_referral_growth_loop.sql` (referral_events UNIQUE(referee_id) â†’ never
double-counts; grant_membership_days RPC atomic extend) + `lib/referral.functions.ts` (startTrial one-
time 7d guarded; redeemReferral idempotent â€” grants referee 7d trial + referrer milestone ladder 1â†’+7d,
3â†’+30d, 5â†’+14d, 10â†’+30d pro â€” then notifyUsers 'referrals'=push+email+in-app, wrapped so notify failure
can't undo the referral). Trial = a memberships row (tier=plus,+7d); seam unchanged. **Founder must run
the migration SQL (in chat).** LEFT (UI, needs auth-flow verify): capture `?ref=<referrer_uuid>` on
`/join` â†’ localStorage â†’ call `redeemReferral` after signup; "Start free trial" button â†’ `startTrial`;
onboarding invite step (WhatsApp share, reward stated in message). Link = `?ref=<user_id>` (ILW-XXXXX is
one-way display-only, not reversible â†’ use uuid in link).

### ðŸš€ GROWTH REFERRAL LOOP â€” SPEC (2026-08-14, research-backed)
Goal: first 1,000 users fast via a double-sided trial referral. Ties into the (unbuilt) 7-day trial.
- **Reuse the ILW-XXXXX branded ID as the referral code** (already unique per user; see [[ilwir-branded-ids]]).
  The EXISTING invite system (`invite-tokens.*`) is SESSION-scoped â€” do NOT overload it; this is a
  separate signup loop.
- **Double-sided:** friend signs up via `?ref=ILW-XXXXX` â†’ friend gets 7-day ILWIR+ trial. Referrer
  earns via a **milestone ladder** (goal-gradient beats flat): 1 joinâ†’+7d, 3â†’+1mo, 5â†’Founding badge/
  locked price, 10â†’Pro month. Cap the LADDER, never the link (unlimited share = viral).
- **Placement:** one new onboarding step ("Invite 3, unlock a free month") + WhatsApp share (MY is
  WhatsApp-first) whose message STATES THE REWARD (AMA research: disclosing referrer reward lifts
  referring+acceptance+conversion). Plus a permanent Profile "Invite & earn" card.
- **Psychology:** community-framed ("bring your brothers, grow the game" â€” identity/self-signaling for
  a no-ego Muslim movement), reciprocity, social proof (SmartSessionCard already shows friends playing),
  founding-100 scarcity as urgency. NOT transactional/cash.
- **Build = DB (referral_events + trial columns) + signup capture + reward grant via get_active_membership_tier
  seam + onboarding UI.** Give Youssef the migration SQL; test trial+grant in sandbox. Sources:
  viralwait, viral-loops, ama.org (disclose reward), applaunchpartners (onboarding), growsurf (psychology).
- **Canva carousel:** add a referral slide ("Invite 3, get a free month") with reward stated on-slide +
  milestone visual + "bring your squad" line; keep awrah + brand locks.

**Full master ledger (Aâ€“N, owner-level):** `D:\yusuf\mh islam\ilwir\progress.txt` (==`plan progress
claudes.txt`). Priority order + locked decisions (do-not-rebuild) are in there. Read it, don't re-derive.

---

## 5) NEW PRODUCTS (Youssef is adding more) â€” reusable recipe

For each product, the storefront card + PDP auto-play a looping video when you set **3 fields**:
`primary_media='video'`, `video_url`, `video_poster_url`. **Compress every film first** (ffmpeg is
installed): `ffmpeg -y -i IN.mp4 -an -vf "scale='min(1080,iw)':-2" -c:v libx264 -crf 30 -preset
veryfast -movflags +faststart public/store/<slug>/film.mp4` + a poster webp. Put assets in
`public/store/<slug>/`. Ship PNG **and** WebP for images (WebP served via `<picture>`).

---

## 6) MEMORY + DOCS (the brain â€” read before acting)

- **Claude auto-memory:** `C:\Users\joo\.claude\projects\C--Users-joo-Downloads-New-folder\memory\`
  â€” key files: `ilwir-store-finish-program.md` (full store/session state), `feedback-skills-batch-workflow.md`
  (the working method), `ilwir-open-threads-2026-08-12.md`, `ilwir-master-ledger.md`, `MEMORY.md` (index).
- **Master ledger:** `D:\yusuf\mh islam\ilwir\progress.txt`.
- **Marketing Brain:** `D:\app\ilwirsports2\memeory\memory\ILWIR_MARKETING_BRAIN.md`.
- **BrainOS query (0-token, cheap):** `& "$env:USERPROFILE\.claude\hooks\brain.ps1" "<query>" -Files`
  or MCP `brain_search`. Search before asking Youssef to repeat himself.
- **Locked decisions (NEVER rebuild):** ILWIR meaning + 5 pillars; obsidian/gold/emerald; tier system
  (Free graphite / ILWIR+ emerald / Pro 3-stop / Elite gold+crown); XP engine as-is (boosts additive);
  HitPay-only platform payments; membership â‰  entry fee; never show "Kotam" (use "Honours"); QR trust
  (no QR no points); don't disable RLS / no broad USING(true); every admin mutation needs server-side auth.

---

## 7) OPEN SQL (give Youssef these blocks when relevant; he runs them in Cloudâ†’SQL editor)

- âœ… Video primary + celebration grant â€” DONE (2026-08-13).
- â³ **league_teams payment leak (CRITICAL)** â€” draft carefully (see Â§4.4); test standings after.
- Pattern for any future grant fix:
  `GRANT SELECT ON public.<table> TO authenticated; ALTER TABLE ... ENABLE ROW LEVEL SECURITY;
  CREATE POLICY "<name>" ON public.<table> FOR SELECT TO authenticated USING (<owner check>);
  NOTIFY pgrst, 'reload schema';`

---

**Bottom line for the next agent:** verify live (fresh tab, DOM/JS probes if no vision), fix the
STAGE not the symptom, commit small + push, give Youssef SQL for any DB change, name your skills,
never fake done. Youssef catches skipped work. Start at Â§4.

---

## SESSION LEDGER APPEND â€” 2026-08-24 ox-alpha (SEO/Crawler Mission)

Worktree `_codex_work/join-hotfix`, branch `main`. Commit: see HANDOFF.md 2026-08-24 entry
(same batch). Shipped: dynamic article cluster ladder in `getRelatedArticles` (sportÃ—city â†’
country â†’ sport â†’ national fallback), founder byline (`author_byline`/`author_title`) +
Person JSON-LD founder node on all article graphs, GET `/api/crawler-health` live diagnostic
(ads.txt / sitemap / thin-hub noindex / canonical origin), 60s tag-invalidating edge cache on
anonymous `listNearbySessions`. Gates: vitest unit **3141 passed / 0 failed**, tsc
**0 errors**. No migrations this mission. Full detail: worktree `HANDOFF.md`.

---

## SESSION LEDGER APPEND â€” 2026-08-24 ox-alpha (Admin Analytics + Club Challenges + Build Fix)

Worktree `_codex_work/join-hotfix`, branch `main`. Shipped: real admin telemetry dashboard
(`admin-analytics.functions.ts` + MissionControlTelemetry â€” DAU/MAU, onboarding, cart
drop-off, RSVP conversion, QR failures, flex disputes; all live aggregates, zero stubs),
Club-vs-Club challenge fixtures (migration 20260824200000: home/away_club_id + CHECK +
side-assign trigger; owner/admin-gated creation; crest-vs-crest session header), cross-env
build fix in package.json. League Season 1 flow audited clean (divisions E/A/B/C/V seeded at
league create, entry fee editable until active, activation via status). Gates: vitest unit
**3165 passed / 0 failed**, tsc **0 errors**, `npm run build` **exit 0**. Full detail:
worktree HANDOFF.md. Owner must apply migration 20260824200000 + regen types.

---

## SESSION LEDGER APPEND â€” 2026-08-24 ox-alpha (Chat Receipts + Spatial Venues)

Worktree `_codex_work/join-hotfix`, branch `main`. Shipped: idempotent realtime read-receipt
server fn (`chats.functions.ts` markChatAsRead â€” monotonic latch, clock-skew clamp, thread
membership guard) over the existing supabase_realtime session_chat_reads/dm_reads channels,
and spatial nearby-venue discovery (migration 20260824210000 bounding-box + haversine RPC +
edge cache on ~1.1 km grid). Gates: vitest unit **3195 passed / 0 failed**, tsc **0 errors**,
`npm run build` **exit 0**. Owner: apply migrations 20260824200000 + 20260824210000, regen
types, Publish. Full detail: worktree HANDOFF.md.

---

## SESSION LEDGER APPEND â€” 2026-08-25 ox-alpha (Host Participant Action Drawer + TestSprite Sweep)

Worktree `_codex_work/join-hotfix`, branch `main`. Shipped: three host-gated participant
action fns in `host-ops.functions.ts` â€” markParticipantAttended (QR-failure override,
bypasses is_session_unlocked BY DESIGN, audit source='host_override'), markParticipantNoShow
(discipline marker in attendance_audit_log only â€” canonical reliability stays the
reputation-compute DIS axis, no parallel rating store), issueManualRefund (append-only
payment_refund_events row 'manual_host_refund' â†’ flips payment to refund_requested for the
ADMIN settlement funnel; never moves money; idempotent; fires atomic
promote_next_waitlist_player + notification). Drawer wired into ParticipantRow of
`sessions_.$sessionId.host.tsx` with refund CTA gated on paid+approved. TestSprite CLI
pre-flight: auth OK, project 889b0e3a = 38 tests, 26 passed / 7 failed / 5 blocked â€” all
core-commerce suites green (guest funnel, digital boost, promos, member buy); failures are
the documented pre-Publish auth/deploy set, zero regressions. DEVIATION: directive's
`sessions.$sessionId.manage.tsx` doesn't exist â€” built in the real host console route.
Gates: vitest unit **3241 passed / 0 failed** (+20), tsc **0 errors**, `npm run build`
**exit 0**. No migrations this session; Publish deploys the drawer. Full detail:
worktree HANDOFF.md.

---

## SESSION LEDGER APPEND â€” 2026-09-03 Codex (All-Spec Coordination)

Created `specs/ALL-SPECS-COORDINATION.md` in the recovery checkout. It freezes the
canonical map (003 competition operations, 006 Store), records the current local
gate failures, and provides bounded Agent 1 customer/experience and Agent 2
operations/admin/MCP packets using the converge, clarify, plan, analyze,
implement, verify, convert cycle. No production data, secrets, migrations, or
main branch were changed. NOT DONE: external Agent 1/2 dispatch, owner-gated
proof, deployment, and authenticated TestSprite remain pending.

---

## SESSION LEDGER APPEND â€” 2026-08-25 ox-alpha (Host Refund + Flex Badge + S1 SQL Seed)

Worktree `_codex_work/join-hotfix`, branch `main`. Verified/completed: issueManualRefund host
action sheet wiring (ledger-idempotent, admin-settlement routing, waitlist backfill),
MemberFeeDiscount badge on flex join sheet payment step, and owner-appliable Season 1 SQL seed
(20260825030000: divisions CHECK superset + 4 KV flagship leagues, directive-exact fees,
idempotent, postcondition-guarded). Gates: vitest unit **3263 passed / 0 failed**, tsc
**0 errors**, build **exit 0**. Owner: apply 20260825030000, regen types, Publish. Detail:
worktree HANDOFF.md.
# LUNA EXTRA-HIGH CONVERGENCE CHECKPOINT (2026-09-10)

Assigned worktree: `_codex_work/conv-root-integration`; branch
`codex/commerce-kernel-convergence-0910`; expected baseline
`ea6d75d9d2bfdbec2fdf7fc29fe1c5820606df46`. Local patch hardens HitPay membership/store
evidence and returned DB outcomes, signed-action GET/POST and consumed outcomes, and adds the
portable `docs/ai` handoff plus unapplied SQL proposal under `supabase/drafts/release-0910/`.
Focused signed-action, route-runtime, release-contract, Wave 1 webhook, guest resume, and
idempotency tests pass locally after the patch; standalone webhook rerun is 34/34. The complete
unit project is 717 files passed, 19 skipped, with one live Supabase control blocked by network
EACCES. TypeScript no-emit passes; direct Vite build passes with an 8 GB Node heap, while the
package build precheck is blocked because Bash is unavailable. Production DB apply,
PostgreSQL/PostgREST concurrency, HitPay sandbox traffic, deployed browser/TestSprite, Lovable
editor/Publish, and authoritative production state remain BLOCKED_EXTERNAL/NOT_PROVEN.
## 2026-09-15 - S-G01 production order-boundary source checkpoint

- WORKTREE: `D:/app/ilwirsports2/_codex_work/ilwir-final-0915`
- BRANCH: `ilwir-final-0915` -> `codex/commerce-kernel-convergence`
- LOCAL_HEAD: `dea5875c48100400879afc40b1cb0b83f8367712`
- FEATURE_REMOTE_SHA: `dea5875c48100400879afc40b1cb0b83f8367712` (direct `git ls-remote` verification)
- DID: membership pricing refusal now has a stable `QUOTE_MEMBERSHIP_UNAVAILABLE` code and reason; the real `createQuotedOrder` boundary records `order_pricing_refused` before rethrowing and never writes an order when membership pricing cannot be verified.
- EVIDENCE: focused commerce regression packet passed 4 files / 39 tests; TypeScript passed; `git diff --check` passed; feature-only push and remote SHA verification passed.
- LIVE_LIMIT: the source audit path is covered, but a deployed checkout refusal and persisted live audit row remain unverified. No production SQL, Lovable publish, or main merge/push was performed.
- NOT DONE: live S-G01 checkout proof, owner-gated migrations/postchecks, deployed Store/admin journeys, TestSprite deployment proof, HitPay settlement, and FCM device delivery.
- NEXT: owner supplies a deployed/runtime checkout path or applies the approved database gates, then verifies the live audit row and role matrix.
## 2026-09-15 - notification and join-boundary convergence checkpoint

- LOCAL_HEAD: `086325baf7fa29d359a025b80f2ab38bd292292b`
- FEATURE_REMOTE_SHA: `086325baf7fa29d359a025b80f2ab38bd292292b` (direct `git ls-remote` verification)
- NOTIFICATION: `enqueueNotification` now records RPC errors and unexpected exceptions in `client_errors` without logging notification copy; successful joins remain independent of provider failure.
- JOIN: the server wrapper now fails closed when it cannot verify the existing participant row and no longer performs a service-role count/upsert fallback. Permission errors are not treated as schema drift; the owner-applied `20260915100000_join_session_current_gender_and_kicked_guard.sql` remains the repair.
- EVIDENCE: notification packet 4 files / 11 tests; join packet 3 files / 21 tests; TypeScript and `git diff --check` passed; feature-only pushes verified; `origin/main` remains `9600f8976714cedbcbfd4d55c8aeabbd9fbff640`.
- NOT PROVEN: live migration application/postchecks, deployed join/notification delivery, Store/admin journeys, TestSprite deployment, HitPay settlement, and FCM device delivery.
## 2026-09-15 - refund/restock atomicity checkpoint

- LOCAL_HEAD: `634052e89bac820c7ab4cf83a75de23985b87045`
- FEATURE_REMOTE_SHA: `634052e89bac820c7ab4cf83a75de23985b87045` (direct `git ls-remote` verification)
- DID: added owner-applied `20260915110000_restock_order_items_atomic_latch.sql` with an order-row lock, explicit service-role grant, and browser-role revocation. The server now rejects malformed restock RPC results and surfaces order read/status-write failures during refund settlement.
- EVIDENCE: refund/restock packet 7 files / 76 tests; TypeScript PASS; `git diff --check` PASS; feature-only push PASS; `origin/main` remains `9600f8976714cedbcbfd4d55c8aeabbd9fbff640`.
- OWNER_APPLY_REQUIRED: the atomic restock migration is authored but not applied or live-proven. No production SQL, Lovable publish, or main integration was performed.
- NOT PROVEN: live inventory concurrency, deployed refund/reconciliation, Store/admin journeys, TestSprite deployment, HitPay settlement, and FCM device delivery.

## 2026-09-15 - P1-E rating-history authorization checkpoint

- WORKTREE: D:/app/ilwirsports2/_codex_work/ilwir-final-0915
- SOURCE_CODE_CHECKPOINT_SHA: 31bec02ca8fd9d7916ff6743b7bb56f96b118b62
- FEATURE_REMOTE_SHA_AT_SOURCE_CHECKPOINT: 31bec02ca8fd9d7916ff6743b7bb56f96b118b62 (direct git ls-remote verification)
- DID: full Flex rating history now requires authenticated server-function middleware and a server-side Pro/Elite membership resolution before the service-role public projection is queried. Free, Plus, unresolved, and unauthenticated callers cannot receive premium rows.
- PRESERVED: the count-only approved/public projection remains available for visitor and Free/Plus teaser copy; the browser membership state remains part of the query key so unknown -> Free/Pro/Elite refetches the correct shape.
- EVIDENCE: rating-history transition and server-boundary packet passed 2 files / 14 tests; TypeScript PASS; git diff --check PASS before staging. No production SQL or deploy was performed.
- NOT PROVEN: deployed profile/refetch behavior, live RLS/role behavior, TestSprite deployment proof, and owner-gated database migrations.
- NEXT: require a deployed Pro/Free profile probe before calling P1-E runtime-green.

## 2026-09-27 - PR15 migration verification continuation

- WORKTREE: `D:/app/ilwirsports2/_codex_work/repair-runtime-0924`
- TESTED BRANCH / BASE: `repair/runtime-0924` / `57624676bab4ac9f1d0797106dc9067a959b4a7f`; source code checkpoint remains `dd11dc94b239f7dda4f731af0af59761cd9cb16f` (intervening commits are documentation-only).
- DID: reran all ten disposable PGlite actual-SQL migration harnesses; all passed. Reran four occupancy/chat PGlite Vitest files serially; 30/30 tests passed. Updated the Spec 014 progress ledger with current CI evidence and explicit limits.
- FAILED: default parallel Vitest workers exhausted Node memory; the same four suites passed with one worker. This run stopped its direct `tsc --noEmit` after the process reached about 2.97 GB working set without completing; no typecheck result.
- BLOCKED: PostgreSQL 17 independent-session/concurrency, live migration-runner behavior, Docker-backed signed-webhook integration, target migration application, CI runner recovery, owner approvals, deployed Store acceptance, and provider/device proofs.
- EVIDENCE: no source edits; local disposable PGlite and focused test evidence only. No production SQL, main integration, Lovable Publish, credential changes, or live payment.
- NOT DONE: T-014-337/T-014-338 gates, T-014-339, S01-S32 candidate acceptance, whole-app acceptance denominator, and independent complete-range review.
- NEXT: obtain a provisioned PostgreSQL 17 multi-session runner and CI/target evidence; do not treat PGlite passes as release clearance.

## 2026-09-28 - PR15 current Store release evidence pointer

- WORKTREE: `D:/app/ilwirsports2/_codex_work/repair-runtime-0924`
- BRANCH / PRE-UPDATE REMOTE HEAD: `repair/runtime-0924` / `614f31bfc4c841725847eb0f8af35699930310c8`; `origin/main` remains `08547e3b24967bace12dcb124a8b630eb50c263d` (0 behind / 81 ahead).
- SOURCE: `78ecae092ee6e1fc59c927b60584e42d7b0422cd`; verified ancestor of the feature head. Changes after that source checkpoint were evidence/documentation only.
- DID: refreshed PR/Lovable/target refs; added SELECT-only D1-D5 object inventory and D4 predecessor ACL/hash probes; aligned the current release contract, Spec 014 ledger, HANDOFF, T337 and T338 pointers. No production SQL, main merge, Publish or credentials changed.
- EVIDENCE: exact PR head returned 32 completed workflow failures across 39 jobs; all 39 had `steps: null`, no logs URL, and the separate steps endpoint returned an empty list. Combined status was empty; startup cause remains unknown. Target PG17.6 has 415 migration rows through `20260924211019`, zero later versions; 47/53 checked D1-D5 objects absent and six base relations/views present. D4 restock function matches reviewed predecessor MD5 `d9f0d21fb68a04390a7315e3220c38f2`, service-role-only aside from postgres. Prior source tests: 119/119, 22/22, 23/23; full `tsc --noEmit` passed; build passed before final copy/comment-only edits.
- FAILED: Docker 29.7.2 has no reachable Linux engine; Docker Desktop status unavailable. Changed-file ESLint remains 927 errors plus 1 warning.
- BLOCKED: no PostgreSQL17 multi-session runner, exact-head CI failure classification, complete independent Phase C review, full migration/runner/backup/recovery gates, provider/inbox/device proof, deployed candidate.
- NOT DONE: T337/T338/T339 closure; S01-S32 and broader acceptance; exact owner migration approval; main integration, Lovable Publish and live payment readiness.
- NEXT: restore an approved disposable PostgreSQL17 multi-session lane and classify the 32 exact-head workflow failures before presenting the ordered owner packet.
- SKILLS TABLE:

  | Skill | Invoked how | What it changed |
  |---|---|---|
  | fable-5.1-intelligence-superpowers | Read in the prior continuation | Preserved source-first evidence and failure-mode discipline. |
  | code-review | Read `SKILL.md` in the prior continuation | Scoped the release evidence and separated confirmed blockers from unknown causes. |
  | database-migrations | Read in the prior continuation | Kept schema evidence SELECT-only and distinguished recorded history from object presence. |
  | security-review | Read in the prior continuation | Checked the existing D4 function owner, SECURITY DEFINER and effective role grants. |

- SELF-SCORE: 7/10 for the bounded pointer refresh; not a release-readiness score.
