# S-Q1: Complete Trace of Every `xp_events` Read and Aggregation Path

**Created**: 2026-09-01 · Feature `004-ilwir-experience-expansion`
**Question**: does any XP boost, leaderboard query, reward calculation, or profile
calculation include `flex_honours`?
**Answer**: **Yes. All of them.** Plus one path nobody asked about that is worse.
**Method**: source read. No live database queried.

---

## Q0 — Verdict

| Path | Includes `flex_honours`? | Severity |
|---|---|---|
| XP → **Reward Points** conversion trigger | **YES — automatic, per row** | **CRITICAL** |
| Store reward unlock level | **YES** | **CRITICAL** |
| Reputation score | **YES** | HIGH |
| Profile XP total | **YES** | HIGH |
| Displayed total XP | **YES** | HIGH |
| Club XP standings | **YES** | HIGH |
| Admin XP total | **YES** | MEDIUM |
| MCP progress tool | **N/A — the tool is broken independently** | **HIGH, separate defect** |
| XP boost multiplier at write | **NO** | — (good) |
| XP boost multiplier at aggregation | **NO multiplier found in any read path** | — (good) |

**Not a single read path filters on `reason`.** Every aggregation sums `amount` for a
user with no exclusion. There is no mechanism anywhere that separates competitive Honours
from engagement XP, because as far as the storage layer is concerned they are the same
thing.

---

## Q1 — CRITICAL: Honours Points mint store currency automatically

This is the most serious finding in the whole audit, and it was not in the brief.

**`supabase/migrations/20260512203234_26493c8a-8092-4e08-96fd-1dbafd92eb00.sql:86-105`**

```sql
-- 10% reward points on each xp event
CREATE OR REPLACE FUNCTION public.xp_to_reward_points()
…
DECLARE _pts int;
BEGIN
  _pts := GREATEST(1, (NEW.amount * 10) / 100);
  IF NEW.amount > 0 THEN
    INSERT INTO public.reward_points_ledger(user_id, delta, source, ref_type, ref_id, metadata)
    VALUES (NEW.user_id, _pts, 'xp_event', NEW.ref_type, NEW.ref_id,
            jsonb_build_object('xp', NEW.amount, 'reason', NEW.reason));
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER trg_xp_to_reward_points
AFTER INSERT ON public.xp_events
FOR EACH ROW EXECUTE FUNCTION public.xp_to_reward_points();
```

**`FOR EACH ROW`, on every insert, with no `reason` filter.**

Because `flex_honours` is written into `xp_events` by `award_xp()`
(`scoring-audit.md` S1), **every confirmed Flex League win automatically inserts store
Reward Points.** A win worth 5 + game bonus mints `GREATEST(1, amount*10/100)` reward
points into `reward_points_ledger`, tagged `source: 'xp_event'`.

The owner's rule — *"Honours Points are not store currency and must not be redeemed into
XP"* — is violated today, automatically, by a database trigger, on every confirmed match.

The chain crosses **three of the four score systems in one hop**:

> confirmed Flex result → `award_xp()` → `xp_events` → `trg_xp_to_reward_points` → `reward_points_ledger`

Note also the `GREATEST(1, …)` floor: any positive award yields at least 1 reward point,
so a 0-point normal loss with a 1-game bonus still mints currency. That floor is a
separate design question, but it is not the defect here.

---

## Q2 — CRITICAL: competitive Honours unlock store products

**`src/lib/store-rewards.functions.ts:30`**

```ts
supabase.from("xp_events").select("amount").eq("user_id", userId),
```

No `reason` filter. The summed total is compared against product `unlock_level`
(`:31-37` selects `unlock_level` alongside the product fields). So **league performance
unlocks store merchandise**, and a competitive player reaches store tiers faster than an
equally engaged community host.

---

## Q3 — Every remaining aggregation, verbatim

Each was read at the cited line. **None has a `reason` filter.**

| # | Path | Line | Query |
|---|---|---|---|
| 1 | Displayed total XP | `src/hooks/use-my-total-xp.ts:29` | `.from("xp_events").select("amount").eq("user_id", userId).limit(50_000)` |
| 2 | Profile XP total | `src/lib/profile.functions.ts:92` | `.from("xp_events").select("amount").eq("user_id", userId).limit(50000)` |
| 3 | Club XP standings | `src/lib/leaderboards.functions.ts:434` | `.from("xp_events").select("user_id, amount").in("user_id", ids)` |
| 4 | Reputation score | `src/lib/reputation-compute.server.ts:133` | `.from("xp_events").select("amount").eq("user_id", userId).limit(50000)` |
| 5 | Admin XP total | `src/lib/admin-users.functions.ts:63` | `supabaseAdmin.from("xp_events").select("amount").eq("user_id", target)` |
| 6 | Store reward unlock | `src/lib/store-rewards.functions.ts:30` | see Q2 |
| 7 | MCP progress | `src/lib/mcp/tools/get-my-progress.ts:17` | see Q4 — broken |

`src/lib/leaderboards.functions.ts:411` documents path 3 in its own comment:
*"Club XP standings — live aggregate from `xp_events` for club members."* A club fielding
Flex competitors outranks a club fielding session hosts, on a board labelled XP.

### Additional readers, not aggregations

