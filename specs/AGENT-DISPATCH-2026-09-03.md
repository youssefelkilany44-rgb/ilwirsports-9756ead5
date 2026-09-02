# Dispatch v2 — Agent 1 and Agent 2, 2026-09-03 (Gemini 3.8 Flash)

**Read before anything else:** `specs/ALL-SPECS-COORDINATION.md`, especially the
"Coordinator verification, 2026-09-03" section. It supersedes every earlier
handoff where they disagree.

**Base:** `feat/001-connected-competition-platform` @ `f4ab26dac` (= `origin/main`).
**Deployed production is `4733fd9e8` — seven commits behind.** Every browser
claim you make must name the SHA `/version.json` actually reported at that moment.

---

# PART 0 — SCAFFOLDING CONTRACT (both agents, read fully, do not skim)

You are running on Gemini 3.8 Flash. Frontier models carry reasoning in their
weights; you reach the same output quality by **moving that compute into
execution scaffolding** — fast tool loops, exact context, and machine-enforced
gates. Your speed is the advantage: you can afford three verification passes
where a slower model affords one. Use it. Skipping the scaffolding does not make
you faster, it makes you wrong faster.

**Load `/opus-5-intelligence` first and hold it for the whole session.** Read
`reference/03-behavior-core.md` in full — not skimmed. If your context is
compacted and the skill body is pruned, reload it before continuing. Do not
announce that you loaded it; demonstrate it.

## The five rules. These are gates, not advice.

**S1 — Grounding before generation.** Never guess an API, schema, column, path,
or type. `grep`/`view_file` the exact definition first. Three migrations in this
repo shipped referencing tables and columns that never existed; every gate stayed
green and the owner found each one by hand in the SQL editor. Your 1M context is
the counter to this: read the full type definitions, the DB schema, and an
existing implementation of the same pattern **before** writing a line. Load
`/search-first` for the read strategy.

**S2 — TDD, mandatory, no exceptions for "simple" changes.** Order is fixed:
1. Write the test, including edge cases — null, empty, concurrent, out-of-bounds,
   denied, offline, duplicate submit.
2. **Run it and paste the failure.** A test you never saw fail proves nothing;
   it may be asserting a state that was already true. This exact mistake shipped
   a literal "STEP NAN OF 11" to every guest past 4,826 passing tests.
3. Write the minimum code to pass.
4. Re-run to green.
Load `/tdd-workflow`, and `/ai-regression-testing` before touching an existing suite.

**S3 — Micro-task decomposition.** One file or one function per unit of work.
Do not attempt a sprawling multi-file refactor in one pass — that is the shape
that plays to weights you do not have. Pipeline it: small, sequential, each one
verified before the next begins. Load `/spec-implement` for the wave discipline.

**S4 — Pre-flight scratchpad, before any code or tool call.** Write out, explicitly:
- hidden assumptions;
- edge cases (nulls, network drop, concurrency, bounds, permissions, RTL, reload);
- the exact file diffs you intend;
- **the negative control that would prove you wrong.**
This is your reasoning budget made visible. Emitting code before this block is
the single largest source of Flash logic traps.

**S5 — Tri-gate verification. Never report "done" without pasted command output.**
- Gate 1: `npx vitest run --project unit` exits 0. (NOT bare `npx vitest run` —
  the storybook workspace hijacks it.)
- Gate 2: `./node_modules/.bin/tsc --noEmit --pretty false` exits 0.
- Gate 3: lint/console rule passes with 0 errors.
Load `/verification-loop`. "Should work now" is a banned phrase.

## Evidence law — this overrides any instinct to be agreeable

- **Every defect needs a negative control.** In one coordinator session, four
  investigations produced two wrong negatives that a control caught in under a
  minute. A finding without a control is not a finding, it is a guess.
- A green test is not proof. A compiled handler is not proof. A checked box is
  not proof. A migration file is not proof. A 200 response is not proof — probe a
  nonsense path and confirm it 404s before trusting the 200.
- **Browser evidence format, mandatory per claim:** URL · SHA from
  `/version.json` · role · viewport · action · expected · actual · DOM assertion.
  A screenshot may accompany a DOM measurement; it may never replace one.
