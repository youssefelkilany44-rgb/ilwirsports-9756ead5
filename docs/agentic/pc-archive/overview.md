# Overview — ILWIR SPORTS Release Convergence (Phase A + Phase B)

**Date:** 2026-09-15 · **Line:** `codex/commerce-kernel-convergence` @ `958dbd944`

## What was done

**Phase A (spec compiler).** Authored the full Spec Kit package
`specs/012-final-release-convergence/` in the release worktree
`D:\app\ilwirsports2\_codex_work\ilwir-final-0915`: spec (15 FRs, 12 stories, owner
gates OG-1..OG-7), plan, 56 tasks, two checklists, analysis. Analyze clean.

**Phase B (implementation).** Executed T001–T003 and the T006 baseline gates, corrected
four stale live-truth claims, and repaired two real invariant failures.

| Result | Evidence |
|---|---|
| Remote verified, no integration needed | `origin/main` `de22a85c` fully contained; branch tip = local HEAD; **0 behind / 106 ahead** |
| Checkpoints pushed (fast-forward, no force) | `87983ed01` → `4f3efaec2` → `958dbd944` → `5fd40c583` → `f66b05d12` |
| TypeScript | `npm run typecheck` exit 0 |
| Diff hygiene | `git diff --check` clean |
| Focused money + session packet | 39 files / **368 tests passed**, 0 failed |
| Join regression suite | **14/14** |
| Repaired invariant suites | **29/29** |
| **Full unit** | **792 passed / 17 skipped / 809 files — zero failures** |
| Flake isolation (T078) | root cause proven: fixtures wrote into the real specs tree and repo root; moved to `os.tmpdir()`, 17 scratch dirs removed |

## Key decisions and corrections

- **Four pointer claims were stale.** Restock least-privilege, `sessions.qr_token`
  revoke, `join_session` current-schema gender, and the guarded `left → rejoin` branch
  are **already applied in production**. The only remaining live P0 is the XP trigger
  awarding on `status='attended'` without `attended_at` (owner SQL, OG-1).
- **Method rule.** Repo migration filenames never appear in the applied-version history
  (Lovable applies under its own ids), so filenames are not proof of application —
  inspect the live object instead.
- **Two real defects repaired.** Three SECURITY DEFINER helpers were newly reachable by
  `authenticated` and unreviewed (two are RLS-policy helpers, one a user-scoped
  aggregate); baseline entries added with reasons, no grant widened. The
  private-approval assertion was repointed from the TS layer to the `join_session` RPC
  where the rule is actually enforced.
- **Two traps handled.** `typecheck`/`build` stamp `public/version.json` as
  `build: "unknown"` in this shell (restored, never committed — task T077). Tests that
  shell out to `git` failed on repo ownership (fixed via `safe.directory`).
- **Main was NOT merged.** The release gate list requires a green full unit, a green
  production build, migration contracts and browser journeys. Those are not met yet, so
  merging main would be an unfounded release claim.

## Follow-up

- T078: de-flake the two load-sensitive suites (they pass in isolation, 11/11).
- Remaining: money journey (T010–T015), live join matrix (T020/T021), XP SQL (T024),
  FCM/email (T030–T037), competition journeys (T040–T047), UX sweep (T060–T064),
  release gates (T070–T076).
- Owner gates: OG-1 (XP/attendance SQL), OG-2 (HitPay sandbox creds), OG-3 (device
  push), OG-4 (publish), OG-5 (live money — stays NO), OG-7 (TestSprite).
