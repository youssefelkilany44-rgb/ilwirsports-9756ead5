# T011 (spec 011) — paid orders with null or zero total: 0

Date: 2026-09-05. Lane A3. Method: read-only PostgREST counts with the admin
test token (`hermes-verify-t011.py`, limit=0, counts only — no rows read).

- `orders` where `status='paid'`: **2**
- of which `total_cents IS NULL`: **0**
- of which `total_cents = 0`: **0**

Verdict: `orders_recompute_totals` has not failed on the current data — every
money surface is dividing a real total. No change needed, nothing was changed.
Caveat (UNVERIFIED —): counts reflect admin-token RLS visibility; a
service-role recount could in principle differ. Re-run after any backfill.
