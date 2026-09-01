# Scoring Systems Audit — XP, Honours, Standings, Reward Points

**Created**: 2026-09-01 · Feature `004-ilwir-experience-expansion`
**Method**: source read of migrations and `src/lib/`, plus schema read of
`src/integrations/supabase/types.ts`. **No live database was queried.**
**Status**: audit only. No code, no migration, no rename, no deletion.

---

## S0 — Verdict summary

| Claim under audit | Verdict | Evidence |
|---|---|---|
| `flex_honours` is awarded through `award_xp()` into `xp_events` | **CONFIRMED — BROKEN** | S1 |
| The Flex scoring rule is win 5 / STB loss 3 / loss 0 / +1 per game won | **CONFIRMED — matches source exactly** | S2 |
| `owner_points` is a canonical metric | **REFUTED — the term does not exist anywhere** | S3 |
| Store-bought XP boosts multiply competitive Honours | **REFUTED at write AND read** | S4, `xp-read-path-trace.md` Q5 |
| Honours mint store Reward Points via trigger | **CONFIRMED — CRITICAL, found during the S-Q1 trace** | `xp-read-path-trace.md` Q1 |
| Team League has no scoring rule | **REFUTED — it exists and is sport-configurable** | S9 |
| Reward Points are already a separate system | **CONFIRMED — and it is the model to copy** | S6 |
| Tier coefficients (A/B/C/D/E) modify Honours | **NOT FOUND — no coefficient exists** | S7 |

---

## S1 — CONFIRMED: Honours Points are stored as XP events

`flex_honours` is not a separate ledger. It is **a value on the XP reason enum**, and
competitive results are written into `xp_events` by `award_xp()`.

**`supabase/migrations/20260824160000_flex_match_deuce_and_verify.sql`**

- `:60` — `ALTER TYPE public.xp_reason ADD VALUE IF NOT EXISTS 'flex_honours';`
- `:153` — comment: `-- Honours points (Win=5, Super-tie-break loss=3, Loss=0, Game bonus=1/game won).`
- `:155-162` — winner award:
  `PERFORM public.award_xp(v_winner_user, 5 + <game bonus>, 'flex_honours', 'flex_match_result', p_result_id, …)`
- `:163-172` — loser award:
  `PERFORM public.award_xp(v_loser_user, CASE WHEN v_stb_won_by_loser THEN 3 ELSE 0 END + <game bonus>, 'flex_honours', …)`

**`supabase/migrations/20260830233000_fix_flex_notification_deep_links.sql:128` and `:137`** —
the same two calls again. The conflation exists in **two** migrations, because the later
one redefines the function. Any remediation must address both, and the later definition
is the live one.

**`supabase/migrations/20260512084657_…sql:32-44`** — `award_xp` itself:

```
INSERT INTO public.xp_events(user_id, amount, reason, ref_type, ref_id, metadata)
VALUES (…) ON CONFLICT DO NOTHING;
```

It is a plain insert into the XP ledger. There is no branch, no separate destination, and
no concept of a competitive score.

### What actually breaks

1. **Honours inflate XP totals.** A confirmed league win writes 5+ into the same
   `xp_events.amount` column that drives levels, XP leaderboards, and reward unlocks.
2. **Club XP leaderboards are contaminated.**
   `src/lib/leaderboards.functions.ts:411` — *"Club XP standings — live aggregate from
   `xp_events` for club members."* A club with active Flex competitors out-ranks a club
   with active session hosts, on a board labelled XP.
3. **Corrections are unrepresentable.** `xp_events` columns are
   `amount, category, created_at, id, metadata, reason, ref_id, ref_type, user_id`.
   There is **no** reversal reference, no dispute status, no actor, no season, no
   division, no idempotency key of its own. A disputed result that must be reversed has
   nowhere to record the reversal.

### What already works and must be preserved

- **Idempotency exists** — `:154` records dedupe per `(user, reason, ref_type, ref_id)`
  via `xp_events_dedupe_idx`, reinforced by `ON CONFLICT DO NOTHING`. Retrying a
  confirmation cannot double-award. Any new ledger must keep this property.
