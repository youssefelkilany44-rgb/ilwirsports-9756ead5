# ILWIR Store-first release contract

Owner continuation, 2026-09-28. This is the current operating contract for
PR15, not a new specification or a reset of Phase A. Dated task reports remain
historical evidence. The machine-readable current ledger is
`specs/014-final-public-release-closure/evidence/release-progress.json`; the
S01-S32 case definitions remain in `store-release-execution-checklist.md`
beside that ledger. A checked source task is not a passed runtime case.

## Objective and identity

Finish and independently review the existing Store-first implementation;
complete the reviewed, exactly owner-approved code/schema release; publish
the exact candidate through Lovable; prove Store, HitPay SANDBOX, customer,
admin, manufacturing, refund, support, email and FCM journeys on
`https://ilwirsports.app`. Then complete Sessions and remaining applicable
whole-app acceptance. Completion requires direct evidence, not elapsed time,
test totals, self-scores, a Git push or a synced Lovable source.

- Repository: `youssefelkilany44-rgb/ilwirsports-9756ead5`.
- PR: `https://github.com/youssefelkilany44-rgb/ilwirsports-9756ead5/pull/15`.
- Worktree: `D:\app\ilwirsports2\_codex_work\repair-runtime-0924`.
- Branch: `repair/runtime-0924`.
- Lovable project: `30f83fcd-12f5-4c50-9ee3-df47d5332543`.
- Backend: `mvsmlwgemeyhdeaecimf`.
- At contract creation, remote feature is `c90fb6aab7abb3ea9d1c8d0d0b97c3e1ddcfaa30`
  and remote main is `08547e3b24967bace12dcb124a8b630eb50c263d`.
  These are checkpoints, never reset targets. Recheck refs, dirty files,
  active writers, target schema and deployed identity before acting.

The owner's verbatim continuation is preserved once at
`evidence/store-first/FINAL_CONVERGENCE_CONTRACT.md` (original attachment SHA-256
`F1923709EFB7BE6A359449CDF10212D18E7458C8C99E1D5168DD026A7C72527D`).

## Latest verified pointer - 2026-09-27 20:56 UTC (2026-09-28 04:56 +08)

- Phase B local source batch is checkpointed; Phase C has not run. PR15 is
  open/unmerged. Feature branch `repair/runtime-0924` is remotely verified at
  docs head `62f45e46a4106d7726564ecb26defa14680b17d2`; `origin/main` is
  `08547e3b24967bace12dcb124a8b630eb50c263d`. Application-source SHA remains
  `e3aedea550301cfec39e324e25b543616eae396d`; source/test checkpoint
  `4e5fe6c85cc0e7a1d5c029424aa246ea5d7685ae` only fixes the source-boundary
  scan in a refund invariant test. The subsequent checkpoint is documentation-only.
- Focused paid-order/support/quote-cart/refund/realtime/personalization tests:
  227 passed across 26 files, 2 Docker-backed HitPay tests skipped, 0 failed.
  Ten disposable single-connection PGlite migration harnesses pass. TypeScript
  no-emit, changed-test ESLint and `git diff --check` pass. The production
  client/SSR/Nitro build was green at the unchanged application-source SHA.
  These do not prove PostgreSQL17 multi-session, provider, inbox, device or
  deployed-browser behavior.
- At exact source/test head `4e5fe6c`, GitHub returned 31 PR-triggered workflow failures.
  Sampled Typecheck run `36348587438` / job `108702670089` has no steps and the
  separate step query is empty; startup cause remains UNVERIFIED. No workflow
  rerun or billing/protection change occurred.
- The first GitHub snapshot at docs head `62f45e4` showed 31 runs: 28 failed,
  3 queued. That summary does not identify failure causes.
- Current target schema/connectivity remain UNVERIFIED after read-only SQL
  returned HTTP 499 with no rows. The 2026-09-27 17:07Z PostgreSQL17/history
  snapshot is historical; no production SQL ran. Lovable reports published
  and source at main `08547e3b...`. A live `/version.json` GET returned 200 but
  reports `build:"unknown"`, an `edit/...` branch and null repo identity;
  candidate deployment SHA and deployed payment mode are not verified.
