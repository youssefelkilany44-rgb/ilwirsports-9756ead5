# Plan: 006 — Store & Commerce Operations

## 2026-09-06 Commerce Release Amendment

`commerce-kernel-release.md` defines the current scoped release. Its dependency
order schedules S-K01, S-K02, S-K03, S-K04, S-K05, S-K06, S-K07, S-K08, S-K09,
S-K10, S-K11 and S-K12. Earlier evidence snapshots below remain historical,
not current production proof.

**Base SHA:** `120fc6ae0` · **Deployed (behaviourally confirmed):** `ac959bf88` + `654d50d2f` present
**Stack:** TanStack Start + React 19 SSR · Supabase Postgres with RLS · Vite 7 · vitest · TestSprite CLI

This plan says *how* the §5 matrix gets filled in. It adds no product features. Every task in
`tasks.md` resolves to one of the five method sections below.

---

## 1. Why the method is measurement-first

The three incidents in `spec.md` §1 share one shape: **the artefact existed and the behaviour did
not.** A handler compiled but no route was generated. A JSON file was written but was unparseable.
A test suite asserted a DOM state that was actually present. In each case the source-level signal
was green and the runtime signal was the opposite.

So the ordering below is fixed and is not negotiable per task:

```
  read the code  ->  probe the deployed runtime  ->  run a negative control  ->  only then conclude
```

A control is mandatory because two of this session's five investigations produced a **wrong
negative** that a control caught within a minute: sitemaps "serving text/html" (an artefact of
`curl -I`; GET is correct), and a bundle "404ing" (the nonsense-path control returned 404 while the
real bundle returned 200). Report no defect without its control.

## 2. Evidence storage

```
specs/006-store-commerce-operations/evidence/
  guest-checkout.md        S-C01, S-C02
  member-checkout.md       S-C03
  admin-orders.md          S-A01..S-A06
  mcp-tools.md             S-M01..S-M05
  README.md                index: task -> file -> date -> SHA probed
```

Each entry records: task id, deployed fingerprint at the time, the exact probe, the raw result, the
control and its result, and the resulting status word from `spec.md` §3. Screenshots may accompany
a DOM measurement; they may never replace one.

## 3. Method per class of task

### 3.1 Database-effect proof (S-C02, S-A02..S-A06)

Read the before-value, perform the action in the UI as the stated role, read the after-value, then
reload the page and read the rendered value. Three reads, not one. For `S-C02` the columns are named
explicitly in `spec.md` §4.1 — record each one; do not summarise as "reservation worked".

Idempotency steps (`S-C02d`, `S-C02f`, `S-M04`) require the action **twice** and assert the second
is a no-op. That is the only way these bugs surface.

### 3.2 Route-existence proof (S-M01, and any new endpoint)

`createFileRoute` present in the source is necessary and **not** sufficient — the season-close hook
proved that a file can look correct and generate no route. Confirm the entry exists in
`src/routeTree.gen.ts`, then probe the deployed URL and compare against a sibling control that is
known to be mounted. `src/test/api-hook-routes-registered.test.ts` now guards the hooks directory;
S-M01 needs the equivalent for the MCP registry.

### 3.3 Authorization proof (S-A06, S-M02, S-M05)

An RLS assertion is proven only from the *other* side: sign in as the role that must be denied and
confirm denial. A staff-side success proves nothing about a customer's access. Map the Postgres
error codes rather than guessing: `42703` column missing, `42P01` relation missing, `22P02` failed
cast, `42501` RLS or grant denial.

### 3.4 Payment proof (S-C01, S-C03, S-X02)

**HitPay sandbox only.** No live keys, no real charge, no secret in any output. Drive to the sandbox
handoff and assert the order row, the reservation columns and the audit rows. A real paid order is
owner-gated and out of scope for every task here.

### 3.5 Third-party test results (S-X04)

TestSprite output is an input, not a verdict. Of six failures on 2026-09-02, two were disproven in
under a minute and one was a stale test expectation rather than a defect. Classify every result as
**reproduced** or **false positive** with the evidence, and report the two separately.

## 4. Sequencing

| Wave | Contents | Gate to the next wave |
|---|---|---|
| **W0** | S-A01 (Mark Packed root cause), S-X01 (deploy fingerprint), S-C12 and S-C13 (both implemented at HEAD), S-X05 (QA fixtures), S-X06 (route mount guard) | S-A01 has a captured server error — not necessarily a fix yet; fixtures exist so the runtime proofs below can run |
| **W1** | Agent 1: S-C12r, S-C13r, S-C01, S-C02, S-C03 · Agent 2: S-A02, S-A03, S-M01, S-M02, S-M03 | The customer money path and the MCP write boundary are both characterised |
| **W2** | Agent 1: S-C04, S-C05, S-C06, S-C07, S-C08, S-C11 · Agent 2: S-A04, S-A05, S-A06, S-A07, S-A08, S-M04, S-M05 | Every P0/P1 matrix row has a status word that is not `unverified` |
| **W3** | S-C09, S-C10, S-A09, S-A10, S-X02, S-X03 | — |
| **W3b** | S-C11f, S-C11g, S-M02a, S-X07 (convergence round 2) | Both lanes' residual findings closed |
| **W4** | S-X04 selective TestSprite, then converge | Only journeys a human already walked |

