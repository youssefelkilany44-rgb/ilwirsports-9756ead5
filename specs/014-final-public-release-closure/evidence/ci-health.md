# CI health (T-014-003) — verdict: **RUNNER_DEAD**

**Probed:** 2026-09-20T16:47Z · **Head SHA:** `735e71c7fe8a7b8b3fa81a0311336a2fa4deb53c`
**Evidence class:** PROVIDER_VERIFIED (GitHub API output, not narration)

## Verdict

**`RUNNER_DEAD`.** No SHA in this repository currently has CI-green evidence, and
none can have it. A red check on this repository carries **zero** information about
code health. Any implementer reading a red main as a defect is chasing a phantom.

## Measurements

| Measurement | Value | Source |
|---|---|---|
| Runs examined (most recent 200) | **200** | `gh run list --limit 200` |
| Runs with conclusion `success` | **0** | same |
| Runs with conclusion `failure` | **200** | same |
| Billable `UBUNTU.total_ms` (representative run) | **0** | `.../runs/<id>/timing` |
| `run_duration_ms` | **3000** | same |
| Job step count | **0** | `.../runs/<id>/jobs` |
| Log archive | **empty zip (22 bytes)** | `.../runs/<id>/logs` |

The empty log archive is the decisive artifact: GitHub produced a run record, a job
record and a failure conclusion, but **never executed a single step**. There is no
log to read because nothing ran.

## Positive test — required by the task, and it fired

T-014-003's positive test is: *"If `RUNNER_DEAD`, a trivially-passing workflow must
also fail — prove it."*

A workflow whose only step is `echo "runner-is-alive"; exit 0` was pushed on branch
`ci/runner-liveness-probe`:

- Run **35523809702** — job `trivially-passing` — **conclusion: failure**
- `started_at` 16:47:25Z → `completed_at` 16:47:27Z (**2 seconds**)
- **steps: []** (0 steps)
- billable `total_ms`: **0**

A workflow that cannot fail on its own merits failed without executing. The cause is
infrastructure, not code. The probe workflow was deleted after the measurement.

## Negative control — "everything fails identically"

On the same SHA and the same second, `Build smoke + bundle budget + deep-link E2E`
(run `35523809672`) failed in **4 seconds**. A real end-to-end suite failing in four
seconds with zero executed steps is the same signature. One shared cause, not 100+
bugs.

## Escalation — OG-201

`RUNNER_DEAD` is an **owner action**, not an agent action. Candidate causes, in the
order worth checking:

1. **Actions billing / minutes exhausted** after the repository transfer.
2. **Runner permissions** revoked for the account or repository.
3. **Org/repo Actions disabled** in settings.

The fix is in the GitHub account's billing and Actions settings. No workflow file
change can repair it, and no agent should attempt to "fix" the workflows to make them
appear green.

## What this means for the rest of Spec 014

Per the task graph, the gates that depend on CI must be met **locally and honestly**
rather than by a green check:

| Gate | Substitute evidence | Class |
|---|---|---|
| focused tests | `npx vitest run <files>` | TESTED_LOCAL |
| typecheck | `npm run typecheck` | TESTED_LOCAL |
| build | `npm run build` | TESTED_LOCAL |
| real Postgres security | tests against a real Postgres instance | TESTED_LOCAL |
| deployed equality | `/version.json` build vs remote main | DEPLOYED_BROWSER |

CI-green is recorded as **BLOCKED(OG-201)**, never as passed.
