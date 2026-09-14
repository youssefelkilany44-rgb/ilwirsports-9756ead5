# ENGINEERING QUALITY BAR — ILWIR SPORTS

Written 2026-09-14 during the release-commerce session, from measurements taken on
this repository — not from general principle. Every claim below has a number or a
`path:line` behind it.

---

## 1. The honest diagnosis

This codebase is **not** uniformly weak. It is **sharply bimodal**, and the two
halves fail for different reasons.

### What is genuinely senior-grade

The server-side truth layer is better than most commercial code I have read.

- `src/routes/api.public.webhooks.hitpay.ts` — dual HMAC paths (sorted-key payload
  digest **and** raw-body header digest), `timingSafeEqual` with a length pre-check,
  fail-closed on a missing salt, `401` before any write.
- The same handler is a worked example of **asymmetric idempotency**: the dedupe
  claim is taken before any write, but *released* whenever fulfilment did **not**
  succeed (`hitpay-idempotency.server.ts`). That asymmetry is subtle and correct —
  it stops double-fulfilment without stranding a failed order behind a permanent
  "duplicate ignored".
- Fulfilment is verified three ways — error, zero rows matched, **and** the
  resulting status actually being `paid` — before answering `200`. This is the fix
  for the historical silent-200 bug, and it is properly done.
- `src/lib/provider-amount-check.ts` is a strict, integer-only oracle that returns
  `absent` rather than guessing, and refuses to inherit the order's currency when
  the provider omits one.
- `resolveActiveMembershipTier` / `requireTier` **fail closed**: a membership read
  failure throws, and `resolveCommerceQuote` refuses to price the customer as Free
  (`QUOTE_MEMBERSHIP_UNAVAILABLE`). `MEMBERSHIP_UNAVAILABLE` is `{tier: null,
  ok: false}` — never a silent `free`.
- Inventory is latched and idempotent end to end: guarded `UPDATE ... WHERE
  (stock - reserved) >= qty` under a row lock, consume-on-paid gated on
  `OLD.status IS DISTINCT FROM 'paid'`, release-on-terminal latched by a BEFORE
  trigger, restock latched by `orders.stock_restored`.

**The team can clearly write this.** That matters, because it means the problem
below is not ability.

### Where it actually breaks

Two systemic gaps, both process-shaped.

**Gap 1 — quality control is bespoke, never generalised.**

Measured on this tree:

| Measurement | Value |
|---|---|
| Test files | 777 |
| Test cases (last full run) | 6,815 passing |
| Test files that read migration/SQL files | 93 |
| `toContain` / `toMatch` assertions | 4,163 |
| …of which assert on raw SQL/DDL text | 162 |

The repo already contains hand-written privilege assertions —
`public-catalogue-boundary.test.ts` checks `revoke all ... from anon,
authenticated`; `profiles-column-grants.test.ts` checks a revoked column. Those are
**correct**. But each one pins one object that somebody already thought about.
Nothing generalises.

That is precisely why a **P1 privilege hole shipped through a green 6,815-test
suite**: `public.restock_order_items(uuid)` is `SECURITY DEFINER` — it bypasses RLS
— was granted `EXECUTE` to `authenticated`, and its body contains no ownership and
no role check. Any logged-in member could call it with an arbitrary order id and
inflate sellable stock. Nobody wrote a guard for *that* function, because guards
here are written per-incident, after the fact.

A large share of the 162 SQL-text assertions do not test behaviour at all. They
assert that a file *contains a string*. That is a change-detector, not
verification, and it manufactures exactly the false confidence that let the P1
through. **A test that would pass if the migration were never applied is not a
test of the migration.**

**Gap 2 — the surface layer is where defects concentrate.**

The truth layer is excellent; the screens in front of it are where I found
concrete, customer-visible defects:

- Availability is computed as `stock > 0` (`store-badges.server.ts:201-207`) while
  the public view **deliberately withholds `reserved`**
  (`20260912100000_public_catalogue_boundary_reconcile.sql:163`). A fully-reserved
  variant therefore advertises as buyable, and the server's own reservation guard
  then refuses the add. The UI and the authority disagree by construction.