- Store S01-S32 remain 0/32 run; whole-app denominator remains unreconciled.
  T332-T333 are source-local-tested/release-gated; T334-T337 source-partial
  with runtime proof open; T338 target/recovery/runner/concurrency and owner
  gates open; T339 not run. Formal `/spec-converge` is NOT DONE because its
  prerequisite/alias is unavailable; the scoped source obligations were
  manually checked against the named suites and migration harnesses.
- The active Goal still points to its attachment. The available Goal control
  changes status only; this repository copy does not prove a Goal update. OCR
  1.12.9 preview ran on `08547e3...` to `62f45e46a4106d7726564ecb26defa14680b17d2`:
  296 files (+22,041/-2,985), 159 selected, no code sent. Refresh once after
  the final documentation pointer push. Phase C requires a manual switch to
  the designated Astra reviewer; no substitute was invoked.
- No production SQL, main merge, Lovable Publish, credential change, LIVE
  payment, device/inbox proof or owner-only action occurred.

NEXT: after the final documentation checkpoint, refresh the exact frozen PR15
range preview and switch manually to Astra for Phase C. Keep Phase D gated on its
independent findings and the separately approved target/owner rollout gates.

## Previous verified pointer - 2026-09-27 19:45 UTC (2026-09-28 03:45 +08)

- Newest code checkpoint is `e3aedea550301cfec39e324e25b543616eae396d`,
  pushed and remote-verified on `repair/runtime-0924`. PR15 remains OPEN and
  GitHub-reported MERGEABLE; `origin/main` remains
  `08547e3b24967bace12dcb124a8b630eb50c263d`. This is a narrow T-014-334 UI
  follow-up: keep the promotional product image as reference and show a
  clearly illustrative live print-placement shirt preview, with exact typed
  name/number and a no-image fallback. No money, order, SQL or release behavior
  changed.
- On the new source: personalization/PDP tests 15/15, TypeScript `--noEmit`
  exit 0, production client/SSR/Nitro build exit 0, `git diff --check` exit 0.
  Targeted ESLint still reports existing Prettier findings in untouched
  sections of these files; the new code/helper lines are clean. No deployed
  browser screenshot or TestSprite run.
- Two read-only Lovable database queries (schema/history and `SELECT 1`) were
  cancelled with HTTP 499 after a successful metadata status response. The
  schema is currently UNVERIFIED; the 2026-09-27 17:07Z snapshot is historical
  only. No target SQL ran. A current PR-check query is also UNVERIFIED because
  the GitHub PAT cannot read status-check rollups. Prior pre-step CI evidence
  belongs to `a1bf530`, not this head.
- T-014-334 remains SOURCE_PARTIAL; T-014-337/338 remain partial; T-014-339
  remains NOT_RUN. S01-S32 remain 0/32; broader app denominator is
  unreconciled. Phase C independent review, target/recovery/runner gates,
  owner SQL approval, main/Lovable release, SANDBOX/provider/inbox/device and
  loaded-browser proof, Sessions and whole-app acceptance remain open. No
  production SQL, main merge, Publish or LIVE-money readiness is claimed.

NEXT: recover bounded read-only target and check-status evidence, then continue
T-014-338; do not treat 499, stale target evidence or missing GitHub scopes as
green and do not apply SQL, merge main or publish.

## Previous verified pointer - 2026-09-27 18:47 UTC (2026-09-28 02:47 +08)

- PR15 is open and GitHub-reported mergeable. The source checkpoint
  `a1bf530d7e268bcd4f14867c2e49ac34eabdfe7c` is pushed to
  `repair/runtime-0924`; `origin/main` remains
  `08547e3b24967bace12dcb124a8b630eb50c263d`. This checkpoint changes only
  AppShell direction inheritance and truthful no-link guest receipt copy, with
  focused regressions. Documentation-only evidence updates follow it.
- At that exact source head, GitHub returned 39 failed workflow runs. A sampled
  job completed in one second with zero steps; annotations returned 403 and its
  failure log was not found. CI startup cause is unverified; this does not
  override local validation. The RTL/a11y and receipt suites pass
  18/18, TypeScript `--noEmit` exits 0, and the client/SSR/Nitro build exits 0.
  Targeted lint still reports unrelated baseline findings in the same files;
  changed lines have no lint errors. `git diff --check` passes.
