# Release Progress

Historical narrative snapshots below. Current contract:
`evidence/store-first/RELEASE_CONTRACT.md`. Current machine-readable status:
`release-progress.json`. S01-S32 case definitions:
`store-release-execution-checklist.md`. The Phase-A switch instruction below
is superseded; Spec014 `tasks.md` remains the canonical task list.

## Current Checkpoint - 2026-09-28 01:25 +08

Feature `repair/runtime-0924` / PR15 is at `7f83dcc075c67819da95f848359979e57ebfbbfa`,
0 behind and 82 ahead of `origin/main` `08547e3b24967bace12dcb124a8b630eb50c263d`.
App source remains `78ecae092ee6e1fc59c927b60584e42d7b0422cd`. Current local
T337-focused tests: 82 passed, 5 skipped; personalization/commerce tests: 72/72.
Fresh target SELECT reports PostgreSQL17.6, 415 migration rows through
`20260924211019`, none since `20260925120000`; no SQL was applied. PR head has
38 failed workflow runs; a sampled run had zero steps and no assigned runner,
with logs unavailable. Docker Desktop backend logs show a WSL distro-list timeout
and an inference-manager path-access crash; the Linux engine pipe is absent.
No cleanup or WSL reconfiguration was attempted, so PostgreSQL17
independent-session proof remains unrun. The 14-file T338 manifest was
revalidated: its recorded source commit is an ancestor of this feature head
and there is no later migration-file diff. T338 remains owner-gated; this does
not approve application order or rule out manual SQL. T337/T338 are partial,
T339 is not run, S01-S32 remain 0/32, and whole-app denominator is unresolved.
See the JSON ledger and release contract for exact evidence classes and limits.

## Historical: Store-first planning boundary (2026-09-26)

PHASE_A_COMPLETE_AWAITING_MANUAL_MODEL_SWITCH. Read ../store-first-handoff.md.
Owner clarification resolved all3 manufacturing questions; scoped analysis clean,
not source/release green. Eight execution tasks332-339 remain0/8; source332-337
are0/6, with338 release gate and339 runtime acceptance. Store runtime
original0/22 plus extension0/10 =0/32, none run on the unpublished candidate.
Latest verified pre-docs HEAD/remote1914d87eac7b8c8abc86a1f01a6f45cb6638d334;
product7090feb6c and main08547e3b unchanged. Phase-A edits are planning artifacts
only. Optional telemetry and onboarding next actions below are superseded by
Store-first priority. No accepted repair or outstanding requirement is removed.
NOT DONE: implementation, target17/schema/backup/CI/approval, rollout and32-case
provider/inbox/device acceptance. Sessions and broader app proof remain separate.

## Prior recovery checkpoint
Checkpoint: 2026-09-26 recovery delta. Product source repaired locally; release is NOT complete.

Execution: ACTIVE_SOURCE_REPAIRS_ROLLOUT_OWNER_GATED. The old global hold is
superseded by fresh SQL recovery and the owner's concrete repair delta. Source
S-COUNT and preview-auth repairs are locally tested; C-UNREAD's shared read model
and visible-read cursors plus inbox/history pagination are locally tested;
target/browser proof remains open, as does PERF. Its private-preference isolation
and public sports cache are locally tested; optional telemetry batching is not implemented.
See `recovery-delta-implementation.md`. The support email remains sent, not resent.
No production-change or paid-CI approval has been inferred.

- [x] Correct repair checkout and HEAD reverified; previous uncommitted HANDOFF preserved.
- [x] Four accepted source closures retained as LOCAL_TESTED, not deployed proof.
- [x] Current main08547e3 reconciled into repair; auth broker change preserved and race-tested.
- [x] Public occupancy aggregate and null-aware consumers locally tested; migration NOT APPLIED.
- [ ] C-UNREAD shared count/read-marker contract implemented and verified.
  Latest affected gate85/85 passed: bounded inbox pages, latest/older history,
  policy and scroll-race controls. All three chat migrations are source-only;
  final typecheck passed; target/browser proof remains.
