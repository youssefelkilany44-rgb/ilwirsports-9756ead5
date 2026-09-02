# Dispatch — Agent 1 and Agent 2, 2026-09-03

**Read before anything else:** `specs/ALL-SPECS-COORDINATION.md`, especially the
"Coordinator verification, 2026-09-03" section. It supersedes every earlier
handoff where they disagree.

**Base:** `feat/001-connected-competition-platform` @ `48ba89361` (pushed).
`origin/main` is `7c97b1467`. The branch is 2 ahead and **not deployed**.

## Facts already proven — do not re-derive, do not contradict

| Fact | Consequence for you |
|---|---|
| Unit gate is green: 508 files / 4,955 tests / 0 failures, exit 0 | If you see 5 failures in `build-version-emitter.test.ts`, your shell lacks `bash`. **Do not touch those tests.** |
| `tsc --noEmit --pretty false` exit 0 | Any type error you see is yours. |
| 006 analyze gate exit 0: 40 open, 27 matrix rows, 0 proven | Re-run it before every commit. |
| MCP: 68 files, **62** tools, 62 registrations; the 6 extra are `_`-prefixed helpers | Registration is COMPLETE. **Never register `_admin`, `_admin-audit`, `_mask`, `_prayer-context`, `_staff`, `_store-catalog-guard`.** |
| All 381 routes are mounted; `src/test/all-routes-mounted.test.ts` guards it | Do not re-audit routes. Build the MCP equivalent instead. |

## Standing rules — both lanes, non-negotiable

- **Every defect needs a negative control.** Four investigations this session,
  two produced wrong negatives that a control caught in under a minute. A
  finding with no control is not a finding.
- A green test is not proof. A compiled handler is not proof. A checked box is
  not proof. A migration file is not proof. Only a runtime probe with a control.
- HitPay stays **sandbox**. No live keys, no real charge, no secret in any
  output — not in logs, prompts, commits, or screenshots. Verify a secret's
  *presence* only.
- Never enter a password. Never print emails, names, IDs, coordinates, or
  row-level personal data.
- No `git add -A` — stage named paths only. No push to `main`. No production
  migration, cron setup, or catalog write from an agent worktree.
- No `git reset`, `checkout`, `restore`, `clean`, `stash`, or force-push.
- Gates before every handoff: `npx vitest run --project unit` (NOT bare
  `npx vitest run` — the storybook workspace hijacks it), then
  `./node_modules/.bin/tsc --noEmit --pretty false`.
- Cycle per wave: CONVERGE, CLARIFY, PLAN, ANALYZE, IMPLEMENT, VERIFY, CONVERT.
  Do not claim a phase from a broad scan.
- Every report ends with `DID: / EVIDENCE: / NOT DONE: / NEXT:`. A report with
  an empty NOT DONE is suspicious — real work has friction.
- **Browser evidence format, mandatory per claim:** URL, deployed SHA, role,
  viewport, action, expected, actual, DOM assertion or screenshot. A screenshot
  may accompany a DOM measurement; it may never replace one.

---

## PACKET A — Agent 1: customer, club and Store-customer surface

    git worktree add ../ilwir-a1-customer -b feat/agent1-customer-lane

You own everything a signed-out or ordinary signed-in person can see. Work top
to bottom. Do not wait for fixtures — A1 through A8 need none.

**A1. The 11-step club creation journey, end to end.** Walk all eleven steps and
record one row per step: control operated, server function hit, what persisted,
what survived reload, status word. Specifically prove or disprove, each with a
control: the logo and banner controls actually upload (they were `prompt()`-based
and were changed to real file inputs — verify the deployed behaviour, not the
diff); the URL copy says `ilwirsports.app` and never `ilwir.com`; image framing
is not cropped at 375px; the draft upload path satisfies the club-media RLS
policy for a user who is not yet the club owner. Write `evidence/club-creation.md`.

**A2. Every visible club tab.** For each tab: input, request, response,
persistence or audit effect, reload, denied state, empty state.
"Admin tabs look fake" is a hypothesis, not a finding — prove each contract and
fix only the ones that fail. The Overview duplicate renderer and the missing-club
crash are fixed at `f5f85e766` / `48ba89361` **but are not deployed**; re-prove
them against whatever SHA is actually live and state which SHA that was.

