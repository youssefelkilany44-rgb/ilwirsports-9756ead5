# Data Model: ILWIR Experience Expansion

**Created**: 2026-09-01 · Companion to `plan.md`
**Status**: design only. **No migration exists. Nothing here is applied.**

Two kinds of entity, and confusing them is a defect:

- **Existing and correct** — already in the live schema. Documented so nobody rebuilds it.
- **New** — needs an owner-gated migration (N1–N9 in `plan.md` §3). Every new table needs
  an RLS policy **in the same migration** (Principle III).

---

## Part 1 — Existing, correct, DO NOT REBUILD

| Entity | Columns (from `src/integrations/supabase/types.ts`) | Verdict |
|---|---|---|
| `xp_events` | `amount, category, created_at, id, metadata, reason, ref_id, ref_type, user_id` | Correct for XP. **Preserved in full.** Historical `flex_honours` rows stay immutable |
| `reward_points_ledger` | `created_at, delta, id, metadata, ref_id, ref_type, source, user_id` | Correct. The shape N1 copies |
| `reward_points_balance` | view: `user_id, balance` = `SUM(delta)` | Correct. The projection pattern N1 copies |
| `league_standings` | `season_id, team_id, played, won, drawn, lost, goals_for, goals_against, points, updated_at` | **Correct and separate** (S9). Never touches `xp_events` |
| `leagues.sport_config` | JSONB: `scoring, win_pts, draw_pts, loss_pts` | Correct. Basketball 2/1/0, everything else 3/1/0 |
| `xp_boosts` | own table, read only by `src/lib/store-boosts.functions.ts:26,66` | Correct. Applies **no** multiplier to Honours (Q5) |

**`xp_events_dedupe_idx`** — `UNIQUE (user_id, reason, ref_type, ref_id)`
(`20260512084657_…sql:19-20`). This is the idempotency property N1 must reproduce.

---

## Part 2 — New entities

### N1 · `honours_ledger` — the separated competitive score

Copies `reward_points_ledger` and adds the competitive fields `xp_events` structurally
cannot hold.

| Field | Type | Notes |
|---|---|---|
| `id` | `uuid` PK | `gen_random_uuid()` |
| `user_id` | `uuid NOT NULL` | FK to `profiles(id)` **ON DELETE CASCADE** — matches all 20 existing profile FKs |
| `delta` | `integer NOT NULL` | Signed. A reversal is a negative row, never an update |
| `reason` | `text NOT NULL` | e.g. `flex_match_win`, `flex_match_stb_loss`, `flex_game_bonus`, `correction_reversal` |
| `ref_type` | `text NOT NULL` | `'flex_match_result'` for match awards |
| `ref_id` | `uuid NOT NULL` | The `flex_match_results.id` |
| `season_id` | `uuid NULL` | Competitive context `xp_events` lacks |
| `division_id` | `uuid NULL` | Competitive context `xp_events` lacks |
| `tier` | `text NULL` | Recorded, **never a multiplier** (S7 — no coefficient exists) |
| `dispute_status` | `text NOT NULL DEFAULT 'none'` | `none` / `open` / `upheld` / `overturned` |
| `reversal_of` | `uuid NULL` | Self-FK. Set only on correction rows |
| `actor_id` | `uuid NULL` | `NULL` = system. Set for staff corrections |
| `migrated_from_xp_event_id` | `uuid NULL` | Set only by N2's backfill. **The audit trail back to history** |
| `metadata` | `jsonb NOT NULL DEFAULT '{}'` | Carries `outcome` from the original award |
| `created_at` | `timestamptz NOT NULL DEFAULT now()` | |

**Unique key — the whole safety mechanism:**

```
UNIQUE (user_id, ref_type, ref_id, reason)
```

Makes N2's backfill idempotent (S10). Re-running inserts nothing. Migrating one match
twice is impossible.

**`honours_balance` view**: `SELECT user_id, COALESCE(SUM(delta),0)::int AS balance FROM honours_ledger GROUP BY user_id`
— mirrors `reward_points_balance` exactly.