- [ ] Optional telemetry batching and stable public sports cache implemented and measured.
- [x] Public sports cache locally tested at7090feb6c:72/72, typecheck0,16 matching validation files. Production request/latency savings and candidate browser proof remain unmeasured.
- [x] Private sports preferences/feed/AI isolated by actor; save/reset intent, rollback/undo and failed-load retry locally tested.
- [ ] T-014-331: repair existing onboarding partial-save completion/retry sequencing.
- [x] Current GitHub startup annotation and billing limits read through authorized browser.
- [x] Lovable workspace/project access established; Cloud disk-pressure warning inspected.
- [x] Pending read-only SQL probe returned 1; no production writes.
- [x] Candidate-scoped metadata SELECTs prepared and locally exercised with positive/negative controls; NOT executed on production.
- [x] Finite 22-case Store acceptance checklist saved; 0 run, 0 passed.
- [x] CI cost/allowance decision packet saved; no billing or workflow change.
- [ ] Requirements/acceptance census and deduplicated denominators reconciled.
- [ ] Auth, Data API and server-function health demonstrated; Cloud cause established.
- [ ] CI permitted to execute and passing, or explicit protection-compatible owner alternative.
- [ ] Target migration history/types/grants/triggers/prior definitions and recovery verified.
- [ ] Exact coordinated production-change approval obtained.
- [ ] Approved SQL/main integration, Lovable Publish and loaded identity verified.
- [ ] Store/HitPay sandbox/orders/refunds/support/email/real-device push chain proven.
- [ ] Remaining applicable whole-app acceptance proven.

SOURCE_COVERAGE / APP_RUNTIME_COVERAGE: UNKNOWN. Recovery delta only:2/4 tasks
locally tested (50%), not deployed readiness. Finite Store checklist:
0/22 run and 0/22 passed, candidate unpublished; this is not a readiness
percentage. Do not derive product readiness from historical task-checkbox totals.
Blocked cases stay in scope. Execution details:
`store-release-execution-checklist.md`; CI choice: `ci-allowance-decision.md`.

## Operational Evidence

R26-CI: included Actions minutes and storage exhausted; paid Actions budget $0,
Stop usage enabled. Current annotation mentions payments OR spending limit;
payment failure itself is unconfirmed. PR #15 labels its tab `Checks (44)`;
that is not a billable-job count. Repository
has no classic branch protection and no ruleset. No billing change or rerun.

R26-CLOUD: Tiny shared CPU/up to 0.5 GB RAM. Disk pressure shown in three hourly
periods in the displayed 24-hour window, CPU/memory no pressure. Storage usage
unavailable. An upgrade recommendation is not an approved resize or root-cause proof.

R26-RECOVERY-SQL: fresh metadata and occupancy reads succeeded; target session
is1/14 and anon cannot select the roster. R26-RECOVERY-BROWSER: the exact public
session's retry still returns QUERY_FAILED inside HTTP200; a heartbeat returned
ok. Normal login/refresh and representative Data API health are not yet proven.
The earlier15s timeout remains historical evidence, not a current global hold.

## Next Boundary

### Initial Metadata Preflight Prepared

`supabase/verify/pr15-release-metadata-readonly.sql` contains eight SELECTs for
identity/metadata surfaces, 19 expected relations, exact columns, function
signatures/ACLs/fingerprints, required body fragments, triggers, constraints and
policies. No application RPC is invoked. Use one query at a time only after
recovery; stop on error rather than retrying a failing batch.

Local verification used the already-installed PGlite in the existing Temp
validation checkout, with a disposable in-memory database and no network:

- Empty-schema negative control: eight result sets, 19 explicitly absent
  relations, three absent function/fragment results represented by false/null.
- Positive controls: one synthetic relation and two functions whose bodies throw
  if invoked; all three required fragment checks true without invoking them.
- The positive pass ran all eight SELECTs inside `BEGIN READ ONLY` and rolled back.
- Both successful commands exited 0. A preceding inline PowerShell quoting attempt
  failed before the positive test; corrected argument passing then passed.
- Local engine reports PostgreSQL 18.3. This is diagnostic syntax/control proof,
  NOT matching PostgreSQL17 target compatibility or a migration replay.

Still required after recovery: actual migration version/name history (never
assume only five pending), review of full prior function definitions in controlled
storage, effective privileges/roles, relevant legacy-row invariants, cron schedule
and secret-presence checks without dumping cron command text, and recoverable
backup plus runner transaction/error semantics. The SELECTs do not complete these
gates or authorize SQL/main integration.

### 06:24 MYT Diagnostic Delta