- **Confirmation is transactional** — `:143-146` records that the status flip fires
  `trg_flex_on_confirm_update`, running `flex_apply_confirmed_result` (standings +
  Glicko-2) in the same transaction, so ratings cannot diverge from confirmation truth.
  This is good design and must not be disturbed.

---

## S2 — CONFIRMED: the scoring rule matches the owner's figures exactly

Read from `20260824160000_…sql:153-172`:

| Outcome | Points | Source |
|---|---|---|
| Win | 5 | `:157` literal `5 +` |
| Super-tie-break loss | 3 | `:166` `CASE WHEN v_stb_won_by_loser THEN 3` |
| Normal loss | 0 | `:166` `ELSE 0` |
| Game bonus | 1 per game won | `:158-161`, `:167-170` — sums games won per side |

No invention was required. The owner's stated rule is the implemented rule.

---

## S3 — REFUTED: `owner_points` does not exist

`grep -rn "owner_points" src/ supabase/` returns **zero hits**. The term is not a
canonical metric, not a column, and not a function. It must not appear in any
specification, data model, or task. Recorded so the question is not reopened.

---

## S4 — REFUTED at write time: boosts do not multiply Honours

`award_xp` (`20260512084657_…sql:32-44`) performs a single unmodified `INSERT`. It does
not read `xp_boosts`, and it applies no multiplier. `xp_boosts` appears only in its own
table definition, indexes, grants and policies
(`20260708195642_…sql:17-39`) and in two reads in
`src/lib/store-boosts.functions.ts:26,66`.

**So a store-purchased XP boost cannot inflate a competitive Honours award at the moment
it is written.** This was the pay-to-win risk worth checking, and it is not present.

**Caveat CLOSED 2026-09-01.** The full read trace (`xp-read-path-trace.md` Q5) checked all
seven aggregation paths: **none applies a boost multiplier**. `xp_boosts` is referenced
only by its own table objects and two reads in `src/lib/store-boosts.functions.ts:26,66`.
A purchased boost cannot inflate a competitive score at write or at read.

**However**, the same trace found the leak running the other way: Honours **mint store
Reward Points** through `trg_xp_to_reward_points` (`xp-read-path-trace.md` Q1). Competition
pays the store, not the reverse.

---

## S5 — The separation that is missing

Four scores, one storage location for two of them:

| Score | Purpose | Storage today | Correct? |
|---|---|---|---|
| **XP** | Engagement and progression — sessions, hosting, MVP, sharing, streaks, momentum, levels | `xp_events` | Yes |
| **Honours Points** | Flex League competitive performance — ranking, divisions, seeding, awards | **`xp_events`, reason `flex_honours`** | **No — S1** |
| **Team League standings points** | Wins, draws, losses, tie-breakers, promotion, playoffs | `league_standings`, rebuilt by `recompute_league_standings` | **Yes — VERIFIED, S9.** Never touches `xp_events` |
| **Reward Points** | Store and reward currency | `reward_points_ledger`, `reward_points_balance` | Yes — S6 |

---

## S6 — The precedent to copy

Reward Points already do exactly what Honours Points should do. From `types.ts`:

```
reward_points_ledger = created_at, delta, id, metadata, ref_id, ref_type, source, user_id
reward_points_balance = …
```

A dedicated ledger with a signed `delta`, a `source`, and a `ref_type`/`ref_id` pair —
plus a separate balance projection. An Honours ledger should follow this shape and extend
it with the competitive fields `xp_events` lacks: season, division, tier, dispute status,
reversal reference, actor, and reason.

**This matters for scope**: the Honours ledger is not a novel design. It is an existing,
working pattern applied to a second metric.

---

## S7 — Tier coefficients: none exist

No tier multiplier or coefficient was found applied to Honours. The award at `:155-172`
is a flat rule with no tier term. `pickSmartDivision`
(`src/lib/flex-leagues.functions.ts:315`) assigns a division at registration and does not
scale points.

Per the owner's instruction, no coefficient is invented. **Tiers currently identify
division eligibility only.** Any tier coefficient is a new product rule that must be
specified before implementation, not inferred.

---

## S8 — Migration safety constraint