- Report faithfully. `NOT DONE:` is mandatory in every report and must not be
  empty — real work has friction. Prefix anything unproven with `UNVERIFIED —`.

## Facts already proven — do not re-derive, do not contradict

| Fact | Consequence |
|---|---|
| Unit gate green: 508 files / 4,955 tests / 0 failures | If you see 5 failures in `build-version-emitter.test.ts`, **your shell lacks `bash`**. Do not "fix" them — they execute the real emitter script on purpose, which is the only reason an emitter bug was ever caught. |
| `tsc --noEmit` exit 0 | Any type error you see is yours. |
| 006 analyze gate exit 0: 40 open, 27 matrix rows, 0 proven | Re-run before every commit. |
| MCP: 68 files, **62** tools, 62 registrations; the 6 extra are `_`-prefixed helpers | Registration is COMPLETE. **Never register `_admin`, `_admin-audit`, `_mask`, `_prayer-context`, `_staff`, `_store-catalog-guard`** — they are modules, not tools. |
| All 381 routes mounted, guarded by `src/test/all-routes-mounted.test.ts` | Do not re-audit routes. |
| There is **no `stock_reservations` table** | The model is `product_variants.reserved` + `orders.reservation_expires_at` + `orders.reservation_released`. |

## Hard prohibitions

- HitPay stays **sandbox**. No live keys, no real charge, no secret in any output.
  Verify a secret's *presence* only, never its value.
- Never enter a password. Never print emails, names, IDs, coordinates, or
  row-level personal data.
- No `git add -A` — stage named paths only. No push to `main`. No production
  migration, cron setup, deploy, or catalog write from an agent worktree.
- No `git reset`, `checkout`, `restore`, `clean`, `stash`, or force-push.
- Do not delete or rewrite another agent's uncommitted work.

Cycle per wave: **CONVERGE → CLARIFY → PLAN → ANALYZE → IMPLEMENT → VERIFY → CONVERT.**
Report: `DID: / EVIDENCE: / NOT DONE: / NEXT:`.

---

# PACKET A — Agent 1: customer, club and Store-customer surface

    git worktree add ../ilwir-a1-customer -b feat/agent1-customer-lane

**Skills to load, in this order:** `/opus-5-intelligence` · `/spec-converge` ·
`/search-first` · `/tdd-workflow` · `/react-patterns` · `/react-testing` ·
`/better-interface` · `/better-ui` · `/better-accessibility` · `/frontend-a11y` ·
`/awwwards-ui` · `/click-path-audit` · `/browser-qa` · `/e2e-testing` ·
`/no-ai-slop` · `/verification-loop` · `/wrap-up`

You own everything a signed-out or ordinary signed-in person can see. A1–A8 need
no fixtures — do not wait.

**A1. The 11-step club creation journey.** Walk all eleven steps; one row per
step: control operated, server function hit, what persisted, what survived
reload, status word. Prove or disprove each with a control: the logo and banner
controls actually upload (they were `prompt()`-based and were changed to real
file inputs — **verify deployed behaviour, not the diff**); URL copy says
`ilwirsports.app` and never `ilwir.com`; image framing is not cropped at 375px;
the draft upload path satisfies the club-media RLS policy for a user who is not
yet the club owner. Write `evidence/club-creation.md`.

**A2. Every visible club tab.** Per tab: input → request → response →
persistence/audit effect → reload → denied state → empty state. "Admin tabs look
fake" is a hypothesis, not a finding — prove each contract, fix only what fails.
The Overview duplicate renderer and missing-club crash are fixed at
`f5f85e766`/`48ba89361` **but production is `4733fd9e8` and does not have them** —
re-prove against whatever SHA is live and say which.

**A3. Spec 001 D04, D05, D06, D08** plus remaining non-owner annotation debt.
T153–T155 are owner-gated: leave untouched.

