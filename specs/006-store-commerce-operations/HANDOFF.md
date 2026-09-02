# 006 Dispatch — Agent 1 and Agent 2

**Base:** `main` at `5e7f93ae6` · **Read first:** `spec.md` §3 (evidence standard), `plan.md` §1 (method).

Neither agent is reachable from the coordinator session, so these are paste-ready prompts.

**Both packets are deliberately fixture-independent.** The QA fixtures (S-X05) are an owner action
still pending; nothing in Packet A or B blocks on them. The fixture-dependent proofs are listed
separately at the end and start only once the owner has seeded.

**Standing rules for both.** HitPay stays sandbox — no live keys, no real charge, no secret in any
output. Never enter a password. No `git add -A`. No pushes to `main`. Gates before any handoff:
`npx vitest run --project unit`, `./node_modules/.bin/tsc --noEmit --pretty false`, `npm run build`.
A `NOT DONE:` line is mandatory in every report.

**The evidence bar, restated because it is the whole point.** A green test is not proof. A compiled
handler is not proof. A checked box in an older spec is not proof. Every claim needs a runtime probe
*and* a negative control. This session has already produced two "defects" that were measurement
artefacts and one route that passed every gate while returning 404 in production.

---

## PACKET A — Agent 1: customer surface, end to end

> `git worktree add ../ilwir-006-customer -b feat/006-store-customer`
>
> You own the whole customer-facing Store surface. Work top to bottom; do not wait for fixtures.
>
> **A1. Full guest journey audit (biggest item, start here).** Walk every customer Store route on
> the deployed build as a signed-out visitor and fill in one row per surface in `spec.md` §5.1 —
> `/store`, `/product/$slug`, `/cart`, `/checkout`, `/checkout/guest`, `/checkout/success`,
> `/orders`, `/wishlist/manage`. For each: the control you operated, the server function it hit,
> what changed, what survived a full reload, and the status word from §3. Write to
> `evidence/guest-journey.md`.
>
> **A2. State matrix.** For every route above, capture all five of empty / loading / restricted /
> failed / success. Most are never exercised, so this is where dead ends hide. Deliberately break
> each one (bad slug, empty cart, no token, offline) rather than waiting to encounter it.
>
> **A3. Mobile, RTL and a11y sweep.** 375px and RTL on every customer Store route. Measure the DOM —
> `scrollWidth > clientWidth` for horizontal overflow, computed contrast, focus order, tab
> reachability of every control. Screenshots may accompany a measurement, never replace it. The repo
> has a WCAG AA contrast gate (`contrast-wcag-aa.test.ts`) — run it, and treat any new low-alpha
> class you introduce as a bug, not a style choice.
>
> **A4. Cart and PDP behaviour.** Prove quantity +/- and remove update totals and survive reload
> (S-C06); prove PDP variant and size selection drives the cart line actually added (S-C07); prove
> the wishlist heart toggles and persists (S-C05 — TestSprite reported it never filling, and that
> report is **unconfirmed**, so establish it either way with a control).
>
> **A5. Discount messaging (S-C04).** The cart shows "Unlock 5-10% off · upgrade" while a
> first-purchase buyer is already receiving 10%. Audit every place each string renders and produce
> the concrete options. The copy decision is the owner's; the audit is not.
>
> **A6. Error serialization (S-C11).** `/wishlist/manage` no longer renders the zod array, but the
> raw error still ships inside TanStack's hydration payload. Find every route that serializes error
> text into the SSR HTML, and propose a boundary-level sanitizer. **Do not close S-C11 as harmless**
> — a scoped fix plus a before/after probe with a control is required.
>
> **You own:** `src/routes/store*`, `product*`, `cart*`, `checkout*` (customer), `wishlist*`,
> `orders.tsx`; `src/components/store/**`.
> **You must not touch:** `src/lib/admin.functions.ts`, `src/lib/mcp/**`, `supabase/migrations/**`,
> `src/routes/admin.*`. Shared files (`store-pricing.ts`, `orders.functions.ts`,
> `cart.functions.ts`) belong to Agent 2 — request, do not edit.

---

## PACKET B — Agent 2: admin, data and the MCP write boundary

