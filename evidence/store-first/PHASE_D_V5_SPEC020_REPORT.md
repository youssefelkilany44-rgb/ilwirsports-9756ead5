# ILWIR SPORTS — Spec 020 Phase D5 preflight report

Date: 2026-10-15 (+08:00). Target: https://ilwirsports.app.
Execution: one controller, serial calls/tests, no subagents or full suite.

## Executive verdict

**HitPay LIVE: NO-GO. Do not enable LIVE.** Payment/provider readiness was not assessed. Sandbox-web acceptance is BLOCKED at preflight; no whole-app GO is issued.

The owner's current instruction explicitly permits a bounded repair if needed, then requires the full push guard, main push, republish request and STOP. That stop branch was triggered by an incoming removal of the preview-auth A-B-A guard. This report is a preflight/repair handoff, not completed T031–T036 acceptance.

## DID / source reconciliation

- Starting local HEAD: `8cd0eec92607c024be731f9bcaf6800ac445810d`, branch `fix/017-launch-blockers`.
- Freshly fetched main: `acbce9d8d30c4422a453a74a5803f1dbe456f0da`; local was 0 ahead / 5 behind.
- Inspected all five incoming commits and affected-file diffs. `08c60e854` removed revision tracking from `previewAuthStorage.ts`. Other incoming changes: Lovable configuration dependency and lockfile update, generated types/manifest/version/route registration, and a redundant Flex sets nullish-expression simplification. Retained these unrelated incoming changes; no migrations were removed or applied.
- Integrated via `git merge --ff-only origin/main`. Preserved pre-existing generated-file bytes, including local version.json, through a dedicated backup at `outputs/PHASE_D5_PRE_FF_GENERATED_BACKUP.json`. No reset, stash, force push, branch switch, or broad staging.
- Restored only the previous known-good A-B-A revision guard. Source content, normalized for CRLF/LF, now matches `8cd0eec92` for `previewAuthStorage.ts`, `server.ts` and `worker-request-context.server.ts`.
- C-RECEIPT remains request-local AsyncLocalStorage with bound `runtimeContext.waitUntil`; no receipt/server implementation changes were necessary.

## EVIDENCE / executed checks

| Check | Expected | Actual | Status / proof class |
|---|---|---|---|
| Fresh source graph | Fast-forward only | 0 ahead / 5 behind; fast-forward completed | PASS / SOURCE |
| Incoming A-B-A guard | Retain revision counter and stale-answer refusal | Incoming bot commit removed them | FAIL / SOURCE regression |
| Existing auth-ordering reproduction, before repair | All 5 tests pass | 3 failed, 2 passed; exit 1 | FAIL / LOCAL_TESTED |
| Restored guard + request-context focused tests | No failures | 2 files, 14 tests passed; exit 0 | PASS / LOCAL_TESTED |
| C-RECEIPT preservation | Retain request isolation and bound receiver | Source content matches previous known-good content; focused tests pass | PASS / SOURCE + LOCAL_TESTED |
| Full pre-push guard, no --build | PRE-PUSH GUARD: OK | Exit 0; remote containment, auth/SSR guards, 57 migrations, diff review, frozen lockfile, no-emit TypeScript, guard tests passed; no local build | PASS / LOCAL_TESTED |
| Published identity | version.json build equals freshly fetched origin/main | HTTP 200 but build is `unknown`; cannot bind deployment to `acbce9d8d` | BLOCKED / LIVE_IDENTITY_ONLY |

Live identity read at `2026-10-15T12:03:49.190565+00:00`:

```json
{
  "build": "unknown",
  "timestamp": 1792064367,
  "branch": "edit/edt-4de7bb34-e38e-4317-9045-4d9c7ff6a8e7",
  "repo_owner": null,
  "repo_name": null
}
```

A separate Python HTTP client received 403; curl received 200 with the above JSON. The identity verdict uses the actual curl response, not the rejected client's response. HTTP 200 is not deployment or journey proof. The underlying reason for the `unknown` build is UNVERIFIED; this repair does not alter version stamping or substitute a guessed SHA.

Local evidence: `outputs/PHASE_D5_ABA_RED.log`, `outputs/PHASE_D5_GUARDS_GREEN.log`, `outputs/PHASE_D5_PREFLIGHT.json`. Full guard console output was inspected directly. Existing tests use synthetic identity labels, not real account details.

## FAILED / defect detail

**D5-PREFLIGHT-01 — Important, preview-auth response-ordering regression (source proven).**