The bounded catalog/identity SELECT returned connector `UNKNOWN`, not metadata.
Do not infer missing objects or healthy schema access from the earlier SELECT 1.
Cloud logs are accessible through the signed-in browser. PostgreSQL reports
statement timeouts; record `1736bda3-7de2-42e6-ad66-6f3eb1599ba6` has timestamp
1790374083996000 microseconds and no SQL text in the displayed raw data.

Auth request `01a0da97-793c-7026-bf5d-b8a0718a7026` at
2026-09-25T22:02:45Z returned 504 after refresh-token lookup could not connect to
local PostgreSQL on IPv6 loopback port 5432 (i/o timeout). A later entry for that
request at 22:03:11Z reports status 500 and a canceled connection attempt.
This identifies Auth-to-database connection failure, not its underlying cause.
No credentials or customer identity are retained in this diagnostic summary.

Rollout packet corrected: the four September 26 migrations have explicit
BEGIN/COMMIT and local lock timeout; the September 25 Flex file does not.
Exact approval must cover runner transaction/error semantics or a reviewed
wrapper. No accepted migration blob was edited and no migration was executed.

### Diagnostic Support Message (SENT)

Destination: Lovable technical support, existing ILWIRSPORTS.APP project
30f83fcd-12f5-4c50-9ee3-df47d5332543 / backend mvsmlwgemeyhdeaecimf.
Please investigate intermittent Auth/database unavailability. Auth request
01a0da97-793c-7026-bf5d-b8a0718a7026 at 2026-09-25T22:02:45Z returned 504 during
refresh-token lookup because the Auth service could not connect to local
PostgreSQL ([::1]:5432, i/o timeout); a later 22:03:11Z entry reports 500.
PostgreSQL log 1736bda3-7de2-42e6-ad66-6f3eb1599ba6 reports statement timeout.
Advanced Settings shows Tiny shared CPU/up to 0.5 GB RAM, PostgreSQL 17.6.1.121,
Sydney; three disk-pressure hourly intervals in the displayed 24 hours, no
CPU/memory pressure, storage usage unavailable. Connector SELECT 1 succeeded,
but a subsequent catalog query returned UNKNOWN and Auth health timed out.
Please correlate database availability, connections and disk metrics and propose
a non-destructive recovery with any downtime/cost explicit. This request does
not authorize restarting, resizing, changing billing, credentials, SQL or data.

Gmail thread/message `1a0dac969891461c` was verified SENT to
`support@lovable.dev` with the incident subject and two attachments. The
single read showed no support reply. Do not resend. The technical text above
is the pre-send diagnostic packet; the Gmail thread is the transmission
evidence. CI allowance decision remains owner-pending; no account setting was
changed. Paid increases and protection bypass are not authorized by read access.

Both read-only workers returned partial results and were closed. Root independently
recounted 001-012 list markers and Spec014 ID-tagged headings; numbers are in the JSON.
Spec014 has 84 tagged entries: 68 checked, 14 blocked, 2 partial. This is NOT 68
current-build runtime passes. Spec013 uses task headings without checkboxes.
Requirement-to-acceptance mapping remains incomplete.

A later R26-STORE-ACCEPTANCE worker was stopped after bounded checkpoint requests
and waits without a returned final mapping; it made no edits. Do not count that
assignment as complete. No workers or validation commands remain active.

Validation artifact identity was re-read: existing Temp checkout's output version
is `0a4a683c7c9e8e64c9264c43129c9fb1b2e8e698`. Root independently matched
package.json and bun.lock SHA256 across that checkout and the repair checkout.
No fresh compiler/build execution is claimed. Preserve its generated/untracked files.

Preflight worker found reusable catalog SELECTs in `scripts/audit-db-rls-grants.mjs`,
but its wrapper writes reports. `scripts/migration-preflight-db.mjs` can send Slack
notifications: do not run it as if read-only. Existing `supabase/verify/owner-checks.sql`
targets older objects, not a complete PR15 preflight.

Worker-reported evidence discrepancy, not yet adjudicated: historical browser
store-matrix.md claims 49 rows while store-matrix.json contains 42. Both are
older/local-only and cannot establish candidate deployed coverage.

After an actual recovery signal, finish the read-only target preflight. Obtain one exact approval
for the coordinated SQL/main cutover after prerequisites. Agent may Publish only
after that approval and gates. HitPay stays SANDBOX; LIVE/paid changes separately gated.

NOT DONE: release rollout and current-candidate runtime acceptance.