These read `xp_events` for history, detection or narrative rather than a total. They are
still contaminated by `flex_honours` rows appearing as XP activity, but they do not feed
a score: `src/lib/achievements.functions.ts:96` · `src/lib/admin/xp-audit.functions.ts:64,112,159,179,241` ·
`src/lib/host-ops.functions.ts:51,65,339` · `src/lib/locked-motivation.functions.ts:71` ·
`src/lib/personal-motivation.functions.ts:353` · `src/lib/player-insights.functions.ts:105` ·
`src/lib/player-share.functions.ts:460` · `src/lib/profile-full.functions.ts:76` ·
`src/lib/profile.functions.ts:249,986` · `src/lib/rewards-intelligence.functions.ts:164,181` ·
`src/hooks/use-level-up-detector.ts:38` ·
`src/routes/api/public/hooks/streak-maintenance.ts:113` ·
`src/routes/api/public/hooks/weekly-recap.ts:134`

Level calculation lives at `src/lib/player-identity.functions.ts:74`
(`levelFromTotalXp`) and `src/lib/rewards-intelligence.functions.ts:83`
(`totalXpForLevel`). Both are pure functions **over a total that already includes
Honours** — the defect is upstream, in the total, not in these.

---

## Q4 — HIGH, separate defect: the MCP progress tool is silently broken

**`src/lib/mcp/tools/get-my-progress.ts:17`**

```ts
sb.from("xp_events").select("xp").eq("user_id", userId).limit(2000),
```

**There is no `xp` column.** `xp_events` is
`amount, category, created_at, id, metadata, reason, ref_id, ref_type, user_id`
(`src/integrations/supabase/types.ts`). The column is `amount`.

The failure is then swallowed:

- `:15-16` destructures `{ data: xpRows }` and **discards the error object**.
- `:29` `const xpTotal = (xpRows ?? []).reduce((s, r) => s + (r.xp ?? 0), 0)` — on a
  PostgREST `42703`, `data` is `null`, so `xpTotal` is **0**.
- `:36-38` the tool then tells the user
  *"Join or host your first session to earn XP."*

**Every user, including one with thousands of XP, is reported as `xp_total: 0` and told
to join their first session.** No error surfaces. This is a Principle V violation
(fail closed, no fabrication) in an MCP tool, and it is independent of the Honours
question — it would be wrong even if the taxonomy were perfect.

It belongs in `specs/005-mcp-staff-operations/`.

---

## Q5 — The good news: boosts do not multiply anything

Checked and **not present**, at either end:

- **Write**: `award_xp` (`supabase/migrations/20260512084657_…sql:32-44`) is a plain
  `INSERT … ON CONFLICT DO NOTHING`. It never reads `xp_boosts` and applies no multiplier.
- **Read**: none of the seven aggregation paths in Q3 references `xp_boosts`, and no
  multiplier appears in any of them. `xp_boosts` is referenced only by its own table,
  indexes, grants and policies (`20260708195642_…sql:17-39`) and by two reads in
  `src/lib/store-boosts.functions.ts:26,66`.

**So a store-bought boost cannot inflate a competitive Honours award, at write or at
aggregation.** S-Q1's original worry — league standings purchasable through the store —
is refuted.

**But the store still profits from competition in the other direction**: Q1 shows
competition minting store currency. The leak runs competition → store, not store →
competition.

---

## Q6 — What the S-Q1 decision therefore requires

Owner decision: *Honours Points must never be multiplied by store-bought XP boosts or
affect XP totals.*

Satisfying that requires **four** changes, not one:

1. **Stop writing Honours into `xp_events`** — a dedicated Honours ledger (`scoring-audit.md` S6).
2. **Exclude `flex_honours` from `trg_xp_to_reward_points`** — otherwise historical and
   in-flight rows keep minting store currency (Q1).
3. **Exclude `flex_honours` from all seven aggregations** in Q3 — required during the
   cutover window even after (1), because historical rows remain in `xp_events` by
   S-Q2's preservation rule.
4. **Decide what happens to Reward Points already minted from Honours.** They are spent
   or spendable balances in `reward_points_ledger` tagged `source: 'xp_event'`. Clawing
   them back punishes users for a platform defect; leaving them is an accepted one-time
   cost. **This is a new open question — S-Q6 — and it is an owner decision.**

Point 3 is the one most likely to be missed: removing the write does **not** clean the
reads, because S-Q2 explicitly preserves historical rows as immutable audit history.

---

## New open questions raised by this trace

| # | Question | Blocks |
|---|---|---|
| **S-Q6** | What happens to Reward Points already minted from `flex_honours` rows — claw back, or accept as a one-time cost? | Cutover migration |
| **S-Q7** | Should the `GREATEST(1, …)` floor in `xp_to_reward_points` remain? It mints currency for a 1-point event | Reward economy |
| **S-Q8** | Do the non-aggregating readers in Q3 need `flex_honours` filtered out of displayed *activity history*, or is showing a match in an XP feed acceptable? | Display design |

---

## NOT DONE

- **No live database queried.** Row counts of affected `flex_honours` events and the
  Reward Points minted from them are **unknown** — S-Q2's reconciliation cannot be sized
  until the owner runs a count.
- Q4's failure mode is **inferred from PostgREST behaviour**, not observed. The tool was
  not invoked.
- The 15 non-aggregating readers were located, not individually read.
- Team League scoring is **not** covered here — that is S-Q3, still outstanding.
- No test was written or run. No browser evidence gathered.
