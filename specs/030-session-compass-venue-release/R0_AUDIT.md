# R0 verify-before-build audit — 2026-11-05

**Rule:** "Unchecked does not mean not done." A checkbox is ticked **only** when
there is BOTH a real commit naming the work AND a green focused test (or an
explicit `LIVE_DB_PROVEN` readback). A commit message, an HTTP 200, a DB row or
prose is never proof. A local result is never described as deployed.

**Command evidence:**
- `node scripts/build-task-ledger.mjs --check` → originally reported out of date
  (declared 364); regenerated → **Total open: 402**.
- Strict `^- \[ \]` count across `specs/*/tasks.md` = **396**. The generator also
  counts 6 indented / `*` bullets, hence 402. Both figures are recorded, not
  reconciled by hand-editing the generated file.
- `src/test/030-r0-audit.test.ts` 5/5 green locks the generated ledger, the
  028/029 evidence rows, Release A's two focused tests and the Phase D rows that
  must stay open.

## Method warning (important)

`git log --all --grep <ID>` is a **substring** match and produced false
positives: e.g. `T030` matched an unrelated chat commit (`976bf0e05`) and
`T040` matched a session/mobile commit (`f48fdbacc`). The audit therefore uses
a **whole-word** match over the full log plus the named focused test file. No row
was ticked from a loose `--grep` hit.

## Per-spec result

| Spec | Open rows | Closed by this audit | Left open — reason |
|---|---:|---:|---|
| 023-session-lineup-and-clarity | 0 | 0 | already complete (27/27) |
| 029-auth-session-reliability | 1 | 0 (T063/T064/T065 re-evidenced) | T014 needs the QA inbox + interactive Google/Apple consent; 14 of 26 matrix cases BLOCKED |
| 024-team-league-phase-a | 4 | 0 | Phase N polish, owner-gated M1–M4 apply and live proof |
| 025-store-future-proof | 7 | 0 | D01–D07 all explicitly "Phase D, live … BLOCKED (owner-gated)" |
| 026-owner-requests-1028 | 6 | 0 | T027 Mapbox owner-assist, T057 WhatsApp connector, T080 TikTok export, T101 migration apply, T048 Phase D — all owner-gated |
| 027-safe-release-convergence | 7 | 0 | Phase 7/8/10 convergence; C-T01…C-T05 need live browser / deployed SHA |
| 028-unified-commerce-sessions-release | 25 | 0 (R028-45/49/61 re-evidenced) | separate repairs or deployed-evidence-open rows: R028-13/15/16/17/23/28/29/40/42/43/44/46/47/48/50/51/52/53/54/55/56/57/58/59/60 |
| 030-session-compass-venue-release | 12 | 3 (T000, T001, T010 done in Release A) | T020/021/022/030/031/040/050/060/061/070/071/080 are this spec's active Phase B/C/D work |
| 022-launch-exit-control-and-growth | 158 | 0 | Phase C/D reconciliation and legacy waves, no last-3-days commit+test pair |
| 004-ilwir-experience-expansion | 55 | 0 | legacy Phase C/D |
| 006-store-commerce-operations | 30 | 0 | legacy Phase C/D |
| 012-final-release-convergence | 19 | 0 | legacy Phase C/D |
| 007-launch-readiness-programme | 11 | 0 | legacy / owner-gated |
| 020-release-journey-closure | 11 | 0 | Phase 5/6 = Phase D |
| 009-admin-operating-surface | 10 | 0 | legacy Phase D |
| tier-ranker | 10 | 0 | founder decision A/B unresolved; live render needs a deploy |
| 011-store-cutover | 8 | 0 | legacy Phase D |
| 001 / 018 / 005 / 003 / supabase-env-hotfix / 002 / 008 / 019 / club-page-rebuild | 24 | 0 | legacy or owner-gated, no last-3-days commit+test pair |

## Rows honestly closed in this session (3)

| Row | Proof class | Evidence |
|---|---|---|
| T000 (030 COORD) | LOCAL_TESTED | `git status`, `git worktree list`, `git log origin/main -1` → base `0188d3dfe`; four local evidence commits cherry-picked into `w-030-release`; untracked SWITCH_PROMPT preserved. |
| T001 (FR-030-001) | LOCAL_TESTED | commit `0188d3dfe`; RED 5 failed/5 passed → GREEN 11/11; 19 focused files 135 passed/1 skipped; `tsc --noEmit` clean; `030-feed-never-undefined.test.ts`. |
| T010 (FR-030-002) | LOCAL_TESTED | commit `0188d3dfe`; `030-position-removed.test.tsx` 4/4 + updated `squad-composition.test.ts` 16/16; live 375px session detail with no "YOUR POSITION". |
| T060 (this audit) | LOCAL_TESTED | `030-r0-audit.test.ts` 5/5; regenerated `TASK_LEDGER.generated.md`; `--check` passes; this report. |

## Re-evidenced (previously ticked, now with a proof class)

- 028 `R028-45`, `R028-49`, `R028-61` — evidence-ledger rows with
  LOCAL_TESTED / LIVE_DB_PROVEN; `2f6493083` (A-B-A guard) exists in `git log`.
- 029 `T063`, `T064`, `T065` — evidence-ledger rows added with explicit proof
  classes and the documented `build: unknown` caveat. Previously they were
  ticked with only prose in an "Open with exact reasons" section.

## Deliberately NOT ticked

- **029 T014** — no QA inbox, no interactive provider consent. BLOCKED, never a
  local pass.
- **028 Phase R rows** — their own text says "deployed journey evidence remains
  open", "final compiler remains open", or "owner: unassigned; source SHA: not
  implemented". Ticking them would be a false claim. Several are folded into
  Spec 030 tasks (R028-47/48/57/59 → T021/T022) and will only close on the
  030 evidence.
- **All Phase D / owner-gated / legacy rows** — no last-three-days commit plus a
  green focused test; 022/004/006/012 alone account for 262 rows.

## Pre-existing baseline defect found (carried into T050)

`src/test/022-se-sessions-filter-perf.test.tsx` expects `deriveMapMarkers` in
`src/routes/_tabs.sessions.tsx`; the string is absent in every worktree and the
test fails identically (1 failed / 22 passed) on the pristine published tree
`96e271861`. It is **not** caused by Release A. Phase B PERF lane T050 repairs
it rather than excluding it.

## Conclusion

**Zero open Phase B tasks are unaccounted for.** 023 is complete; 024–027 have
no open Phase B rows (all their open rows are Phase C/D or owner-gated); 029 has
one Phase D blocker (T014); 028's 25 open rows are either separate repairs or
deployed-evidence-open and are explicitly listed; 030's 12 open rows are the
active work of this spec. Nothing was ticked on prose, a substring `--grep`
match, an HTTP 200 or a DB row.
