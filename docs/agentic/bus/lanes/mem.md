<!-- source: phase-e/ad (2026-10-22_06:13) -->
claimed_by: none
heartbeat: -
# Lane MEM: status (only this lane writes here)

status: converged
tasks: 2/2 (T090, T091)
last_commit: 4cffc7e89
focused_tests: PASS — 022-mem-expiry.pglite 10/10; tsc --noEmit clean on the whole project.

## Closed

| Task | What changed | Commit |
|---|---|---|
| T090 | `reconcile_memberships(limit)` — expires rows whose paid period ended, then ends all but the highest unexpired tier per user and writes a `membership_billing_events` row per supersede. UPDATE only, `pg_try_advisory_xact_lock`, `FOR UPDATE SKIP LOCKED`, service-role only, daily cron behind a `pg_extension` guard. Migration `20261022093000_membership_expiry_supersede.sql`. | `4cffc7e89` |
| T091 | Self-audit + the read-only live list (below). No TODOs, no stale callers; the tier resolver was already correct and was not touched. | `4cffc7e89` |

## Live read-only inventory (2026-10-22, `SELECT` only — no write, no PII)

| user_id | active-now rows | stale active rows | total rows |
|---|---|---|---|
| `428c162c-…-a71fb6274410` (qa-admin) | 2 | 0 | 2 |
| `0f6d0391-…-c103480721ef` (qa-member) | 2 | 0 | 3 |
| `c4e67932-…-050992e5aaa7` (founder) | 1 | 1 | 2 |
| `627beb42-…-5ee28c15c2d7` | 0 | 1 | 1 |
| `2810a713-…-0fd13e954f0c` (e2e tester) | 0 | 1 | 1 |

**5 accounts, not 3.** Two hold two simultaneous active rows; three hold an `active` row
whose `period_end` has passed. The cleanup itself is OWNER (Phase C applies the migration,
then one call to `reconcile_memberships(5000)` fixes all five — it is idempotent).

## REQUESTS to other lanes

- none

## REQUESTS received (done?)

- none

## TIER PERK IDEAS (owner approves in Phase C)

- TIER PERK IDEA: expiry is correctness for every tier, not a perk. A tier-linked rule could be a
  **grace window**: Free lapses the moment `period_end` passes, Plus gets 3 days, Pro 7, Elite 14 —
  one column (`grace_days`) read by the same job. Proposal only, nothing built.
- TIER PERK IDEA: supersede order is already the paid ladder (Elite > Pro > Plus). A future perk could let
  Elite **keep both** an Elite and a Pro seat for a second family member. Not built.

## Blockers

- Migration `20261022093000_membership_expiry_supersede.sql` is **NOT applied** — Phase B never applies SQL.
- **OWNER QUESTION (Phase C):** `membership_status` has no `superseded` member, and Postgres forbids using a
  new enum value in the transaction that adds it. Superseded rows are therefore written as `expired` plus a
  `membership_superseded` billing event. Approve either (a) keep that, or (b) add the enum value in its own
  migration and switch the job to it.
- `git fetch origin main` fails in this shell (no credential helper), so the base SHA is UNVERIFIED against
  origin. Phase C must re-fetch.