- T-014-336 and T-014-337 remain SOURCE_PARTIAL / LOCAL_TESTED. Real browser and
  device geometry, provider acceptance, inbox receipt, target17 concurrency and
  S01-S32 remain open. TestSprite CLI 0.6.0 is authenticated, but its V3 routing
  ignores `--target-url`; no run was sent to an unverified project environment.
- The last read-only target snapshot remains the 2026-09-27 17:07Z capture:
  PostgreSQL 17.6, 415 history rows through `20260924211019`, no later recorded
  versions, and a partial D1-D5 inventory with 47 migration-added objects
  absent. No production SQL ran. These older target facts were not refreshed
  by this source checkpoint.
- Formal `/spec-converge` was not run: the repository and installed skill
  directory lack the required prerequisite script. Manual review of the
  touched T-014-336/T-014-337 scope found no additional source task to append;
  full release convergence remains open.

T-014-338, T-014-339, Phase C review, target/recovery/runner gates, owner SQL
approval, main integration, Lovable Publish, SANDBOX customer/provider/device
proof, Sessions and whole-app acceptance remain NOT DONE. No LIVE-money
readiness is claimed.

NEXT: continue T-014-338's bounded CI startup classification and read-only
release gates; do not apply SQL, merge main or publish without exact owner
approval and the remaining prerequisites.

## Previous verified pointer (historical) - 2026-09-27 17:16 UTC (2026-09-28 01:16 +08)

- PR15 is open, unmerged and GitHub-reported mergeable. Local and remote
  `repair/runtime-0924` are `7f83dcc075c67819da95f848359979e57ebfbbfa`;
  `origin/main` is `08547e3b24967bace12dcb124a8b630eb50c263d` (0 behind / 82
  ahead). Application source remains `78ecae092ee6e1fc59c927b60584e42d7b0422cd`;
  no app-source change exists after that checkpoint.
- Current local evidence at that source: 11 payment/webhook/refund/support/
  notification test files report 82 passed, 5 skipped and 0 failed; the
  Docker-dependent suite's database assertions were skipped. Eight
  personalisation/quote/cart/receipt/manufacturing suites pass 72/72. These
  tests do not prove provider acceptance, inbox receipt, physical-device push
  or a deployed order.
- Fresh target SELECT: PostgreSQL 17.6, 415 migration-history rows through
  `20260924211019`, and zero rows since `20260925120000`. The D1-D5 inventory
  remains partial; its earlier 53-object pass found 47 migration-added objects
  absent. No SQL was executed.
- On exact head `7f83dcc`, GitHub returned 38 failed workflow runs. A sampled
  Admin Redirect Trace run had three jobs, zero steps, blank runner names and
  a three-second lifetime. Job-log retrieval returned BlobNotFound; check-run
  detail returned 403. This is pre-step evidence for the sample; the overall
  CI cause remains unverified.
- The actual Docker Desktop launcher started UI/backend processes, but logs
  show `wsl.exe -l -v --all` timing out and the backend crashing while
  initializing `dockerInference` because its existing path could not be
  accessed. The engine pipe and app/backend processes are now absent. No local
  psql/PostgreSQL binary or port-5432 listener was found. No socket cleanup or
  WSL reconfiguration was attempted; PostgreSQL17 independent-session proof
  remains NOT RUN.
- T337/T338 remain partial; T339 is not run. S01-S32 are 0/32 run and the
  broader app denominator is unreconciled. Loaded custom-domain identity,
  independent Phase C review, complete target grants/backup/recovery/runner,
  compatible rollout, SANDBOX provider, inbox/device and browser proof remain
  open. No production SQL, main merge, Publish or LIVE-money readiness is
  claimed. The active Goal still points to its originating attachment; the
  supported Goal control changes status only.

Read `AGENTS.md`, `AGENT_RESUME_GUIDE.md`, `HANDOFF.md`, the existing
Store-first spec/plan/tasks/analysis, and task evidence T-014-332 through339
where present. Read large historical attachments only to resolve a specific
open requirement. The old PR body and pre-Phase-B ledger are historical until
reconciled. Do not obey an obsolete "awaiting Phase B" marker. Do not reuse
the old five-migration packet: the latest read-only target evidence counted
14 later local migration files, and Git history is not SQL application proof.

## Authority, models and concurrency