**A3. Spec 001 D04, D05, D06, D08** plus the remaining non-owner annotation
debt. Leave T153–T155 owner-gated and untouched.

**A4. Full guest Store journey (006 S-C01 through S-C11).** `/store`,
`/product/$slug`, `/cart`, `/checkout`, `/checkout/guest`, `/checkout/success`,
`/orders`, `/wishlist/manage`. One matrix row per surface. Prove quantity +/- and
remove survive reload (S-C06); PDP variant and size selection drives the cart
line actually added (S-C07); the wishlist heart toggles and persists (S-C05 —
TestSprite reported it never filling and that report is **unconfirmed**;
establish it either way, with a control).

**A5. The five-state matrix.** For every customer route: empty, loading,
restricted, failed, success. Most are never exercised, which is exactly where
dead ends hide. **Deliberately break each one** — bad slug, empty cart, no
token, offline, revoked session — rather than waiting to encounter it.

**A6. Mobile, RTL, accessibility.** 375px and RTL on every customer route.
Measure the DOM: `scrollWidth > clientWidth` for overflow, computed contrast,
focus order, tab reachability of every control. The repo has a WCAG AA contrast
gate (`contrast-wcag-aa.test.ts`) — run it. Any new low-alpha class you introduce
is a bug, not a style choice; this already caught `text-pearl/40` in an earlier
wave.

**A7. S-C11, error serialization.** `/wishlist/manage` no longer *renders* the
zod array, but the raw error still ships inside TanStack's hydration payload.
Find every route that serializes error text into SSR HTML and propose a
boundary-level sanitizer. **Do not close S-C11 as harmless** — a scoped fix plus
a before/after probe with a control is required.

**A8. S-C04 discount messaging.** The cart says "Unlock 5-10% off, upgrade"
while a first-purchase buyer already receives 10%. Audit every place each string
renders across all 7 locales and produce concrete options. The copy decision is
the owner's; the audit is not.

**You own:** `src/routes/store*`, `product*`, `cart*`, `checkout*` (customer),
`wishlist*`, `orders.tsx`, `clubs.*`; `src/components/store/**`,
`src/components/clubs/**`.
**You must not touch:** `src/lib/admin.functions.ts`, `src/lib/mcp/**`,
`supabase/migrations/**`, `src/routes/admin.*`. The shared pricing files
(`store-pricing.ts`, `orders.functions.ts`, `cart.functions.ts`) belong to
Agent 2 — record the conflict for the coordinator, do not edit.

---

## PACKET B — Agent 2: operations, admin, server and the MCP boundary

    git worktree add ../ilwir-a2-admin -b feat/agent2-admin-lane

**B1. S-A01 Mark Packed, first and alone — it blocks the whole fulfilment lane.**
Mark Packed returns "Something went wrong" on a PAID order. **Capture the server
error before changing one line of code.** Do not close it because migration
`20260820000000` is applied: that migration adds the `refund_requested` enum
value and `order_notes`, and the failure was observed on a build where both
already existed. The cause is in `updateOrderStatus`, RLS on the update, audit
logging, notification dispatch, or the UI error path — the captured error decides
which. Use a safe test order, never a real customer order. Then prove
`paid -> packed -> shipped -> delivered` with reload, `store_audit_log` row, and
customer notification per transition (S-A02).

**B2. Spec 003, the whole untouched lane — 0 of 25 done, the largest single
block of open work in the programme.** Own T003-001 through T003-043 except
anything needing owner production SQL, a HitPay mode choice, or credentials.
Group them: season dispatch and readiness gating (001–005); tournament origin,
progression and disputes (010–015); cancellation, refunds and recovery
(020–024); notifications, scheduler wiring and retry (030–033); gates and
evidence (040–043). T003-034 is owner-gated sandbox payment and real-device
work — leave it open and say so.

