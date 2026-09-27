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

## Latest verified pointer - 2026-09-27 16:20 UTC (2026-09-28 00:20 +08)

- PR15 is open, unmerged and reported mergeable. At evidence capture, local and
  remote `repair/runtime-0924` were `614f31bfc4c841725847eb0f8af35699930310c8`;
  `origin/main` was `08547e3b24967bace12dcb124a8b630eb50c263d` (0 behind / 81
  ahead). The latest application source checkpoint is
  `78ecae092ee6e1fc59c927b60584e42d7b0422cd`; the changes after it at that
  capture were documentation-only. The current evidence-pointer update adds
  only documentation and SELECT-only probes.
- Lovable reports published=true and integrated source
  `08547e3b24967bace12dcb124a8b630eb50c263d`. This is not proof of the
  loaded custom-domain build.
- For exact PR head `614f31b`, the GitHub workflow-runs endpoint returned 32
  completed failures. Its 39 jobs all returned `steps: null` and no logs URL;
  a separate step lookup returned an empty list. Combined commit status was
  empty. This is pre-step/no-diagnostic evidence; the startup cause remains
  unknown, so it does not prove source/test failures or establish a billing
  cause. Do not copy historical run IDs onto this SHA.
- Fresh SELECT-only target evidence: PostgreSQL 17.6, 415 history rows through
  `20260924211019`, zero versions at/after `20260925120000`. The D1-D5 probe
  checked 53 expected objects: all 47 migration-added objects were absent;
  six expected base relations/views were present. The existing
  `restock_order_items(uuid)` function is SECURITY DEFINER, owned by postgres,
  granted only to postgres/service_role, and matches the reviewed predecessor
  definition MD5 `d9f0d21fb68a04390a7315e3220c38f2`. This is partial read-only
  preflight, not proof against every manual fragment or a complete
  grants/backup/recovery/runner/concurrency review.
- Docker CLI 29.7.2 still cannot reach `dockerDesktopLinuxEngine`; Docker
  Desktop status could not be retrieved. No container was changed. The
  PostgreSQL 17 independent-session lane remains unrun.
- Prior source evidence on `78ecae092`: 10 focused suites 119/119, follow-ups
  22/22 and 23/23, and `tsc --noEmit` passed. The production build passed
  before final copy/comment-only edits. Changed-file ESLint remains failing
  (927 errors, 1 warning). These are prior local results, not deployed proof.
- T337/T338 remain partial; T339 is not run. S01-S32 are 0/32 run and the
  broader app denominator is unreconciled. Lovable's custom-domain loaded
  build remains unverified; no production SQL, main merge, Publish,
  provider/inbox/device proof, or LIVE-money readiness is claimed.
- The active Goal still points to the originating attachment. The available
  Goal control can update status only; do not claim it was retargeted.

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