- Add-to-cart rejections were discarded at the call site, so the refusal above
  produced **no visible feedback at all** — a dead control.
- A wishlist page sums raw `stock` client-side and prints "N in stock".
- Grid cards compute a member price client-side rather than from the server quote.

The instinct that produces a correct `timingSafeEqual` should also produce a screen
that never lies. It currently does not, because the surface layer has no
equivalent of the invariants the server layer enjoys.

---

## 2. The rule to adopt

> **Write the invariant once, in a place that cannot be bypassed — then make the
> surface derive from it, never re-implement it.**

The team already does this well in Postgres (triggers, latches, `SECURITY DEFINER`
with checks). The failure mode is everywhere else: availability, pricing, and
privilege hygiene are re-derived ad hoc at each site.

Corollary for review: **a client must never recompute a number the server already
owns.** If it must, the server should expose the derived value.

### Worked example — availability (fixed this session)

The storefront decided "can a customer buy this?" with `(variant.stock ?? 0) > 0`
in **six independent places**. `stock` is on-hand quantity; the sellable quantity
is `stock - reserved`, because `reserved` is the hold another shopper's pending
order already took. The database knew this — `reserve_order_stock` refuses with
`where (stock - reserved) >= r.quantity` — so a fully-reserved variant advertised
as buyable and was then refused at the add. The UI and the authority disagreed
**by construction**, and no amount of testing either one alone would have found it.

The fix was not "read `reserved` in the browser". The public variant view
deliberately withholds `reserved` (operational column), and the storefront reads
through the public client, so it genuinely cannot see it. Adding `reserved` back
to a public contract to fix a display bug would have leaked inventory-operation
detail.

So: the server publishes the **derived** number (`available`), and every surface
reads it through one module (`src/lib/store-availability.ts`). Six call sites
became one owner.

**The deploy-order trap, and how it was defused.** `available` only exists once
the migration is applied — and PostgREST answers **400** for an unknown column on
the variant read, which is the read the *entire storefront* depends on. Shipping
the client half first would have been a total outage, not a missing number. So the
reader attempts the full projection and **retries without `available`** on a
missing-column error, falling back to `stock` — reproducing previous behaviour
exactly. The app is therefore correct **before and after** the migration, in either
deploy order, and the safety net is pinned by
`src/test/store-availability-boundary.test.ts` (14 assertions) so a future edit
cannot quietly remove it.

That is the general lesson: **when a change spans a schema migration and the code
that consumes it, make the code correct in both worlds rather than relying on
everyone deploying in the right order.**

---

## 3. Enforceable controls (in priority order)

### C1 — Privilege ratchet ✅ IMPLEMENTED THIS SESSION

`src/test/privilege-least-privilege-invariant.test.ts` + `privilege-exposure-baseline.json`.

Replays all 529 migrations in filename order to compute the final `EXECUTE` state
of every `SECURITY DEFINER` function, then fails when a function becomes newly
reachable by `anon`/`authenticated` without an explicit, reviewed baseline entry.
It also fails on **stale** entries, so the inventory cannot rot.

Deliberately deterministic. A first draft tried to infer "does this body have an
ownership check?" by pattern-matching and produced 27 false positives
(`get_my_phone`, `get_my_profile_sensitive_fields` legitimately filter on
`auth.uid()` in ways a regex cannot judge). **A guard that cries wolf gets switched
off**, so this one compares against an explicit list and makes a human decide.

Proven, not assumed:

| Run | Result |
|---|---|
| Baseline (current tree) | 9/9 pass |
| Negative control: new `SECURITY DEFINER` granted to `authenticated` | **FAIL**, names `nc_probe_fn` |
| Negative control: re-grant `restock_order_items` to `authenticated` | **FAIL**, names `restock_order_items` |
| Control removed | 9/9 pass |

The baseline freezes the status quo; it is **not** a claim that all 94 entries are
safe. It makes the existing debt an explicit, reviewable inventory instead of an
accident.

