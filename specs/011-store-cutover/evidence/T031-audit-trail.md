# T031 (spec 011) — audit trail coverage: WHAT+WHEN yes, WHO no

Date: 2026-09-05. Lane A3. Read-only (counts only, no row contents).

## Counts (`store_audit_log`, admin test token)

- total rows: **55**; with `action`: 55; with `created_at`: 55; with `entity`: 55.
- with `actor` set: **0**. With `actor IS NULL`: **55**.
- Code passes `actor: userId` at every insert site sampled, and reads select
  `actor` back (`store-admin.functions.ts`) — so the column is wired, but every
  stored row has it NULL. The context `userId` is evidently empty at write time
  on all 55 paths, or a single shared writer drops it.

## Verdict on T031 as written ("actor and timestamp")

**NOT MET as written**: timestamp yes, actor no — on 100% of rows. The trail
is not decorative (actions + entities + after-states persist), but it cannot
answer "who did it" for a single row. Proposed (for A2/owner, not applied here):
trace the shared audit writer's `userId` source; backfill is impossible (the
data was never captured) — fix forward only.

## Negative control status

NOT EXECUTED — it requires T029 (A2 operates every control once this round;
not done yet). When T029 runs, the control is: perform one change, find its
row, and now also assert `actor` is non-null — the current data predicts that
assertion would fail, which is exactly what makes it a good control.

Caveat (UNVERIFIED —): counts reflect admin-token RLS visibility.
