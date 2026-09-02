# Phase 0 — Research: 007 Launch Readiness Programme

Every unknown that blocked planning, resolved by measurement rather than assumption.
Spec §1.2 already scanned what is built; this file resolves the *how* questions the
plan depends on.

---

## R1 — How many admin surfaces genuinely lack a guide? (blocks FR-001)

**Decision:** the plan does not assume a number. FR-001's first deliverable is a
generated, checked-in inventory; every subsequent guide task is created from it.

**Rationale:** three counting attempts disagreed. `progress.txt` says 105 registry
entries with 76 `not_started`. A scan of explicit `guideStatus:` assignments finds 37
`full_guide`, 1 `compact_only`, 1 `not_started`, 4 `intentionally_excluded`. A count of
`id:` fields returns 107, and `routePath:` returns 0 — so entries are not shaped the way
a naive scan assumes, and the registry's own coverage scanner is the only trustworthy
counter. `src/lib/admin-operations-registry.ts` is 3,647 lines and already contains a
scanner that filters `guideStatus === "not_started"`.

**Alternatives considered:** picking the scan number (rejected — three methods
disagreed, and a wrong number here creates or hides ~100 tasks); trusting `progress.txt`
(rejected — it is 19 days older than the repository and its other headline numbers are
provably stale).

**Consequence:** FR-001 is the only Area A task that can be scheduled in wave 1. Every
other guide task is blocked on its output.

---

## R2 — Is the admin guide backlog large enough to need batches? (blocks Area A shape)

**Decision:** no batches. Owner decision on 2026-09-03: reconcile first, then write a
guide only for a surface the reconciliation names.

**Rationale:** constitution principle 2 ("small store, not enterprise — would a single
owner-operator use this on phone?") and `progress.txt` §N ("no generic documentation
filler") both forbid producing ~100 guides speculatively. The measured evidence says the
majority already carry `full_guide`.

---

## R3 — What is the correct scope boundary against specs 001–006? (blocks every area)

**Decision:** spec §2.2 is the authority, and it names an owning spec for every excluded
area. Two boundaries needed explicit resolution:

- **§I4 checkout reward codes** — already implemented and closed in spec 006 as S-C12
  (`3dfce8329`, guests can redeem promo codes). Not re-opened here.
- **§G experience items** — spec 004 already ledgers 51 open rows. 007 takes only the
  XP-source truthfulness, MVP unification and identity-coverage items 004 does not name.

**Rationale:** duplicated ledger rows caused the "Store is 003" confusion earlier in this
programme. One owner per row, always.

---

## R4 — Which security items are real, and how are they proven? (blocks FR-032, FR-033)

**Decision:**

- **FR-032 is real and unimplemented.** `src/lib/auth-log.functions.ts:30` defines
  `logAuthEvent` as a plain `createServerFn` performing an insert. There is no throttle
  in the function. Approach: server-side throttle at the boundary, fail-safe for genuine
  users (a rate-limited user must still be able to authenticate; only the *logging* is
  shed).
- **FR-033 requires database enumeration, which is owner-gated.** The sweep must list
  every SECURITY DEFINER function with owner, `search_path` and grants. An agent can
  author the enumeration SQL and the expected-state assertions; only the owner can run it
  against production.

**Rationale:** constitution principle 4 (RLS intact, no `USING(true)`) and principle 9
(service role never in git). The Postgres codes to map are already standardised in this
programme: `42703` column missing, `42P01` relation missing, `22P02` failed cast,
`42501` RLS or grant denial.

**Alternatives considered:** rate-limiting client-side (rejected — trivially bypassed,
and the threat is abuse of the endpoint).

---

## R5 — Is the AI Companion server-backed? (blocks §J1 scope)

**Decision:** it is not. `ai_coach_snapshots` appears **only** in
`src/integrations/supabase/types.ts` — the table exists in the generated schema and no
application code reads or writes it. `ReminderCompanionCard.tsx` uses `localStorage`.
`progress.txt` §J1's "localStorage shell" description still holds, 19 days on.

**Consequence:** this is genuine build work, not verification. It is sequenced late
because it is additive and blocks nothing.

---

## R6 — How is "not cheap, not a maze" made testable? (blocks FR-038, SC-010)

**Decision:** convert the owner's quality bar into measured DOM assertions, not opinion:
horizontal overflow (`scrollWidth > clientWidth`), computed contrast against WCAG 2.1 AA,
focus order and full keyboard reachability, tap-target size at 375px, heading hierarchy
(no skipped levels, one `h1`), and an empty state that names a next action rather than
showing a bare "no results".

**Rationale:** constitution principle 6 fixes the a11y standard and the 375px width, and
principle 10 forbids a quality claim without evidence. The repository already has
`contrast-wcag-aa.test.ts` to build on, and this programme has already caught two real
low-contrast regressions (`text-pearl/40`, `text-pearl/30`) with it.

**Alternatives considered:** screenshot review alone (rejected — a screenshot cannot
express contrast ratios or focus order, and this programme has already had a
screenshot-based "verification" turn out to be a stale browser pane).

---

## R7 — What can actually be proven before deploy? (blocks every runtime requirement)

**Decision:** split every requirement into a source-provable half and a runtime-provable
half, and let only the first half proceed. Production serves `4733fd9e8`; `origin/main`
is far ahead. Constitution principle 1 is explicit: **GIT ≠ LIVE**, and every status must
state `in-main` versus `live`.

**Consequence:** the plan's wave 4 is entirely gated on the owner publishing from
Lovable. No task may claim a runtime status before then, and `tasks.md` must carry the
`in-main` / `live` distinction on every row that touches a user-visible surface.

---

## R8 — Which parts are safe to give a cheap fast model? (blocks lane assignment)

**Decision:** give agents the bounded, well-specified work — inventory generation,
guide authoring from a named template, coverage audits, state-matrix sweeps, i18n key
extraction. Keep for the coordinator: anything defining a security boundary, anything
resolving a count discrepancy, and any decision about what "done" means.

**Rationale:** measured across two convergence rounds in this programme. The agents
produced real volume and real fixes; both also produced a confident report whose central
claim did not survive reading the code — a function tested but never called, and a gate
reported green from a filtered run. Bounded work with a machine-checkable output is where
they perform; judgement about completeness is where they do not.

---

## Stale reference note

The constitution's own numbers have drifted: it cites `vitest --project unit (298/298)`
while the suite now runs **4,986 passing / 180 skipped / 0 failing**, and describes
TestSprite as "38 tests: 6 legacy + 32 new". Those figures are not used as gates by this
plan. The gate is the *command's exit code*, never a remembered count.
