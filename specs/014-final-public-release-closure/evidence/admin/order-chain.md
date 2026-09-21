Task: T-014-055 admin order chain paid -> delivered (SC-220) / T-014-056 refund truth (FR-227)
Evidence: REAL_DB (disposable postgres:16-alpine) + LIVE_DB denied-side
Date: 2026-09-21
Repo SHA: 6eeb45bf8
Deployed SHA: fe319cb6d2fb1fecb79c0934e267e4bca3785fb9  (GIT != LIVE — see Not done)

SKILLS: ilwir-admin-orders, postgres-patterns

## T-014-055 — the chain

### Why the task's stated blocker was stale

T-014-055 warns that `trg_orders_post_status_support` calls
`post_order_support_message` with no null guard, so any status write on a
**guest** order can die with Postgres 23502. Two migrations already close it,
and both are older than this task:

- `20260904030800_fix_guest_order_support_trigger.sql` — adds the
  `IF _user_id IS NULL THEN RETURN;` guard.
- `20260906030000_order_notification_cannot_reject_a_payment.sql` — wraps the
  call in `BEGIN ... EXCEPTION WHEN OTHERS`, so a broken notification can never
  abort the order write, **and** makes the support identity guard accept a
  transaction-local system flag instead of raising 42501 on the service path.

The task's "walk a member order first; walk a guest order only after the owner
applies it" instruction was therefore already satisfied. This was verified
rather than assumed — see the negative control below.

### Method

`evidence/admin/order-chain-probe.sql` runs on a disposable `postgres:16-alpine`
that mirrors the real shapes from migrations `20260519092927`, `20260519174227`,
`20260612150443`, `20260904030800` and `20260906030000`. Full output:
`evidence/admin/order-chain-probe-output.txt`.

### Result

```
member order final status = delivered | tracking = TRK-9
audit rows for the chain  = 3
support messages written  = 3
guest order survived, status = packed
guest support messages (must be 0) = 0
chain_audit_rows=3 member_status=delivered guest_status=packed guest_threads=0
```

Three hops, three audit rows, one support message per hop, tracking carried on
the shipped hop — the acceptance criteria, from data.

### Negative control (this is what makes the above mean something)

The same probe re-installs the **pre-fix** trigger body (no null guard, no
EXCEPTION wrapper) and repeats a guest status write:

```
NOTICE:  CONTROL OK: the old trigger REFUSED the guest write
         -> SQLSTATE 23502 (null value in column "user_id" of relation
            "support_threads" violates not-null constraint)
guest order after the OLD trigger (still paid = write was rolled back) = paid
```

The old code fails exactly as the task describes; the shipped code does not. A
check that cannot fail is not a check.

### Denied side, at the real boundary

`updateOrderStatus` (`src/lib/admin.functions.ts`) was added to
`scripts/probe-admin-denied-side-25.mjs` as a genuine `useServerFn` round trip.
An ordinary authenticated member receives:

```
200  573e69518e87  updateOrderStatus  refused
```

— the handler's own staff gate, not merely RLS hiding rows. The REST lane
(`orders UPDATE`) independently returns `200 + []` (no-op, RLS), which on its
own would have been a false pass.

### Unit level

`order-status-chain-audit-notify.test.ts` (8), `admin-order-lifecycle-mark-packed.test.ts` (2),
`packing-slip-and-carriers.test.ts` (21) — **31/31**.

## T-014-056 — refund truth: no work needed, defect already closed

The task states `getStaffOrderRefundStatus` "currently hardcodes `"unavailable"`,
so the admin cannot see refund truth." **That is no longer true.** The function
in `src/lib/staff-surfaces.functions.ts` now:

- gates on `isStaff` before any read (`Forbidden: staff only`);
- reads the canonical `refund_requests` ledger, latest row per order, and
  treats a missing row as "no refund requested";
- **fails closed as unknown** on a ledger read error — `state: "requested",
  isConfirmed: false`, message "Refund ledger unreadable; status unknown —
  reconcile before acting." — never as "no refund requested";
- delegates to `getRefundLifecycleState({ status, refundRequestStatus })`.

The route `src/routes/admin.orders.$id.tsx` already calls the real
`refundOrder` server function with an idempotency key
(`refund:${orderId}:full`) and emits the canonical GA4 refund that nets out the
original purchase.

So T-014-056's premise is stale and its stated defect does not reproduce. Its
**remaining** acceptance items (restock, packing slip, internal notes, receipt,
linked support thread exercised against a real order; customer read of an
internal note refused at RLS, live) are not closed by this record and stay
queued — they need a real order and, for the provider half, HitPay sandbox
credentials (OG-202).

## Not done

- T-014-055's `DEPLOYED_BROWSER` half: publish is owner-gated (OG-204). The
  deployed build `fe319cb6d` predates this work (`GIT != LIVE`).
- T-014-056's remaining controls: need a real order plus HitPay sandbox
  credentials (OG-202).
- The chain was walked on a disposable Postgres that mirrors the migrations,
  not against the production database. That is REAL_DB, not LIVE_DB; the
  production walk rides on publish.