Existing `xp_events` rows with `reason = 'flex_honours'` are **real historical records of
real matches**. They must not be renamed, deleted, or reinterpreted in place.

Any remediation must:

- leave historical rows intact and readable;
- decide explicitly whether history is backfilled into the new Honours ledger or the
  ledger starts at a cutover date — and state which, visibly, to users;
- never double-count a match that exists in both stores;
- preserve the `(user, reason, ref_type, ref_id)` idempotency property.

**This is a data-migration design question, not a code question, and it is unanswered.**

---

## Open questions raised by this audit

| # | Question | Blocks |
|---|---|---|
| S-Q1 | Are XP boosts applied at aggregation time? If yes, purchased boosts scale competitive Honours today (S4 caveat) | Any XP or Honours work |
| S-Q2 | Backfill historical `flex_honours` rows into the new ledger, or cut over at a date? | Honours ledger migration |
| S-Q3 | Does Team League have a defined standings-points rule at all, or is it unspecified? | Team League scoring |
| S-Q4 | Should `flex_honours` remain a valid `xp_reason` value after cutover, or be retired? Enum values cannot be dropped in PostgreSQL without a type rebuild | Cutover design |
| S-Q5 | Does a confirmed league match also legitimately award participation XP, and if so how is double-award with `session_joined`/`session_attended` prevented? | Event design |

---

## NOT DONE

- **No live database queried.** Every claim is from a file.
- **S4's caveat is open** — boost application at aggregation time was not traced.
- **Team League scoring was not audited** (S-Q3). Only Flex was.
- Achievements, streaks, sharing, referrals, weekly momentum and missions were **not**
  read; they are named in the brief but this audit covered only the XP/Honours boundary.
- No MCP tool or staff route was audited — that is `specs/005-mcp-staff-operations/`,
  which does not yet exist.
- No test was written or run. No browser evidence was gathered.

---

## S9 — S-Q3 ANSWERED: Team League scoring exists and is correctly separated

**Verdict: NOT missing. Implemented, sport-configurable, and already independent of XP
and Honours.** The brief's fear that no rule exists is refuted. Flex rules were **not**
assumed — this was read directly.

### The rule, from source

`supabase/migrations/20260618005400_e6ddaa28-8ef6-4bbd-95d6-b9220581006e.sql`

- `:15-25` — per-sport defaults backfilled into `leagues.sport_config` (JSONB):

  | Sport | `scoring` | `win_pts` | `draw_pts` | `loss_pts` |
  |---|---|---|---|---|
  | futsal, football, soccer | `goals` | 3 | 1 | 0 |
  | basketball | `points` | **2** | 1 | 0 |
  | volleyball | `sets` | 3 | 1 | 0 |
  | everything else | `goals` | 3 | 1 | 0 |

- `:45-47` — `recompute_league_standings(_season_id)` reads that config with fallbacks
  `win_pts 3 · draw_pts 1 · loss_pts 0`.
- `:49-79` — deletes and rebuilds `league_standings` for the season from
  `league_fixtures`, counting only `status='played'` fixtures and `status='confirmed'`
  teams, tracking `played, won, drawn, lost, goals_for, goals_against, points`.
- `:83-90` — a trigger recomputes the season on any fixture change.

**Crucially it writes to `league_standings`, never to `xp_events`.** Team League standings
points are the one score of the four that is already stored correctly. Score system 3
needs **no** remediation.

### Strengths worth preserving

- **Idempotent by construction** — full `DELETE` then rebuild from source fixtures. Re-running
  cannot double-count. This is the property the automated season close needs.
- **Sport-configurable without a migration** — basketball's 2-point win is data, not code.
- Playoff generation has an `alreadyClosed` guard (`src/lib/leagues.functions.ts:780-782`).

### Gaps found