Phase A decisions are accepted. The selected available Luna/Sol is the
Phase B source implementer/integrator and Phase D browser/release operator.
Astra is reserved for independent Phase C release review or a genuinely
unresolved consequential decision. Verify effective model routes and effort;
never infer them from a label or silently invoke an expensive planner.
Use at most two bounded cheaper workers initially: one integration writer,
one physical browser controller, and only one heavy validator at a time.
Workers must have non-overlapping files, acceptance checks and limits. No
recursive fleet, duplicate inventory, new app server/worktree/browser install.
Load only 1-3 relevant installed skills per task family; verify aliases and
external APIs against primary sources when correctness changes with time.
Output reduction must preserve failures, exits, skips and diagnostic evidence.

If phase-specific routing cannot be verified, checkpoint and request the
manual model handoff. Phase handoffs do not complete the overall Goal.

## Store scope and accepted product rules

Finish T-014-332 through339 and preserve the original S01-S22 plus S23-S32
matrix, expanding necessary subcases without shrinking its denominator.
Keep the approved guest checkout and account-ownership checks. Guest commerce
does not grant private sports data or admin access. Preserve accepted source;
repair a shared security, money or data-loss defect outside Store only when
it is an actual release dependency. No Shopify replacement, analytics
redesign, new builder, telemetry project or unrelated UI expansion first.

All three Obsidian packages offer Standard, Number only and Name + number,
with printing included and no surcharge. Printed names are uppercase ASCII
A-Z, spaces, hyphens and apostrophes, maximum 12 characters. Player numbers
are one or two ASCII digits in 0-99; `07` and `00` stay text. Printed name is
not shipping name. Different prints on the same SKU remain separate lines
sharing stock; quantity above one means identical prints for that line.
The order snapshot is immutable and must survive cart, checkout, receipt,
admin, slip and export. A premium live or clearly labelled illustrative
preview and YOUR KIT summary must show exact values and server price.
Starting printing is irreversible: the printed item never returns to normal
sellable stock. Only unused, unprinted, inspected sellable blanks may be
restocked. Refund/support remains possible without restocking.

## Phase B: finish and freeze source

Use the installed spec-implement workflow on the existing task contracts:
reproduce with a failing feature test, implement, run positive and negative
focused tests, inspect the diff and checkpoint. Inspect T332-T336 against
their acceptance criteria; do not rebuild accepted closures. Prioritize T337
payment/delivery/guest access and T338 executable release prerequisites.
Prove authoritative price/discount/currency, inventory contention, exact
customization, payment-attempt binding, signed webhooks, duplicate/delayed/
out-of-order events, fulfilment/refund and irreversible print/restock rules.
Email and FCM failures never undo settled money; use independent durable jobs
and the existing support system. Ordinary defects return to Phase B; missing
provider/device/deployment evidence is a runtime dependency, not a reason to
rewrite accepted source. Run spec-converge after the source batch, fix proven
gaps, then repeat scoped convergence.

On a frozen candidate run final combined TypeScript, baseline-aware lint,
full applicable tests, production build, security/data/migration checks and
diff check. Skips stay skips. Old builds do not certify later source. Reuse
existing validation resources. Push reviewed feature checkpoints only and
verify remote SHA. No paid TestSprite run without approval; inspect its
configured environment and actual loaded build if selected.

## Phase C: independent review

Use the specifically authorized `@alibaba-group/open-code-review` / `ocr`
tool. Inspect an existing install first; otherwise follow official install
instructions, pin and record the version outside application dependencies.
Verify Git, help, execution mode, provider/model and data destination before
code is sent. Delegation uses host reasoning; OCR-managed uses a separately
configured endpoint and requires approved usage. Never pretend choosing Astra
in Codex selects OCR's internal model.

Freeze BASE_SHA and CANDIDATE_SHA. Preview and review the complete PR range,
not a clean workspace or only the last commit. Also perform one bounded,
resumable first-party baseline review, prioritizing Store and shared auth,
money and data boundaries. Record included, excluded, unsupported and
completed files; manually review SQL the tool cannot. Exclude secrets,
customer data, private logs, binaries, dependencies and generated/vendor
output. Each actionable finding needs severity, exact location, violated
invariant and reproduction. Confirm before treating AI findings as blockers.
Repair confirmed release blockers in Phase B, then re-review changed range
and affected dependencies, not the entire baseline again. Review ownership,
RLS/grants, guest links, quotes, inventory, payment/refund/print races,
notification retry, shared shell and old/new client compatibility.