**B3. Spec 005 reconciliation — the answer is already proven, apply it.**
Registration is COMPLETE at 62. The defect is stale prose: `capability-matrix.md`
line 5, `plan.md` line 17, and `spec.md` lines 12/51/85 all say "58"; the matrix
total of 62 is correct. Reconcile the text to 62, then add a guard test that
fails if the file count minus `_`-prefixed helpers ever diverges from the
registration count — model it on `src/test/all-routes-mounted.test.ts`, including
its controls (it fails if fewer than N entries parse, so it can never pass
vacuously). **Registering the six `_` helper files would be introducing a bug.**
T032–T034 stay owner-gated unless the owner supplies proof.

**B4. Full MCP boundary audit, 62 tools (006 S-M01 through S-M05).** One row per
tool: registration, role gate, read/write boundary, input schema, idempotency,
audit logging, confirmation behaviour. **Reachability is proven the way the
season-close 404 was found — by probing, not by reading the definition.**
Specifically prove: every read tool is read-only, with a negative control
attempting a write through each (S-M02); `publish-product-with-confirmation` and
`attach-product-media-with-confirmation` genuinely require confirmation rather
than merely being named for it (S-M03); no generic catalog-write tool and no
service-role escape is reachable by a non-staff user (S-M05).

**B5. Admin Store operations (S-A03 through S-A08).** Payment review and DuitNow
manual confirm; shipping and tracking; cancel and refund-request; internal notes;
product lifecycle with draft, media, variant, collection, explicit publish and
rollback, each with its audit row. **For notes, the RLS assertion must be proven
from the DENIED side** — a customer must not read an internal note. Staff-side
success proves nothing about a customer's access. Map Postgres codes rather than
guessing: `42703` column missing, `42P01` relation missing, `22P02` failed cast,
`42501` RLS or grant denial.

**B6. Reservation surface (S-A07).** There is no admin UI for reservations,
expiry or low stock, so the reservation system is invisible to the operator.
Decide: build one, or document the absence as an accepted gap. The model is
`product_variants.reserved` + `orders.reservation_expires_at` +
`orders.reservation_released`. **There is no `stock_reservations` table** — an
earlier spec claimed one and was wrong.

**B7. Webhook idempotency in sandbox (S-X02).** Prove a duplicate HitPay event
does not double-apply, observed against the deployed build — not only in
`hitpay-idempotency.test.ts`. Run the action **twice** and assert the second is a
no-op; that is the only way this bug class surfaces.

**B8. Spec 004 server-side items that do not overlap Agent 1:** T164a, T164b,
and the server half of E02/E03.

**You own:** `src/lib/admin.functions.ts`, `src/lib/mcp/**`,
`supabase/migrations/**`, `src/routes/admin.*`, and the three shared pricing and
order files.
**You must not touch:** any customer Store route, `src/components/store/**`, or
`src/components/clubs/**`.
**Do not apply** `20260904030300_season_close_cron.sql` — still blocked on
pg_cron, pg_net and the vault `cron_secret`. Verify presence only; never print
the value.

---

## Blocked on the owner — neither agent starts these

| Item | Blocked on |
|---|---|
| S-X05 QA fixtures | Owner runs `supabase/verify/qa-fixtures-seed.sql`, then creates the F3 tier accounts (credential work) |
| S-C12r guest promo runtime proof | F1 product + F4 codes |
| S-C13r welcome-discount proof, incl. once-per-user guard | A never-purchased account (F3) |
| S-C02 reservation lifecycle, 6 steps | F1 product |
| T003-034 sandbox payment / real device | Owner |
| 005 T032–T034 | Owner |
| Targeted TestSprite | Everything above, plus TestSprite auth working, plus a human having walked the journey. Never localhost, never a dry run against a SHA that is not deployed. |

## Coordinator re-converge when both lanes return

1. `node specs/006-store-commerce-operations/analyze.mjs` exits 0.
2. **Full diff inspected — not the agent's summary.** Both agents are cheaper
   models; the report is a claim, the diff is the evidence.
3. Ownership boundary checked: no file appears in both lanes.
4. Gates re-run in the coordinator's own checkout, never trusted from a report.
5. Task rows reconciled against evidence, not commit size. Any row ticked
   without pasted acceptance evidence gets un-ticked.
6. Severity-ranked residual list published; every unproven owner or runtime item
   left explicitly open with the exact next SQL, credential, DNS or deploy action.
