# S-Z19 — every CI workflow on main is failing: first red step is `Set up job` (billing)

Date: 2026-09-05. Lane A3, branch `feat/a3-verify-2026-09-05` from `0df459f46`. Band: no migration.

## Finding

**One cause, not nineteen bugs.** All `main` failures sampled fail in `Set up job`
before any step runs. The check-run annotation on the failed jobs reads:

> "The job was not started because recent account payments have failed or your
> spending limit needs to be increased. Please check the 'Billing & plans'
> section in your settings"

This is an owner-side billing/minutes fix. **Do not touch any workflow file.**

## Evidence (all read live 2026-09-05, no inference from code)

1. `a4619c8b9` changes exactly one file — `specs/004-ilwir-experience-expansion/tasks.md`
   (+68). Verified via `git show --stat`. A docs-only commit cannot break a Vite build.
2. `scripts/audit-hardcoded-refs.sh` exits 0 with 0 hits locally — the no-npm
   workflow's green path works; its CI failure is environmental, not script logic.
3. Actions API (authenticated read with the stored credential; values never printed):
   - `total_count=3586`. The newest `main` runs fail on **both** `0df459f46` and the
     docs-only dispatch `4adc9d06a`, at the same timestamp — the tree content is
     irrelevant to the failure.
   - 3 sampled jobs — `Audit hardcoded repo refs` (job 101188705903),
     `Vite Build` (job 101188706411), `Typecheck` (job 101188705237): identical
     signature — `status=completed, conclusion=failure`, **`steps: []`,
     `runner_id: 0, runner_name: ""`**, 2-second duration. No runner ever picked
     up the job; no step (not even checkout) executed.
   - Check-run 101188705903 annotation (level `failure`) carries the billing text above.

## Negative control (as ordered: checkout vs later step)

- If the failure were per-workflow, the npm-free audit workflow would pass while
  Vite Build failed. It does not — both fail with the same empty-steps/no-runner
  signature. A per-workflow cause cannot produce identical pre-step failure in a
  workflow that needs no npm at all.

## What this is NOT

- Not `a4619c8`. Not a Vite/build/typecheck regression. Not checkout/permissions
  (checkout never ran). Not the repo transfer breaking paths (same signature on a
  workflow with zero repo-content dependence).
- UNVERIFIED — exact billing state (failed payment vs spending limit $0) needs the
  owner to open Settings → Billing & plans; the API does not expose it.

## Fix (owner only, one step)

Settings → Billing & plans → resolve failed payment / raise spending limit, then
re-run one failed workflow (e.g. `Audit hardcoded repo refs` — fastest, no npm).
If it goes green, re-run the rest. No code change, no workflow edit, no lane action.

## Ad-hoc verifier scripts (kept on disk per convention)

- `C:\Users\joo\AppData\Local\Temp\hermes-verify-sz19-runs.py` — lists runs.
- `C:\Users\joo\AppData\Local\Temp\hermes-verify-sz19-jobs.py` — lists jobs/steps per run.
- Both print run/job/step metadata only; credentials via `git credential fill`,
  never printed.

```
DID: S-Z19 root-caused to billing (Set up job, empty steps, runner_id 0, billing annotation).
EVIDENCE: git show a4619c8 (1 file, docs-only); audit-hardcoded-refs.sh 0 hits exit 0; API: 3 jobs across 3 workflows share no-runner/no-steps signature + billing annotation; failures span two consecutive main pushes.
FAILED: none (no fix attempted — correctly, per task order).
BLOCKED: exact billing sub-cause (failed payment vs limit) needs owner UI; no lane action blocked on it.
NOT DONE: owner re-run of one workflow post-billing-fix to confirm green (owner-side).
NEXT: S-Z18 merge-all-lanes job.
SKILLS TABLE: | Skill | Invoked how | What it changed |
| fable-verification | skill_view loaded; verified a4619c8 file list from git, not the report | stopped the docs-commit-blame hypothesis |
| testing-reality-checker | skill_view loaded; defaulted to infra cause, demanded job-level evidence | forced sampling 3 workflows instead of 1 |
| verification-loop | skill_view loaded; ran audit-hardcoded-refs.sh locally as no-npm control | gave the negative control |
self-score 8/10
```