W0 is not parallel: S-A01 blocks the whole admin fulfilment lane, and its root cause may change
what W1's admin tasks need to prove.

## 5. Agent mechanics

Separate worktrees off `main`:

```
git worktree add ../ilwir-006-customer -b feat/006-store-customer
git worktree add ../ilwir-006-admin    -b feat/006-store-admin
```

- File ownership is the table at the top of `tasks.md`. The three shared files
  (`store-pricing.ts`, `orders.functions.ts`, `cart.functions.ts`) default to Agent 2; Agent 1
  raises a request rather than editing.
- No `git add -A`. Stage named paths only.
- No direct pushes to `main`. The coordinator merges after verifying the diff and running gates.
- Gates before any handoff: `npx vitest run --project unit` (not bare `npx vitest run`, which the
  storybook workspace hijacks), `./node_modules/.bin/tsc --noEmit --pretty false`, `npm run build`.

## 6. Risks

| Risk | Mitigation |
|---|---|
| An agent ticks a box from a green test | §3 forbids concluding without a runtime probe and control; the ledger requires pasted evidence |
| An agent reopens settled work | The PHASE-A "what is NOT wrong" list is restated in `tasks.md`; reopen only with proof |
| A defect is reported that is a measurement artefact | Control mandatory; two occurred already this session |
| Deploy state is misread | `/version.json` may say `unknown`; use the S-X01 fingerprints |
| Credentials creep into scope | HitPay stays sandbox; no agent enters a password; owner-gated items stay listed, never performed |

## 7. Out of scope for this plan

Applying the season-close cron migration (blocked on pg_cron, pg_net and the vault secret);
anything on the PHASE-A "what is NOT wrong" list; live payment; the marketplace backlog in
`spec.md` §7.

---

# Plan extension — 2026-09-04 (covers §9 clarifications, FR-044..FR-056)

Extends this plan; supersedes nothing above it. Phase 0 research is `research.md`.

## 8. Technical context

| | |
|---|---|
| Stack | TanStack Start + React 19 SSR, TanStack Router flat routes, TanStack Query, Vite 7, Nitro/Cloudflare, Tailwind, vitest, zod |
| Data | Supabase Postgres; **RLS is the security boundary**, `SECURITY DEFINER` RPCs for sanctioned projections |
| Payments | HitPay **sandbox only** + manual DuitNow. Live keys are not requested and not in scope |
| Existing HitPay surface | `hitpay-mode.ts`, `hitpay-idempotency.server.ts`, `hitpay-replay.functions.ts`, `hitpay-simulator.functions.ts`. **No refund code exists** — grep for `refund` across `src/lib/hitpay*.ts` returns zero, and the files exist, so the zero is real |
| Unknowns | **None remain.** R1–R5 in `research.md` resolve all of them |

## 9. Constitution check

| Principle | Bearing on this work | Gate |
|---|---|---|
| I — Git ≠ Live | Every §5 row and every new row names **in main** vs **live for customers**, and the SHA it was measured against | A row without a SHA is not evidence |
| II — One pricing formula | FR-052 forbids the membership upsell computing its own number. Cart, checkout, success screen and order history all read the same helper | A second pricing calculation anywhere is a hard fail |
| III — RLS + column grants | Refund is admin-only (FR-044) — enforced server-side, proven from the **denied side** with a non-admin session, not by hiding a button | A UI-only gate does not pass |
| IV — Live evidence, not green tests | SC-014 requires **four independent assertions** per refund: stock, notification, provider reference, commission reversal | Collapsing them into one claim is the failure this principle exists to stop |
| V — Fail closed, no fabrication | FR-053 (no unobtainable saving claimed), FR-056 (failed read ≠ empty). A refund without a provider reference is `UNVERIFIED`, never `refunded` (FR-047) | Rendering a broken read as "none yet" is a hard fail |
| VI — Owner-gated actions | Live keys, real payouts and any production migration stay with the owner | An agent may not cross this line under any framing |

**Post-design re-evaluation:** no violation requires justification. The rail adapter (R2) adds one
indirection, which is the minimum that "future payment terminals" makes necessary, not speculative
generality — three concrete rails exist or are named today.

## 10. Design — the refund rail

One server function, three adapters. Callers never learn which rail ran.

```
refundOrder({ orderId, amount?, idempotencyKey })
        │
        ├── resolve the order's payment rail from `payments`
        ├── check the idempotency ledger — a repeat key RETURNS THE FIRST RESULT, moves no money
        ├── dispatch ──► hitpay-online   (Refund API, sandbox)
        │                manual-duitnow  (records the operator's bank action; a peer, not a hack)
        │                hitpay-terminal (In-Person; not built, the seam exists)
        ├── persist the provider reference on `payments`   ← without it: UNVERIFIED, never refunded
        └── the four effects, each asserted independently:
               restock · notify buyer · payment status · commission reversal
```

