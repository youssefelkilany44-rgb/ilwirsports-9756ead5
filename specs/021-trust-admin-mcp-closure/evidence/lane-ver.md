# Lane VER evidence — 2026-10-18 (Phase B, partial)

Characterization tests only. No `src/` non-test file was edited in this lane. A failing assertion is a defect for the named deferred spec and is recorded here, not fixed in 021.

## Tasks

| Task | State | Evidence |
|---|---|---|
| T060 sessions characterization | **open (partial)** | `src/test/021-ver-sessions-access.test.ts` 16/16 exit 0. Covers the access rules (`evaluateSessionAccess`), the private-access gate (`canJoinPrivateAccess`), invite lifecycle (`evaluateInviteState`, `canRedeemInvite`), discovery (`isDiscoverableVisibility`) and join-state copy (`getJoinStateCopy`). NOT COVERED: canonical join SQL, lifecycle, lock, capacity and waitlist, host math, private projections, QR trust, host action persistence, current-session share identity, recap reachability (PIP 03:S2.1–S2.4). |
| T061 clubs characterization | **open (partial)** | `src/test/021-ver-clubs-authority.test.ts` 11/11 exit 0. Covers the owner-from-owning-record rule (community only), failed reads as indeterminate, membership roles and the capability gates. OPEN: community versus directory presentation, the free default, fee tamper, the verification workflow, honours source, chat roles, CUJ-5 (PIP 04:C1.1–C1.6). |
| T062 flex characterization | **open (partial)** | `src/test/021-ver-flex-set-score.test.ts` 13/13 exit 0. Covers the set winner and tiebreak rules, the per-set and whole-report messages, the server-side winner check and display. OPEN: entry authority, QR presence and self-scan denial, disputes, the auto-confirm boundary, Honours idempotency, doubles identity, states, anti-grind and season history (PIP 05:F1.1–F1.7). OBSERVED, owner decision: `validateSet` accepts a standard set such as 7-2, which standard scoring cannot produce. Not changed in 021. |
| T063 team and tournaments characterization | **open (partial)** | `src/test/021-ver-team-roster.test.ts` 6/6 exit 0. Covers the per-sport roster bounds (inclusive), the general fallback and case-insensitive slugs. OBSERVED, owner decision: the fuzzy slug match means `beach-volleyball` takes the volleyball bounds. OPEN: captain transfer, the server quote boundary, capacity and withdrawal, public versus private roster, signed-sheet authority, standings, close paths, qualifier idempotency, queue RLS, tournament authority and the staff two-step (PIP 06:T1.1–T1.9). |
| T064 VER report | **open** | Depends on T060–T063. |

## Tests run (one vitest process at a time, `--maxWorkers=1`)

| File | Result | Exit |
|---|---|---|
| 021-ver-sessions-access | 16/16 | 0 |
| 021-ver-clubs-authority | 11/11 | 0 |

## Honest limits

- The sessions suite pins pure mirrors of the join rules. The authoritative gate is the `join_session` SQL function, which is not exercised here. The PIP asks for SQL-level evidence, so this suite is a partial mirror, not the full proof.
- No failing characterization assertion has been found so far. A defect would be recorded here, not fixed.

## Skills loaded (SKILLS TABLE)

| Skill | Invoked how | What it changed |
|---|---|---|
| speckit-implement | Skill tool | Procedure for the Phase B run |

Not loaded and therefore not claimed: testing-reality-checker, testing-evidence-collector, tdd-workflow, verification-loop (named by the VER rows).

## NEXT

1. T060 remainder: the SQL-level join, capacity and waitlist cases, with PGlite where a schema is reproducible.
2. T061, T062, T063 characterization suites.
3. T064 report mapping every FR-047 item to pass, fail-with-defect or blocked.
