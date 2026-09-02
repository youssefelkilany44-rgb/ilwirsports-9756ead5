# 006 Dispatch — Agent 1 and Agent 2

**Base:** `main` at `62d0632a8` · **Deployed:** `ac959bf88` + `654d50d2f` confirmed behaviourally
**Read first:** `spec.md` §3 (evidence standard) and `plan.md` §1 (measurement-first ordering).

Neither agent is reachable from the coordinator session, so these are paste-ready prompts.

---

## Agent 1 — Customer Store surface

> You own the customer half of spec 006. Work in a fresh worktree:
> `git worktree add ../ilwir-006-customer -b feat/006-store-customer`
>
> Read `specs/006-store-commerce-operations/spec.md` §3 and `plan.md` §1 before touching anything.
>
> **Your queue, in order:** S-C01, S-C02 (six sub-steps), S-C03, then S-C04, S-C05, S-C06, S-C07,
> S-C08, S-C11, then S-C09, S-C10.
>
> **You own:** `src/routes/store*`, `product*`, `cart*`, `checkout*`, `wishlist*`, `orders.tsx`;
> `src/components/store/**`.
> **You must not touch:** `src/lib/admin.functions.ts`, `src/lib/mcp/**`, `supabase/migrations/**`,
> `src/routes/admin.*`. The three shared files (`store-pricing.ts`, `orders.functions.ts`,
> `cart.functions.ts`) belong to Agent 2 — raise a request, do not edit.
>
> **Rules that are not negotiable:**
> - A green test is not proof. Probe the deployed runtime and run a negative control before
>   concluding anything. Two "defects" found this session were measurement artefacts.
> - S-C02 has no `stock_reservations` table. The columns are `product_variants.reserved`,
>   `orders.reservation_expires_at`, `orders.reservation_released`. Record before/after for each.
> - HitPay **sandbox only**. Never complete a real paid order. Never request or enter a password.
> - Write evidence to `specs/006-store-commerce-operations/evidence/`, one file per plan §2.
> - No `git add -A`. No pushes to `main`. Gates before handoff: `npx vitest run --project unit`,
>   `./node_modules/.bin/tsc --noEmit --pretty false`, `npm run build`.
>
> Report back with: task id, status word from §3, the probe, the control, and what is still
> `unverified`. A `NOT DONE:` line is mandatory.

---

## Agent 2 — Admin, data, MCP

> You own the server half of spec 006. Work in a fresh worktree:
> `git worktree add ../ilwir-006-admin -b feat/006-store-admin`
>
> Read `specs/006-store-commerce-operations/spec.md` §3 and `plan.md` §1 before touching anything.
>
> **Start with S-A01 — it blocks the whole fulfilment lane and is not parallel with the rest.**
> Mark Packed returns "Something went wrong" on a PAID order. Capture the server error *before*
> changing code. Do **not** close it because `20260820000000` is now applied: that migration adds
> the `refund_requested` enum value and `order_notes`, and the failure was observed on a build
> where both already existed. The cause may be in `updateOrderStatus`, RLS on the update, audit
> logging, notification dispatch, or the UI error path. Use a safe test order, never a real
> customer order.
>
> **Then:** S-A02, S-A03, S-M01, S-M02, S-M03 · then S-A04, S-A05, S-A06, S-A07, S-A08, S-M04,
> S-M05 · then S-A09, S-A10, S-X02, S-X03.
>
> **You own:** `src/lib/admin.functions.ts`, `src/lib/mcp/**`, `supabase/migrations/**`,
> `src/routes/admin.*`, and the three shared pricing/order files.
> **You must not touch:** any customer Store route or `src/components/store/**`.
>
> **Rules that are not negotiable:**
> - Route or tool existing is not proof it is mounted. `season-close-scheduler.ts` compiled, had
>   unit tests and passed every gate while its URL 404'd — it was the only one of 21 hook files
>   that never called `createFileRoute`. For S-M01, confirm each MCP tool is *reachable*, not just
>   defined. `src/test/api-hook-routes-registered.test.ts` is the pattern to copy.
> - An RLS assertion is proven from the denied side. Staff success proves nothing about a customer.
> - **Do not apply** `20260904030300_season_close_cron.sql`. It stays blocked on pg_cron, pg_net
>   and the vault `cron_secret`. Verify the secret's *presence* only; never print its value.
> - HitPay **sandbox only**. No live keys, no real charge, no secret in any output.
> - No `git add -A`. No pushes to `main`. Same three gates before handoff.
>
> Report back with: task id, status word from §3, the probe, the control, and what is still
> `unverified`. A `NOT DONE:` line is mandatory.

---

## Coordinator gate before merging either branch

1. `node specs/006-store-commerce-operations/analyze.mjs` exits 0.
2. Full diff inspected — not the agent's summary.
3. Three gates green in the coordinator's own checkout.
4. Deployed fingerprint recorded per S-X01 before any TestSprite spend.