> `git worktree add ../ilwir-006-admin -b feat/006-store-admin`
>
> **B1. S-A01 first, alone — it blocks the whole fulfilment lane.** Mark Packed returns "Something
> went wrong" on a PAID order. **Capture the server error before changing a line of code.** Do not
> close it because migration `20260820000000` is now applied: that migration adds the
> `refund_requested` enum value and `order_notes`, and the failure was observed on a build where
> both already existed. The cause may be in `updateOrderStatus`, RLS on the update, audit logging,
> notification dispatch, or the UI error path — the captured error decides which. Use a safe test
> order, never a real customer order. Then prove the full `paid -> packed -> shipped -> delivered`
> chain with reload, `store_audit_log` row, and customer notification per transition (S-A02).
>
> **B2. Full MCP audit (biggest item — 25 store tools).** One row per tool against the §5.3
> contract: registration, role gate, read/write boundary, input schema, idempotency, audit logging,
> confirmation behaviour. **Registration is proven the way the season-close 404 was found — by
> confirming the tool is actually reachable, not by reading its definition.** `src/routes` now has a
> repo-wide mount guard (`all-routes-mounted.test.ts`); build the MCP-registry equivalent.
> Specifically prove: every read tool is read-only, with a negative control attempting a write
> through each (S-M02); `publish-product-with-confirmation` and
> `attach-product-media-with-confirmation` genuinely require confirmation rather than merely being
> named for it (S-M03); no generic catalog-write tool and no service-role escape is reachable by a
> non-staff user (S-M05).
>
> **B3. Admin order operations.** Payment review and DuitNow manual confirm (S-A03), shipping and
> tracking (S-A04), cancel and refund-request (S-A05), internal notes (S-A06). For notes, the RLS
> assertion must be proven **from the denied side** — a customer must not read an internal note.
> Staff-side success proves nothing.
>
> **B4. Reservation surface (S-A07).** There is no admin UI for reservations, expiry or low-stock,
> so the reservation system is invisible to the operator. Decide whether to build one or document
> the absence. The model is `product_variants.reserved` + `orders.reservation_expires_at` +
> `orders.reservation_released` — **there is no `stock_reservations` table.**
>
> **B5. Product lifecycle (S-A08).** Draft, media, variant, collection, explicit publish and
> rollback in `admin.store.products` / `admin.store.versions`, each with its audit row.
>
> **B6. Webhook idempotency in sandbox (S-X02).** Prove a duplicate HitPay event does not
> double-apply, observed against the deployed build — not only in `hitpay-idempotency.test.ts`.
>
> **You own:** `src/lib/admin.functions.ts`, `src/lib/mcp/**`, `supabase/migrations/**`,
> `src/routes/admin.*`, and the three shared pricing/order files.
> **You must not touch:** any customer Store route or `src/components/store/**`.
>
> **Do not apply** `20260904030300_season_close_cron.sql` — still blocked on pg_cron, pg_net and the
> vault `cron_secret`. Verify the secret's *presence* only; never print its value.

---

## Blocked on the owner (do not start)

| Task | Blocked on |
|---|---|
| S-X05 fixtures | Owner runs `supabase/verify/qa-fixtures-seed.sql`, then creates the F3 tier accounts (credential work) |
| S-C12r guest promo proof | F1 product + F4 codes |
| S-C13r welcome-discount proof | A never-purchased account (F3) |
| S-C02 reservation lifecycle | F1 product |
| Targeted TestSprite reruns (S-X04) | Everything above, plus a human having walked the journey |

## Coordinator gate before merging either branch

1. `node specs/006-store-commerce-operations/analyze.mjs` exits 0.
2. Full diff inspected — not the agent's summary.
3. Three gates green in the coordinator's own checkout.
4. Deployed fingerprint recorded per S-X01 before any TestSprite spend.

> **Note for whoever merges:** at the time of writing, `src/routes/clubs.$clubId.tsx` and
> `src/test/club-page-ui-contract.test.ts` carry uncommitted work from another agent (a D02
> follow-on deduplicating the Competitions renderer). Confirm that is settled before merging
> anything that touches the club page.