**A4. Full guest Store journey (006 S-C01…S-C11).** `/store`, `/product/$slug`,
`/cart`, `/checkout`, `/checkout/guest`, `/checkout/success`, `/orders`,
`/wishlist/manage`. Prove quantity +/- and remove survive reload (S-C06); PDP
variant and size selection drives the cart line actually added (S-C07); the
wishlist heart toggles and persists (S-C05 — TestSprite reported it never
filling; that report is **unconfirmed**, establish it either way with a control).

**A5. The five-state matrix.** Every customer route × empty, loading, restricted,
failed, success. Most are never exercised, which is exactly where dead ends hide.
**Deliberately break each one** — bad slug, empty cart, no token, offline,
revoked session — rather than waiting to encounter it.

**A6. Mobile, RTL, accessibility.** 375px and RTL on every customer route.
Measure the DOM: `scrollWidth > clientWidth` for overflow, computed contrast,
focus order, tab reachability of every control. Run `contrast-wcag-aa.test.ts`.
Any new low-alpha class you introduce is a bug, not a style choice — this already
caught `text-pearl/40` in an earlier wave.

**A7. S-C11 error serialization.** `/wishlist/manage` no longer *renders* the zod
array, but the raw error still ships inside TanStack's hydration payload. Find
every route serializing error text into SSR HTML; propose a boundary-level
sanitizer. **Do not close S-C11 as harmless** — scoped fix plus before/after
probe with a control.

**A8. S-C04 discount messaging.** The cart says "Unlock 5-10% off, upgrade" while
a first-purchase buyer already receives 10%. Audit every render site across all 7
locales; produce concrete options. The copy decision is the owner's; the audit is not.

**You own:** `src/routes/store*`, `product*`, `cart*`, `checkout*` (customer),
`wishlist*`, `orders.tsx`, `clubs.*`; `src/components/store/**`,
`src/components/clubs/**`.
**You must not touch:** `src/lib/admin.functions.ts`, `src/lib/mcp/**`,
`supabase/migrations/**`, `src/routes/admin.*`. Shared pricing files
(`store-pricing.ts`, `orders.functions.ts`, `cart.functions.ts`) belong to
Agent 2 — record the conflict, do not edit.

---

# PACKET B — Agent 2: operations, admin, server and the MCP boundary

    git worktree add ../ilwir-a2-admin -b feat/agent2-admin-lane

**Skills to load, in this order:** `/opus-5-intelligence` · `/spec-converge` ·
`/search-first` · `/tdd-workflow` · `/backend-patterns` · `/postgres-patterns` ·
`/database-migrations` · `/mcp-server-patterns` · `/error-handling` ·
`/security-review` · `/security-scan` · `/ai-regression-testing` ·
`/production-audit` · `/verification-loop` · `/ponytail` · `/wrap-up`

**B1. S-A01 Mark Packed — first and alone. It blocks the whole fulfilment lane.**
Mark Packed returns "Something went wrong" on a PAID order. **Capture the server
error before changing one line of code.** Do not close it because migration
`20260820000000` is applied: it adds the `refund_requested` enum value and
`order_notes`, and the failure was observed on a build where both already
existed. The cause is in `updateOrderStatus`, RLS on the update, audit logging,
notification dispatch, or the UI error path — the captured error decides which.
Safe test order only, never a real customer order. Then prove
`paid → packed → shipped → delivered` with reload, `store_audit_log` row, and
customer notification per transition (S-A02).

**B2. Spec 003 — the whole untouched lane, 0 of 25 done, the largest open block
in the programme.** Own T003-001…T003-043 except anything needing owner
production SQL, a HitPay mode choice, or credentials. Groups: season dispatch and
readiness gating (001–005); tournament origin, progression, disputes (010–015);
cancellation, refunds, recovery (020–024); notifications, scheduler wiring, retry
(030–033); gates and evidence (040–043). T003-034 is owner-gated sandbox payment
and real-device work — leave it open and say so.

**B3. Spec 005 reconciliation — the answer is already proven, apply it.**
Registration is COMPLETE at 62. The defect is stale prose: `capability-matrix.md`
line 5, `plan.md` line 17, `spec.md` lines 12/51/85 all say "58"; the matrix total
of 62 is correct. Reconcile the text to 62, then add a guard test that fails if
(file count − `_`-prefixed helpers) ever diverges from the registration count.
Model it on `src/test/all-routes-mounted.test.ts` **including its controls** — it
fails if fewer than N entries parse, so it can never pass vacuously.
**Registering the six `_` helpers would be introducing a bug.** T032–T034 stay
owner-gated.