### C2 — A migration ledger

There is currently **no way to know what is applied in production.** Establishing
that cost hours of anonymous-key probing this session, and the result was still
incomplete (`20260912100000` is *partially* applied; `orders.paid_at` missing;
`league_standings_snapshot` absent).

Add `docs/ai/PRODUCTION_MIGRATION_LEDGER.md` with one row per migration
(`APPLIED` / `PARTIALLY_APPLIED` / `PENDING` / `SUPERSEDED` / `UNSAFE`) plus a probe
script that re-derives it. The probe method that works without service-role access:

- `200` → object exists and is publicly readable
- `401` → **object exists**, RLS/grant refuses (this is a positive existence proof)
- `400` → column rejected → column missing
- `404` → relation/RPC missing

### C3 — Stop counting SQL-text assertions as verification

They have documentation value; they have no verification value. Either move them
to a separate vitest project (`migration-shape`) so a green `unit` run means
behaviour, or rename them to say what they are. The test that must exist for every
migration is the one that **executes** the change and asserts the observable effect.

### C4 — Failure-path-first review for money, stock, and entitlement

For any path touching money, inventory, or entitlement, the reviewer must be shown
the **failure** test before the happy test. Every defect I found this session lived
on a failure path: silent webhook 200, swallowed add-to-cart rejection, a
membership read that could have meant "Free". The happy path was always green.

### C5 — Truth-state vocabulary for external integrations

Never collapse these:

`SOURCE_READY` · `DOMAIN_DNS_READY` · `REAL_SEND_PROVEN` · `NOT_CONFIGURED` · `UNKNOWN`

Applied this session: transactional email, FCM push and AdSense are all
**`SOURCE_READY`** — none is `REAL_SEND_PROVEN`, and no delivery evidence exists
anywhere in the repo. Concretely: `admin.email-health.tsx:256` claims
"Active — DKIM/SPF/MX issued, sending live", while `admin.email-domains.tsx:42`
admits its badge only reflects whether a send-log query returned rows. **The UI
claims more than the code can support.** That is the failure this vocabulary
prevents.

### C6 — One writer per worktree

`AGENTS.md` already says this. It was violated this session: I found
`src/components/store/useAddToCartFlow.ts` modified mid-session by an unattributable
actor — a half-wired change (a helper exported with zero callers, a union member
never produced). Unattributable edits are how a worktree becomes untrustworthy.
Either claim the file explicitly or work in a separate worktree.

### C7 — Ratchet files for known debt

Where a class of debt is too large to fix at once, check in a baseline file and
make the guard enforce "no worse". This converts an invisible problem into a
visible, shrinking number. C1 is the template.

---

## 4. What "done" looks like

Adopt the finishing bar already stated in `AGENTS.md` and make it mechanical:

- No customer ever reports an error.
- Every control does what its label says. **A button with no handler is a defect,
  not a placeholder.**
- Empty / loading / restricted / failed / success states exist for every surface.
- 375px is a first-class target.
- Green gates do not prove a screen. Open it and measure the DOM.

And the reporting rule that keeps all of the above honest: **`NOT DONE:` is
mandatory, and any unprovable claim is prefixed `UNVERIFIED —`.** A push is not a
deploy. A passing build is not a working feature. A `200` is not a sale.

---

## 5. Self-assessment

| Dimension | Score | Basis |
|---|---|---|
| Server-side correctness | 9/10 | Payment, inventory and membership truth layers are genuinely excellent |
| Surface-layer honesty | 4/10 | Reserved-blind availability, silent failures, client-side pricing |
| Test strategy | 5/10 | 6,815 green tests coexisted with a P1; ~162 assertions test text, not behaviour |
| Schema/deploy discipline | 3/10 | No migration ledger; production state discoverable only by probing |
| Security posture | 6/10 | Strong RLS/grants instinct, undermined by per-incident rather than systematic guards |

The ceiling here is not talent. It is **mechanism** — turning the invariants this
team already understands into guards that cannot be forgotten.