## Release gates and exact approval

CI: inspect a current failing job's startup annotation and signed-in account
usage/budget/payment state if token APIs cannot. Empty job steps do not prove
the current cause or test execution. Do not change budget, delete artifacts,
disable checks or bypass protections. Present any indispensable paid choice
once; an alternative to required CI needs explicit approval.

Database: complete read-only target version/history/definition/grant/legacy,
backup/recovery and migration-runner transaction checks. Repair the existing
disposable PostgreSQL17 container-start issue with bounded diagnostics or use
an already approved compatible target. Single-connection PGlite does not prove
independent-session inventory, refund or printing races; never use customers
as concurrency fixtures. Recheck normal login/refresh, Data API and app
functions after meaningful changes. Historical outages, support silence and
`SELECT 1` are not a current backend verdict.

Prepare one exact cutover packet: frozen candidate/base, all migration names
and SHA-256 values, current target evidence, backup/recovery, maintenance,
queue/provider handling, product activation and rollback limits. Obtain exact
coordinated owner approval for the SQL train, customer mutation and any paid
budget; reuse an existing exact approval only for an unchanged plan. This
contract permits release preparation and later Publish after prerequisites.
It does not authorize unspecified SQL, paid spend or LIVE payment mode.

## Phase D: approved release and direct acceptance

Inspect main deployment automation before integration. Apply only exactly
approved unapplied migrations in a compatible sequence; verify readbacks and
old-client/provider-event safety. Integrate PR15 without force or lost work,
verify Lovable source equals merged main, then use authorized computer/browser
access for one Publish/Update action and wait for its result. Do not send a
Lovable implementation chat, repeatedly click, switch branches as a workaround
or silently consume agent credits. Verify uncached loaded app identity, schema,
SANDBOX mode and owned QA actors at `https://ilwirsports.app`; account for
stale service workers and tabs. Git sync and `is_published=true` are not proof.

Run S01-S32 with tier/role/rail subcases: normal login or approved guest path,
configured product, package/size/name/number, cart, shipping/discount/quote,
real supported HitPay sandbox payment, paid order, exact admin view, receipt,
email/FCM, manufacturing/slip, fulfilment/status, refund/ledger/eligible stock.
Separately prove customer support message, correct staff unread/email/FCM,
staff reply and correct customer thread. Test retries, preferences, no-token,
private notes, wrong-user denials, refresh and deep links. Record enqueue,
provider acceptance, inbox receipt, physical-device display and click as
separate stages. No physical device means DEVICE_RECEIVED is blocked.

Inspect Store/customer/admin/support screens top to bottom at mobile/desktop,
short height, 200% text, RTL/light/dark, keyboard, back/refresh, all empty/
loading/failed/restricted/success states and slow/offline recovery. Use
screenshots, geometry/hit tests, network/console and backend readbacks.
Preserve premium obsidian/gold/emerald without hiding controls or errors.
For a reproduced defect: focused Phase B repair, affected Phase C review,
approved compatible redeploy and retest the original plus impacted flows.

After Store, continue Sessions, membership lifecycle, clubs, Flex/Team/
Tournaments, chats/unreads, Deen, profile/rewards/settings and applicable
admin journeys against existing Specs001-014 and a finite route/role matrix.
Return to Phase A only for a genuinely missing, decision-backed contract.

## Current progress and stop rules

Report source, review, rollout, Store acceptance and app acceptance separately
as passed/run/required with blocked counts. Never call blocked/unrun passed or
claim an unsupported overall percentage. At checkpoints report phase, source
SHA, next task, review/deployed/payment state, Store/app counts, failures,
blockers, next executable action and exact owner decision if needed. Continue
independent authorized work. If only an external approval, credential, device
or unavailable service remains, save one precise checkpoint and stop probing.
Published SANDBOX Store is not real-sales ready. LIVE keys, mode and real-money
tests require separate exact owner approval and provider-readiness proof.

At creation the active Goal was verified ACTIVE and its objective pointed to
the owner's attachment containing this contract, not to this repository file.
The exposed Goal update control changes status only; it cannot replace that
objective pointer. This file is not proof of a Goal-text edit, source
completion, release approval or Store acceptance. Verify each separately.
