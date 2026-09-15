# CI evidence — GitHub Actions allocates no runner (2026-09-16)

**Classification: `INFRASTRUCTURE / NO_RUNNER_ALLOCATED` — `OWNER_GATED`.**
This is **not** an application-code failure and **not** caused by T082.
No application code was modified in response to it.

## Measurement method

GitHub Actions MCP (`actions_list`, `actions_get`, `get_job_logs`,
`actions_run_trigger`) against `youssefelkilany44-rgb/ilwirsports-9756ead5`.

## Primary observation — candidate SHA

Branch `implement/spec-kit-phase-b-2026-09-16`, head
`96a75f461b34a135cd71e46103884e2f728d94e1` (draft PR #2, base `main`).

| Field | Value |
| --- | --- |
| Workflow | `Typecheck` (`.github/workflows/typecheck.yml`, id `343278448`) |
| Workflow state | `active` (not disabled) |
| Run ID | `35027893298` (run_number 198) |
| Job | `typecheck`, id `104579202913`, labels `[ubuntu-latest]` |
| Job window | `started_at 21:51:05Z` -> `completed_at 21:51:06Z` (**1 s**) |
| Executed steps | **none returned** |
| Billable | `UBUNTU.total_ms = 0`, `job_runs[0].duration_ms = 0` |
| Run duration | `run_duration_ms = 3000` |
| Log download | **HTTP 404** — no log artifact was ever produced |
| Conclusion | `failure` |

`Clean TS + Build` (`clean-ts-build.yml`, run `35027893266`) and ~20 other
PR-triggered workflows on the same SHA show the identical 3 s / `failure`
signature in the same `21:51:04Z -> 21:51:07Z` window.

## Rerun result (authorized)

`actions_run_trigger { method: "rerun_failed_jobs", run_id: 35027893298 }`
-> `201 Created`, "Failed jobs have been queued for re-run".

Attempt 2: `run_started_at 23:09:49Z` -> `updated_at 23:09:54Z`, conclusion
`failure`. Usage after the rerun:

```json
{"billable":{"UBUNTU":{"total_ms":0,"jobs":2,
  "job_runs":[{"job_id":104579202913,"duration_ms":0},
              {"job_id":104600071237,"duration_ms":0}]}},
 "run_duration_ms":5000}
```

A fresh attempt therefore also consumed zero runner time.

## Scope — this predates all Phase-B work

`Typecheck` has **198 runs and zero successes**. Sampling run_number 159 -> 198
(2026-09-10 -> 2026-09-15) every run is `conclusion: failure` with a 3-5 s
duration, spanning:

- `main` pushes, including Lovable-authored commits (`de22a85c`, `9600f897`, ...)
- PR #1 (`ci/fix-importer-lint`, run `34623573019`)
- PR #2, every Phase-B commit: `d06ae0a`, `177728a`, `f06b5715`, `1e9d80a8`, `96a75f46`

Run `34600493495` (run_number 181) sat queued from `12:44:34Z` and only
started at `16:21:39Z` before failing — consistent with runner allocation
never completing rather than with a compile error.

## Why this is infrastructure, not code

1. A YAML/config error would still allocate a runner and emit a log; here the
   log is **404** and billable time is **0 ms**.
2. A `tsc`/build failure requires `actions/checkout` + `npm ci` to have run,
   which takes minutes, not 1 second.
3. The signature is **identical across ~50 unrelated workflows**, including
   trivial ones with no TypeScript step at all.
4. It reproduces on commits authored days before Phase B existed, and on
   Lovable's own commits to `main`.
5. The workflow object reports `state: "active"`, so it is not disabled.

## Not yet distinguishable from this environment

The precise GitHub-side reason is carried in the run's **check-run annotation**,
which the connected token cannot read (`get_check_runs` -> `403 Resource not
accessible by personal access token`). The remaining candidates, in order of
likelihood given `total_ms = 0` on a private repository:

1. Actions **spending limit reached / payment method failed** (GitHub fails jobs
   instantly with zero billable time in this state)
2. Included Actions minutes exhausted for the billing cycle
3. Org/account-level Actions policy restricting `ubuntu-latest` runners

## Owner action required

Open <https://github.com/settings/billing> and confirm Actions minutes
remaining and that the spending limit is not $0 / no failed payment; the exact
reason is also printed as a red banner on any run page, e.g.
<https://github.com/youssefelkilany44-rgb/ilwirsports-9756ead5/actions/runs/35027893298>.

## Consequence for Spec 012 Phase 8

`TYPECHECK`, `UNIT`, and `BUILD` are `EXTERNAL_BLOCKED` for every candidate SHA
on this branch. T082 is `CODE_READY`, **not** `CI_GREEN`. The classifier's own
logic retains its earlier isolated `PROVEN_RUNTIME` result (T081, 17/17); that
is unaffected by this gate but does not cover route compilation.