Reproduction: on fetched main run `src/test/preview-auth-storage-race.test.ts` using installed Vitest with one fork. A delayed get after logout resurrects the old identity; an old logout tombstone clears a newer login; an old set reply wins after A-B-A. All three existing cases fail without revision tracking and pass with the restored implementation. The custom production domain uses local storage outside framed preview hosts; no claim is made that this preview-specific race was reproduced on the production domain.

**D5-PREFLIGHT-02 — blocking evidence gap, published SHA unidentifiable.**

GET `/version.json` returns `build: unknown`, not the freshly fetched SHA. Under the owner's exact-SHA gate, changed-journey PASS cannot be awarded. Behavioural fingerprinting does not waive the owner's explicit matching requirement.

## BLOCKED / task and coverage disposition

| Task or gate | This attempt | Reason |
|---|---|---|
| T031 Step 0 | PARTIAL / BLOCKED | Source regression required repair and publication identity is unknown |
| Four critical routes x10 | NOT_RUN: 0/40 probes | Stop after repair; must measure against the corrected, identified publication |
| scripts/live-smoke.mjs | NOT_RUN | No matching-SHA acceptance candidate; not audited or executed this attempt |
| T032 A/B/C/H and original S1–S13/H1–H2 | BLOCKED / NOT_RUN | Republish and SHA gate first; role/fixture approvals not assessed |
| T033 D/E/F/G/P | BLOCKED / NOT_RUN | Membership/session/league/support journeys not executed |
| T034 I/N | BLOCKED / NOT_RUN | No 375px/RTL/a11y/receipt/suppression-log/provider checks executed |
| T035 owner paid/free PDF, member/guest | BLOCKED / NOT_RUN | Must use approved private fixture mapping after valid publication |
| T036 | PARTIAL handoff only | Report, root handoff, Phase E progress and execution log updated; acceptance remains open |

No live child journeys were executed or marked PASS. The original V4/V5 child denominator has not been imported into `cases.json` in this stopped attempt; no invented total or reduced replacement matrix is offered. Full case import, applicability assignments and counts remain mandatory before the next live execution. Existing ledgers were not rewritten.

Per-domain BROWSER GO, DB GO and PROVIDER GO are **NOT ASSESSED**. No payment health secrets, customer rows, suppression records or fixture tokens were read. No provider payment, live card entry, refund, mail send, account creation, session/result mutation, schema operation, suppression clearing, Publish or LIVE enablement occurred.

## NOT DONE

T031–T035 acceptance, complete case denominator, 40 probes, live-smoke, signed-in 375px flows, current DB/ACL/email suppression checks, exact-SHA off-machine build, sandbox provider reconciliation and final deployed readback remain unverified. Focused source tests and a guarded push cannot clear those gates. T036 must not be checked as fully complete.

## NEXT / T036 handoff

1. Push only the bounded guard repair and explicit evidence/handoff paths after the full guard; retain the installed pre-push hook. Record the exact remote repair SHA after push in `outputs/PHASE_D5_REPUBLISH_HANDOFF.md`.
2. Owner: Publish the exact repaired main SHA in Lovable and retain exact-SHA off-machine build evidence. Do not invoke Lovable's agent or enable HitPay LIVE.
3. Before the next D5 attempt, require `/version.json` to report that SHA. If still `unknown`, identity stamping remains a separate release blocker; do not silently bypass it.
4. Re-fetch and inspect any new bot commits, including the A-B-A and C-RECEIPT guards. Then import all original/new child cases and execute T031–T035 serially with approved existing QA profiles/fixtures. No passwords or cards entered by agents; sandbox only.
5. Owner should rotate any previously exposed passwords through the normal secure vault workflow; none were read, printed, or changed here.

## SKILLS TABLE

| Skill | Invoked how | Effect |
|---|---|---|
| wb-expert-test-results-analyst | Loaded requested skill and full persona | Separated source, local, deployed and provider evidence; no fabricated confidence score |
| webapp-testing | Loaded requested skill | Applied prerequisite-first execution; browser journeys deferred at failed gates |
| wb-plugin-superpowers-chrome | Loaded requested skill | Browser capability available as guidance; no browser actions needed before repair stop |
| browser-use | Loaded requested skill | No login/profile/card automation attempted at failed gate |
| recommend-connectors | Loaded skill | No connector action was required for the bounded local repair |
| systematic-debugging | Loaded skill | Incoming diff -> existing failing reproduction -> minimal known-good restoration -> passing tests |
| verification-before-completion | Loaded skill | Required fresh guard/test/remote evidence; source success never promoted to deployment GO |

Self-score: 8/10 for the bounded preflight/repair evidence and honest stop; no numerical score for unexecuted application quality. A confidence interval or predicted defect probability would be misleading for deterministic tests and an unexecuted live matrix.