**B4. MCP boundary audit, 62 tools (006 S-M01…S-M05).** One row per tool:
registration, role gate, read/write boundary, input schema, idempotency, audit
logging, confirmation behaviour. **Reachability is proven by probing, the way the
season-close 404 was found — not by reading the definition.** Prove: every read
tool is read-only, with a negative control attempting a write through each
(S-M02); `publish-product-with-confirmation` and
`attach-product-media-with-confirmation` genuinely require confirmation rather
than merely being named for it (S-M03); no generic catalog-write tool and no
service-role escape is reachable by a non-staff user (S-M05).

**B5. Admin Store operations (S-A03…S-A08).** Payment review and DuitNow manual
confirm; shipping and tracking; cancel and refund-request; internal notes;
product lifecycle — draft, media, variant, collection, explicit publish, rollback
— each with its audit row. **For notes, prove the RLS assertion from the DENIED
side**: a customer must not read an internal note. Staff-side success proves
nothing about a customer's access. Map Postgres codes rather than guessing:
`42703` column missing, `42P01` relation missing, `22P02` failed cast, `42501`
RLS/grant denial.

**B6. Reservation surface (S-A07).** No admin UI exists for reservations, expiry
or low stock, so the system is invisible to the operator. Decide: build one, or
document the absence as an accepted gap. Model is `product_variants.reserved` +
`orders.reservation_expires_at` + `orders.reservation_released`.

**B7. Webhook idempotency in sandbox (S-X02).** Prove a duplicate HitPay event
does not double-apply, observed against the deployed build — not only in
`hitpay-idempotency.test.ts`. **Run the action twice and assert the second is a
no-op**; that is the only way this bug class surfaces.

**B8. Spec 004 server-side items not overlapping Agent 1:** T164a, T164b, and the
server half of E02/E03.

**You own:** `src/lib/admin.functions.ts`, `src/lib/mcp/**`,
`supabase/migrations/**`, `src/routes/admin.*`, and the three shared pricing/order files.
**You must not touch:** any customer Store route, `src/components/store/**`, or
`src/components/clubs/**`.
**Do not apply** `20260904030300_season_close_cron.sql` — blocked on pg_cron,
pg_net and the vault `cron_secret`. Presence check only; never print the value.

---

## Blocked on the owner — neither agent starts these

| Item | Blocked on |
|---|---|
| **Production deploy** | Owner publishes from Lovable. Production is `4733fd9e8`; main is `f4ab26dac`. `wrangler` here is unauthenticated and no agent may deploy. |
| S-X05 QA fixtures | Owner runs `supabase/verify/qa-fixtures-seed.sql`, then creates F3 tier accounts (credential work) |
| S-C12r guest promo runtime proof | F1 product + F4 codes |
| S-C13r welcome-discount proof, incl. once-per-user guard | A never-purchased account (F3) |
| S-C02 reservation lifecycle, 6 steps | F1 product |
| T003-034 sandbox payment / real device | Owner |
| 005 T032–T034 | Owner |
| Targeted TestSprite | All the above, plus TestSprite auth working, plus a human having walked the journey. Never localhost, never a dry run against an undeployed SHA. |

## Coordinator re-converge when both lanes return

1. `node specs/006-store-commerce-operations/analyze.mjs` exits 0.
2. **Full diff inspected — not the agent's summary.** Both agents are cheaper
   models; the report is a claim, the diff is the evidence.
3. Ownership boundary checked: no file appears in both lanes.
4. Gates re-run in the coordinator's own checkout, never trusted from a report.
5. Task rows reconciled against evidence, not commit size. Any row ticked without
   pasted acceptance evidence gets un-ticked.
6. Severity-ranked residual list published; every unproven owner or runtime item
   left explicitly open with the exact next SQL, credential, DNS or deploy action.