| # | Gap | Evidence | Severity |
|---|---|---|---|
| T1 | **Tie-breakers live in TypeScript, not the database**, and are duplicated — the standings table render and playoff seeding each sort independently | `src/lib/leagues.functions.ts:798-806`, comment at `:797` reads *"Same order the standings table renders: PTS → GD → GS"* | HIGH — two sources of truth for who qualifies |
| T2 | **No head-to-head tie-break.** Order is PTS → GD → GS only. Two teams level on all three are ordered arbitrarily by sort stability | same lines | MEDIUM |
| T3 | **No standings history or snapshot.** The rebuild is destructive; the previous table is gone. The owner's automated season close requires a calculation snapshot | `:49` `DELETE FROM public.league_standings WHERE season_id = _season_id` | HIGH — blocks the approved automation design |
| T4 | **`recompute_league_standings` is granted to `authenticated`** | `:81` `GRANT EXECUTE … TO authenticated, service_role` | MEDIUM — any signed-in user can trigger a season-wide recompute. It recomputes from source so results cannot be forged, but it contradicts "ILWIR staff own official competition" (Principle XIII) and is an abuse surface |
| T5 | **No promotion or relegation**, consistent with `research.md` R3 | no source found | Known |

### Team League standings rule — specified

Since the rule exists, this specification **adopts it** rather than inventing one, and
adds only what is missing:

- Win / draw / loss points: **from `leagues.sport_config`**, defaults 3 / 1 / 0, basketball 2 / 1 / 0.
- Ordering: **points → goal difference → goals scored → head-to-head → alphabetical**.
  Head-to-head is **new** (T2); the first three are existing behaviour.
- The ordering must live in **one** place and be consumed by both the standings render and
  playoff seeding (T1).
- Season close must write an immutable **snapshot** before any movement is derived (T3).
- Promotion and relegation are computed from the snapshot, then staff-approved (owner
  decision E2).

---

## S10 — S-Q2 cutover: backfill plan

Owner decision: backfill `flex_honours` into the new Honours ledger with a deterministic
key; preserve original `xp_events` rows as immutable audit history; after cutover all XP
totals and XP leaderboards exclude `flex_honours`, and Honours totals include each
migrated record exactly once.

### The deterministic key

`xp_events` already carries a unique index on `(user_id, reason, ref_type, ref_id)`
(`20260512084657_…sql:19-20`). For every `flex_honours` row, `ref_type` is
`'flex_match_result'` and `ref_id` is the result id (`20260824160000_…sql:161,170`).

So the natural migration key is **`(user_id, 'flex_match_result', ref_id)`**, carried into
the Honours ledger as its own unique constraint. That makes the backfill **idempotent**:
re-running it inserts nothing new, and it is impossible to migrate one match twice.

### Order of operations — each step safe to stop after

1. **Create the Honours ledger** with the unique key above. No reads switch yet.
2. **Backfill** every `flex_honours` row, carrying `user_id`, `amount`, `ref_id`,
   `created_at`, and `metadata.outcome`. Original rows untouched.
3. **Reconcile before switching any read.** Assert per user:
   `SUM(honours_ledger.amount) == SUM(xp_events.amount WHERE reason='flex_honours')`
   and row counts match exactly. A mismatch halts the cutover.
4. **Stop the double write** — `award_xp(..., 'flex_honours', ...)` is replaced by a write
   to the Honours ledger only.
5. **Exclude `flex_honours` from `trg_xp_to_reward_points`** so historical rows stop
   minting store currency (`xp-read-path-trace.md` Q1).
6. **Exclude `flex_honours` from all seven aggregation reads**
   (`xp-read-path-trace.md` Q3). Required *because* step 2 preserved the rows.
7. **Re-reconcile after cutover**: every user's XP total drops by exactly their
   `flex_honours` sum, and their Honours total equals that same figure. Publish the
   before/after table.

### Duplicate-proofing

- The unique key makes step 2 idempotent.
- Steps 4 and 2 must not overlap: while both stores are written, the reconciliation in
  step 3 is meaningless. **Step 4 immediately follows a passing step 3**, and step 2 must
  not run again after step 4.
- Step 6 without step 2 would *lose* a user's Honours; step 2 without step 6 would
  *double-count* it. **Both are required, in that order, and neither is optional.**

### What cannot be sized from here

Row counts. **No live database was queried**, so the number of `flex_honours` rows, the
users affected, and the Reward Points already minted from them are all **unknown**. The
owner must run a read-only count before step 1, and S-Q6 (what happens to already-minted
Reward Points) must be answered before step 5.
