# Interface Contracts: ILWIR Experience Expansion

**Created**: 2026-09-01 · Companion to `plan.md` and `data-model.md`
**Status**: commitments, not code. **Nothing here is implemented.**

Every contract below exists because the audits found the same failure twice: a rule
written in two places drifts, and a rule written in a comment is not enforced.

---

## C1 — `src/lib/scoring/xp-reasons.ts` (NEW, pure, no I/O)

The single definition of which `xp_events` reasons are XP and which are not.

```ts
/** Reasons that are NOT engagement XP and must be excluded from every XP aggregation. */
export const NON_XP_REASONS = ["flex_honours"] as const;

/** Chainable PostgREST filter. Apply to EVERY xp_events aggregation read. */
export function excludeNonXpReasons<T>(q: T): T;

/** For in-memory sums where the query already ran. */
export function isXpReason(reason: string): boolean;
```

| # | Guarantee | Requirement |
|---|---|---|
| 1 | `NON_XP_REASONS` is the **only** place `flex_honours` is named as non-XP | Q3 |
| 2 | Every one of the seven aggregation reads applies `excludeNonXpReasons` | Q3 |
| 3 | Pure — no fetch, no clock, no randomness | testability |
| 4 | Adding a future non-XP reason requires **one** edit here, not eight | drift |

**The seven call sites, from `xp-read-path-trace.md` Q3** — all must be updated, and a
test asserts none is missed:

`src/hooks/use-my-total-xp.ts:29` · `src/lib/profile.functions.ts:92` ·
`src/lib/leaderboards.functions.ts:434` · `src/lib/reputation-compute.server.ts:133` ·
`src/lib/admin-users.functions.ts:63` · `src/lib/store-rewards.functions.ts:30` ·
`src/lib/mcp/tools/get-my-progress.ts:17`

**Violation to test for**: any `.from("xp_events")` that sums `amount` without this filter.

---

## C2 — `src/lib/scoring/honours.ts` (NEW)

```ts
export type HonoursReason =
  | "flex_match_win" | "flex_match_stb_loss" | "flex_game_bonus" | "correction_reversal";

export function honoursForResult(input: {
  outcome: "win" | "stb_loss" | "loss";
  gamesWon: number;
}): { delta: number; reason: HonoursReason }[];
```

| # | Guarantee | Requirement |
|---|---|---|
| 1 | Win 5 · super-tie-break loss 3 · normal loss 0 · **+1 per game won** | S2 — the implemented rule, unchanged |
| 2 | **No tier term.** `tier` is recorded on the row, never multiplied | S7 |
| 3 | A correction is a **new negative row**, never an update or delete | data-model N1 |
| 4 | Writes go only through a `SECURITY DEFINER` function, keyed on `(user_id, ref_type, ref_id, reason)` | S10 idempotency |
| 5 | **Never calls `award_xp`.** That is the defect being removed | S1 |

**Do not re-derive the numbers.** They are read from
`supabase/migrations/20260824160000_flex_match_deuce_and_verify.sql:153-172`.

---

## C3 — `src/lib/leagues/standings-order.ts` (NEW, pure)

```ts
export const ORDERING_VERSION = "v1-pts-gd-gs-h2h";

export function compareStandings(
  a: StandingRow, b: StandingRow, h2h?: HeadToHeadIndex,
): number;
```

| # | Guarantee | Requirement |
|---|---|---|
| 1 | Order is **points → goal difference → goals scored → head-to-head → name** | S9, T2 |
| 2 | Used by **both** the standings render and playoff seeding | T1 |
| 3 | Deterministic — never relies on sort stability for ties | T2 |
| 4 | `ORDERING_VERSION` is stamped onto every snapshot | N4 |

**The duplication being removed**: `src/lib/leagues.functions.ts:798-806` sorts
PTS → GD → GS inline for playoff seeding, with a comment at `:797` claiming it matches the
standings table. Two independent sorts deciding who qualifies is one source of truth too
few.

**Not changed**: `recompute_league_standings` computes the *values*. This module orders
them. Do not move points arithmetic into TypeScript.

---

## C4 — Season close workflow (server-side, idempotent)

```ts
export async function closeSeason(input: {
  seasonId: string; actorId: string | null; dryRun: boolean;
}): Promise<SeasonCloseReport>;
```

Ordered stages, halting on first failure (spec §6d):

1. all required fixtures confirmed → 2. no unresolved disputes → 3. tie-breakers valid →
4. Honours → 5. standings → 6. promotion/relegation → 7. playoff qualification →
8. brackets → 9. ledger writes → 10. **snapshot** → 11. staff approval → 12. publish →
13. notify

| # | Guarantee | Requirement |
|---|---|---|
| 1 | Every stage idempotent. Re-running never double-awards or double-promotes | 6d |
| 2 | **Notification is last** and fires only after publication | 6d |
| 3 | `dryRun: true` performs every validation and writes nothing | staff safety |
| 4 | Movement is **staff-approved before final** | E2 |
| 5 | An unresolved dispute halts the run — it never publishes partially | 6d |
| 6 | A snapshot is written **before** movement is derived | T3 |

Existing idempotency to reuse, not reinvent: `recompute_league_standings` rebuilds by full
delete (S9); playoff generation has an `alreadyClosed` guard
(`src/lib/leagues.functions.ts:780-782`).

---

## C5 — `src/lib/sessions/co-host-authority.ts` (NEW, pure)

```ts
export const CO_HOST_ALLOWED = [
  "manage_attendance", "approve_requests", "post_updates",
  "moderate_chat", "check_in", "edit_permitted_details",
] as const;

export const CO_HOST_FORBIDDEN = [
  "transfer_ownership", "delete_session", "issue_refund",
  "change_payment_recipient", "alter_competition_result", "bypass_staff",
] as const;

export function coHostCan(action: string): boolean;
```

| # | Guarantee | Requirement |
|---|---|---|
| 1 | The two lists are disjoint and exhaustive — asserted by test | E6 |
| 2 | An unknown action returns **false** (fail closed) | Principle V |
| 3 | **RLS and server functions enforce this, not the UI.** This module keeps the UI honest; it is not the boundary | Principle III |
| 4 | A co-host cannot grant another co-host — `granted_by` must be the host | N6 |

---

## C6 — Club room honest state

No new module. A deletion contract.

| # | Guarantee | Requirement |
|---|---|---|
| 1 | No composer, no Send control, no "Live" badge on `/clubs/:id/room` | FR-E01 |
| 2 | No copy asserts message delivery | FR-E01 |
| 3 | Announcements and pinned announcement **keep working** — the route is not gated off | 2.2 |
| 4 | Repository-wide: no submit-style control has `whileTap` without a bound handler | FR-E02 |

---

## NOT DONE

- **No module in this document exists.** Every signature is a commitment.
- C4's `SeasonCloseReport` shape is undefined.
- C3's `HeadToHeadIndex` shape is undefined — head-to-head is new behaviour (T2) with no
  existing source.
- No RLS policy is written for any table backing these contracts.
- C2 cannot be finished until **S-Q6** is answered (already-minted Reward Points).
