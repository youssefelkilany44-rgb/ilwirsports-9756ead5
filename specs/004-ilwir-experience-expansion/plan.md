# Implementation Plan: ILWIR Experience Expansion

**Feature**: `004-ilwir-experience-expansion` · **Created**: 2026-09-01
**Inputs**: `spec.md` (E1–E6, score taxonomy) · `research.md` · `scoring-audit.md` (S1–S10) ·
`xp-read-path-trace.md` (Q1–Q6)
**Status**: plan only. No code, no migration, no commit.

---

## 1. What the audits changed about this plan

The feature was briefed as an expansion across nine areas. Three audits reshaped it:

- **Most of the brief already exists** (`research.md` R1) — 300 routes, 116 admin.
- **One shipped surface is a lie** — club chat destroys every message (`research.md` R2).
- **The score systems are entangled at the storage layer**, and the entanglement leaks
  into store currency (`xp-read-path-trace.md` Q1).

So the plan is not nine workstreams. It is **eight structural moves plus one migration
batch**, and the largest is not a feature — it is untangling four scores that share two
tables.

---

## 2. The eight moves

| # | Move | Discharges | Depends on |
|---|---|---|---|
| 1 | **One ledger per score** | Taxonomy, S1, S5, S6 | S-Q6 |
| 2 | **Stop the leaks** | Q1, Q2, Q3 | Move 1 |
| 3 | **One honest surface** | FR-E01, FR-E02, FR-E03 | nothing — ship first |
| 4 | **One standings ordering** | T1, T2, T3 | nothing |
| 5 | **Automated season close with a staff gate** | E2, 6d, FR-E20 | Moves 1, 4 |
| 6 | **One team identity** | E3, FR-E30 | `001` M3 |
| 7 | **Delegated but bounded authority** | E6, FR-E10 | nothing |
| 8 | **Read before building** | FR-E60–E71, E4, E5 | nothing — start immediately |

**Move 3 ships first and alone.** It is the smallest change, the highest severity, and it
depends on nothing. Every day it waits is a day members lose messages.

**Move 8 starts immediately and runs in parallel throughout.** It is reading, not writing,
so it never collides with the others and it is the only source of truth for whether the
twelve mature areas actually work.

---

### Move 1 — One ledger per score

Four scores, four homes. Today two share one.

| Score | Home after this move |
|---|---|
| XP | `xp_events` — **unchanged, preserved in full** |
| Honours Points | **new** `honours_ledger` |
| Team League standings points | `league_standings` — **already correct**, untouched (S9) |
| Reward Points | `reward_points_ledger` — unchanged |

The Honours ledger copies the proven `reward_points_ledger` shape (S6) and adds the
competitive fields `xp_events` structurally cannot hold: season, division, tier, dispute
status, reversal reference, actor, reason.

**Non-negotiables carried from the audits:**

- The unique key is `(user_id, 'flex_match_result', ref_id)` — the same idempotency
  property `xp_events_dedupe_idx` already provides (S10). Retrying a confirmation must
  never double-award.
- Confirmation stays transactional. `flex_apply_confirmed_result` runs standings and
  Glicko-2 in the same transaction as the status flip (S1); the Honours write joins that
  transaction rather than replacing the pattern.
- **Historical `xp_events` rows are never renamed, deleted, or reinterpreted** (S8, owner
  decision S-Q2).
- `flex_honours` stays a valid `xp_reason` value. PostgreSQL cannot drop an enum value
  without a type rebuild (S-Q4), and the historical rows still reference it.

### Move 2 — Stop the leaks

Move 1 stops *new* contamination. It does not stop the existing kind, because the
historical rows remain by design. Three separate leaks, all required:

1. **`trg_xp_to_reward_points` must exclude `flex_honours`** — otherwise every historical
   and in-flight Honours row keeps minting store currency (Q1). This is the CRITICAL one.
2. **All seven aggregation reads must exclude `flex_honours`** (Q3): `use-my-total-xp.ts:29` ·
   `profile.functions.ts:92` · `leaderboards.functions.ts:434` ·
   `reputation-compute.server.ts:133` · `admin-users.functions.ts:63` ·
   `store-rewards.functions.ts:30` · `mcp/tools/get-my-progress.ts:17`.
3. **`get-my-progress.ts:17` selects a non-existent column** (`xp`, not `amount`) and
   swallows the error, reporting `xp_total: 0` for everyone (Q4). Fixed here, specified in `005`.

**The trap to avoid**: doing Move 1 without Move 2 leaves the leak running. Doing Move 2's
exclusions without Move 1's backfill *erases* every player's Honours. Neither is optional
and the order is fixed (S10).

### Move 3 — One honest surface

`clubs_.$clubId.room.tsx` loses its composer, Send button, "Live" badge, and
delivery-promising copy, and gains an honest unavailable state (E1). The announcements
half of the page keeps working — the route is not gated off.

Generalised as FR-E02: a static test asserts no submit-style control carries a `whileTap`
animation without a bound handler. That converts "somebody should have noticed" into a
failing test.

### Move 4 — One standings ordering

Tie-break order exists twice in TypeScript — the standings render and playoff seeding sort
independently (T1, `leagues.functions.ts:798-806`). One exported comparator, consumed by
both. Head-to-head is added as a fourth key (T2).

`recompute_league_standings` deletes and rebuilds destructively (T3), so a **snapshot** is
written before any movement is derived. Without it the approved automation has nothing to
show a player who disputes their relegation.

`recompute_league_standings` is granted to `authenticated` (T4). It recomputes from source
so results cannot be forged, but it contradicts Principle XIII and is an abuse surface.
Narrowed to staff and service role.

### Move 5 — Automated season close with a staff gate

The owner-approved pipeline (spec §6d) as one idempotent server-side workflow:

> verify confirmed results → reject unresolved disputes → validate tie-breakers →
> Honours → standings → promotion/relegation → playoff qualification → idempotent
> brackets → eligible ledger writes → **snapshot** → staff approval → publish → notify

Two properties decide whether this is safe:

- **Idempotent throughout.** `recompute_league_standings` already achieves this by full
  rebuild (S9) and playoff generation already has an `alreadyClosed` guard
  (`leagues.functions.ts:780-782`). The Honours write achieves it through its unique key.
- **Notification is last.** A notification is the one step that cannot be rolled back.
  It fires only after publication succeeds.

Staff controls are recovery, not the normal path: pause, inspect snapshot, correct source
data, reverse movement, regenerate playoffs, resend notifications — each requiring actor,
reason, timestamp, audit row, and before/after history.

### Move 6 — One team identity

A team gains a durable record — crest, name, location, captain, manager, roster, history,
statistics — and season registration becomes a **separate participation record** (E3).
Creation still runs through open-season registration, so no orphan teams exist and
`001` FR-118 holds. `/teams` and `/teams/:teamId` become reachable without a league.

Club affiliation comes from `001` migration M3, **written and unapplied**.

### Move 7 — Delegated but bounded authority

Co-hosts get: attendance, request approval, session updates, chat moderation, check-in,
permitted detail edits. Co-hosts never get: ownership transfer, deletion, refunds, payment
recipient changes, competition result changes, staff bypass (E6).

The boundary is enforced in **RLS and server functions**, not in the UI. A UI-only
restriction is not a permission.

### Move 8 — Read before building

Twelve mature areas (FR-E60–E71) are read end to end and classified
**VERIFIED / PARTIAL / BROKEN / MISSING / UNVERIFIED**, every claim citing `file:line`.
A flow not read is `UNVERIFIED`, never `VERIFIED`. **Grep density is not evidence** — that
rule exists because R2 and Q1 were both invisible to grep.

A defect found becomes its own requirement. It is not fixed inline, because an unplanned
fix inside an audit is how audits stop being trustworthy.

E4 (verification) and E5 (club history) are specified here: verification is staff-granted
only with no self-verify and no badge until the whole workflow exists; club history derives
only from verified ILWIR records, with manual stories clearly labelled and separate.

---

## 3. Migration batch — all owner-gated

None is applied by any agent. Files are written; the owner applies them.

| # | Migration | Purpose | Blocked on |
|---|---|---|---|
| N1 | `honours_ledger` + RLS + unique key | Move 1 | S-Q6 |
| N2 | Backfill `flex_honours` → `honours_ledger` | S10 step 2 | N1, and a row count |
| N3 | `trg_xp_to_reward_points` excludes `flex_honours` | Q1 | S-Q6 |
| N4 | `league_standings_snapshot` | T3, Move 5 | — |
| N5 | `recompute_league_standings` grant narrowed | T4 | — |
| N6 | `session_co_hosts` + RLS | Move 7 | E6 (answered) |
| N7 | `clubs.verified` + grant audit | Move 8 / E4 | E4 workflow design |
| N8 | Team identity record + season participation split | Move 6 | E3 (answered) |
| N9 | Club honours record | Move 8 / E5 | E5 (answered) |

Every new table gets an RLS policy **in the same migration** (Principle III).

---

## 4. Constitution check

| Principle | Status |
|---|---|
| I Git ≠ Live | Held — no claim of live without published-build confirmation |
| II One Pricing Formula | Not touched |
| III RLS is the boundary | Held — every N-migration carries policies |
| IV Verify with live evidence | Held — Move 8 requires reading, browser evidence named per FR |
| V Fail closed, no fabrication | **This feature exists to restore it** — Move 3 and Q4 |
| VI Owner-gated actions | Held — all nine migrations owner-applied |
| VIII Authority from the owning record | Held — Move 7 enforces in RLS |
| IX Shipped means reachable | **Restored by Move 3** |
| XIII Staff own official competition | Held — Move 5 staff gate, Move 4 grant narrowing |
| XV Honest completion reporting | Held — `UNVERIFIED` is a permitted verdict throughout |

No gate failures. Two standing risks are named in §5.

---

## 5. Risks

| # | Risk | Mitigation |
|---|---|---|
| R-A | **Move 2 without Move 1 erases player Honours; Move 1 without Move 2 leaves the leak.** The single most dangerous ordering in this plan | S10's seven steps, with reconciliation gates at 3 and 7. Neither step is optional |
| R-B | Row counts are **unknown** — no live database access. The backfill cannot be sized or reconciled from here | Owner runs a read-only count before N1 |
| R-C | Reward Points already minted from Honours are spent or spendable | **S-Q6 unanswered.** Blocks N3 |
| R-D | Move 8 may find defects large enough to be their own feature | Each becomes a requirement, not an inline fix |
| R-E | `flex_honours` enum value cannot be dropped without a type rebuild | It stays. Historical rows keep referencing it (S-Q4) |

---

## 6. NOT DONE

- **Nothing in this plan is implemented.** No migration file exists for N1–N9.
- `data-model.md`, `contracts/`, `quickstart.md`, `tasks.md` are not yet written.
- `specs/005-mcp-staff-operations/` does not exist; Q4's MCP defect has no home yet.
- **S-Q6 is unanswered and blocks N3**, which is the CRITICAL leak.
- **S-Q7** (the `GREATEST(1, …)` reward floor) and **S-Q8** (whether `flex_honours` should
  be hidden from displayed XP activity history) are open.
- No row counts, so N2's reconciliation is unsized (R-B).
- The 116 admin routes remain unaudited.
- No test written, no browser evidence gathered, no live database queried anywhere in this
  feature.