The existing `updatePaymentStatus` already performs restock, reversal, audit and alert correctly.
**It is not rewritten.** `refundOrder` executes the money movement and then delegates to the
existing effects, so the sophisticated behaviour already shipped is reused rather than duplicated.

Reconciliation (FR-048) is a **read** that compares provider state to `payments` and *displays*
drift. It never writes a correction — an auto-correcting reconciler silently papers over exactly
the bug it exists to reveal.

## 11. Design — discount sequencing

| Surface | Renders | Forbidden |
|---|---|---|
| Cart, checkout | `max(welcome, member)` applied automatically, one sentence naming the winner and the saving | Any upgrade CTA. Any second discount line. Any stacking |
| Order success | Member-price comparison computed from the real order total, plus payback framing | A number not produced by the pricing helper |
| Order history | Cumulative saved / would-have-saved | A saving the customer could not have obtained |

No migration. No new pricing logic — the helper already exists and already has tests
(`member-checkout-discount.test.ts`, `cart-member-savings.test.ts`); this is a **presentation
change plus a deletion** of the competing cart CTA.

## 12. Design — the 25-route sweep and the 4,184-line route

**Sweep:** reuse the 009 W0 instrument unchanged — A genuinely empty · B broken read · C a control
that does not control · D demo presented as real. One row per route, each naming the deployed SHA
it was measured against. Output alongside the existing 009 inventory so all 116 admin routes finally
compare.

**Decomposition:** `admin.store.products.tsx` is **4,184 lines** against an 800 ceiling.
Method is strictly mechanical: extract components and hooks, change no behaviour, and require the
existing tests to pass **before and after with no edits to the tests**. A test that had to change is
evidence the decomposition changed behaviour, and the change is reverted rather than the test.

## 13. Sequencing

| Wave | Work | Depends on |
|---|---|---|
| **W1** | S-R01, S-R02, S-R03, S-R04, S-R05, S-R06: Sandbox credentials; `refundOrder` + adapter seam + idempotency ledger | — |
| **W2** | S-R07, S-R08, S-R09, S-R10, S-R11: HitPay online adapter; four assertions; duplicate-key control | W1 |
| **W3** | S-R12, S-R13, S-R14, S-R15: Reconciliation read + admin drift display | W2 |
| **W4** | S-C04, S-C05, S-C06, S-C07, S-C08, S-C09, S-C10, S-C11: Discount sequencing: cart deletion + success-screen upsell + history | — (parallel with W1–W3) |
| **W5** | S-P01, S-A01, S-A02, S-A07, S-C01, S-C02, S-C03: 25-route A/B/C/D sweep against one frozen SHA | a deployed build |
| **W6** | S-P02, S-M01: `admin.store.products.tsx` decomposition & MCP tool audit | W5 (so the sweep measures the route as it ships today) |
| **W7** | S-P03, S-P04, S-P05, S-P06: Empty/loading/restricted/failed/success across every store surface | W5 |
| **W8** | S-G01, S-G02, S-G03, S-G04, S-G05, S-G06, S-G07, S-G08, S-G09, S-G10, S-G11: Governance and constitution invariants | W1 |
| **W9** | S-U01, S-U02, S-U03, S-U04, S-U05, S-U06, S-U07: Operational unknowns and runtime audit repairs | W7 |

W5 is the only wave that **requires the owner to publish first**. Everything else proceeds now.

## 14. Lane ownership

| Lane | Owns | Never touches |
|---|---|---|
| **A1 customer** | `src/routes/cart.tsx`, `checkout*.tsx`, `orders.tsx`, `product.$slug.tsx`, `src/components/store/**` | `admin.*`, `src/lib/admin.functions.ts` |
| **A2 admin/server** | `src/lib/admin.functions.ts`, `src/lib/refund/**`, `src/routes/admin.orders*.tsx`, `src/routes/admin.store.*` | `src/routes/cart.tsx`, `checkout*` |
| **A3 verification** | `specs/006-*/evidence/**`, `scripts/**`, `src/test/**` | application source, except a test |

Rules that do not bend: name every staged file — **never `git add -A`**; no push to `main`; no
production migration or cron from a lane; no `reset`/`checkout`/`restore`/`clean`/`stash`/force-push;
no secret value in Git, SQL, a log, a prompt or a screenshot.

## 15. Risks

| Risk | Mitigation |
|---|---|
| The refund adapter is written against a stub and proves nothing | R1 establishes the sandbox mirrors live including refunds. A stubbed client is explicitly rejected — same regression class as replacing a real Postgres with a JS `Map` |
| Decomposition quietly changes behaviour | Tests must pass **unedited** before and after. An edited test is the tell |
| The sweep is stamped against two different builds | One frozen SHA for all 25 rows, as 009 T037 already requires for its 91 |
| "Refund worked" claimed from one assertion | SC-014 requires four, independently |
| Sandbox key leaks into evidence | Presence checks only. Never echo a value; fail closed when absent |