**RLS**: read own row or staff. Writes only through `SECURITY DEFINER` functions —
`REVOKE INSERT, UPDATE, DELETE FROM anon, authenticated`, the same lockdown
`xp_events` received in `20260606152810_…sql:18`.

**Never**: a Reward Points conversion trigger. That is the defect being fixed (Q1).

### N4 · `league_standings_snapshot` — the missing evidence

`recompute_league_standings` deletes and rebuilds destructively (T3), so nothing survives
to justify a movement to a player who disputes it.

| Field | Type | Notes |
|---|---|---|
| `id` | `uuid` PK | |
| `season_id` | `uuid NOT NULL` | |
| `taken_at` | `timestamptz NOT NULL DEFAULT now()` | |
| `reason` | `text NOT NULL` | `season_close` / `staff_inspection` / `pre_correction` |
| `rows` | `jsonb NOT NULL` | The full ordered standings at that instant |
| `ordering_version` | `text NOT NULL` | Which comparator produced the order |
| `actor_id` | `uuid NULL` | `NULL` = automation |

**Immutable.** No `UPDATE`, no `DELETE`. A correction takes a new snapshot.

### N6 · `session_co_hosts`

| Field | Type | Notes |
|---|---|---|
| `id` | `uuid` PK | |
| `session_id` | `uuid NOT NULL` | FK `sessions(id)` ON DELETE CASCADE |
| `user_id` | `uuid NOT NULL` | FK `profiles(id)` ON DELETE CASCADE |
| `granted_by` | `uuid NOT NULL` | Must be the session host |
| `granted_at` / `revoked_at` | `timestamptz` | `revoked_at IS NULL` = active |

`UNIQUE (session_id, user_id) WHERE revoked_at IS NULL`.

**RLS enforces the boundary, not the UI** (E6). A co-host may never: transfer ownership,
delete the session, issue refunds, change payment recipients, alter competition results,
or grant another co-host. `granted_by` must equal the session's `host_id` — a co-host
cannot appoint one.

### N7 · `clubs.verified` + grant audit

`clubs.verified boolean NOT NULL DEFAULT false`, plus `club_verification_audit`
(`club_id, granted_by, granted_at, revoked_at, reason`).

**Only ILWIR staff may set it** (E4). No self-verify. `featured` is a different column and
must never be read as verification. **No badge renders until the whole workflow exists.**

### N8 · Team identity and season participation

E3: durable identity, season-scoped creation.

`teams` — `id, name, crest_url, location, club_id, captain_user_id, manager_user_id, created_at`.

`team_season_registrations` — `id, team_id, season_id, status, registered_at`, with
`UNIQUE (team_id, season_id)`.

`league_teams` today conflates identity with participation. The split means **ending a
season never destroys a team**, while creation still runs through season registration so
no orphan team exists (`001` FR-118 holds).

### N9 · `club_honours`

Derived **only** from verified ILWIR records (E5): completed seasons, confirmed matches,
tournament results, playoff qualification, awards.

`id, club_id, kind, ref_type, ref_id, season_id, awarded_at, metadata`.

**Users cannot write this table.** Manual club stories are separate, clearly-labelled club
content — never mixed into official honours.

---

## Part 3 — Relationships deliberately NOT created

- **Honours are not XP.** No trigger, no view, no join sums them together.
- **Honours are not Reward Points.** N3 explicitly excludes `flex_honours` from
  `trg_xp_to_reward_points`. The absence of that path is the fix.
- **Team League standings points are neither.** `league_standings` stays untouched (S9).
- **A tier is not a multiplier.** `tier` is recorded for context only (S7).
- **A snapshot is not a standings table.** It is immutable evidence; standings stay live.

---

## NOT DONE

- **No migration file exists for N1–N9.**
- **N2's backfill cannot be sized** — no live database access, so the count of
  `flex_honours` rows is unknown (R-B).
- **S-Q6 blocks N3**: what happens to Reward Points already minted from Honours.
- N7's granting workflow is named, not designed.
- No RLS policy is written for any table here — only its intent is stated.
- `team_season_registrations` vs the existing `league_teams` migration path is not
  designed; N8 states the target shape, not the transition.
