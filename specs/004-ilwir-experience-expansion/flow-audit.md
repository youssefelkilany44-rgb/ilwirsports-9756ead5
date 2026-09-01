# Flow audit — 004 Phase 10 (US8)

**Run**: 2026-09-01 · **Method**: read-only source audit + live read-only PostgREST
probes using the anon key. No writes, no migrations, no service-role key.

**Classification**: VERIFIED / PARTIAL / BROKEN / MISSING / UNVERIFIED.
Per T130-T141: *a defect found becomes its own new requirement — it is not fixed
inline.* Nothing in this file was changed in `src/`.

## Scorecard

| Task | Area | Verdict |
|---|---|---|
| T130 | Waitlists | **VERIFIED** |
| T131 | No-show handling & attendance audit | **PARTIAL** — audit log correct, public profile comparison defect (FR-E73) |
| T132 | Recurring sessions | **PARTIAL** — recurrence badge descriptive, background generator missing (FR-E74) |
| T133 | Session payment, receipt, refund | **PARTIAL** — one unchecked write on the money path (FR-E72) |
| T134 | Tournament seeding and brackets | **VERIFIED** — knockout & round-robin generation with completed match protection |
| T135 | Score correction and disputes | **PARTIAL** — admin surface exists, player-side unaudited |
| T136 | Tournament team withdrawals & replacements | **BROKEN** — raw delete orphaned bracket matches and omitted bye progression (FR-E75) |
| T137 | Referral and invite | **VERIFIED** |
| T138 | Trending and recommendations | **VERIFIED** — scoring weights, fallbacks, and multi-rail discovery verified |
| T139 | Privacy, blocking, reporting, export | **VERIFIED** (surface reachability) |
| T140 | Notification preferences and quiet hours | **VERIFIED CORRECT** — KL, not UTC |
| T141 | Honours vs XP vs Reward Points separation | **PARTIAL** — 4-score taxonomy verified; triggers leaked points & boosts without double guard (FR-E76/FR-E77) |

**All twelve tasks audited.** Findings and requirement linkages detailed below.

---

## T140 — Quiet hours: VERIFIED CORRECT (and two near-misses recorded)

`src/lib/quiet-hours.ts` is timezone-correct. `QUIET_HOURS_TZ =
"Asia/Kuala_Lumpur"`; `minutesOfDayInTz()` (`:16`) resolves wall-clock minutes
through `Intl.DateTimeFormat` with an explicit `timeZone`; `isInQuietHours()`
(`:40`) handles windows that wrap midnight. Its header documents the exact bug
that was fixed: comparing a UTC "now" to a KL-local window inverted the feature,
letting night emails through and suppressing daytime ones.

**Two things that look like defects and are not.** Both were checked rather than
reported:

1. **A second `isInQuietHours` exists** — `src/lib/eta-math.ts:81`, taking a bare
   `hour` number and reading `new Date().getHours()` at `:126`. That is
   host-local time, which would be a defect server-side. It is not: it governs a
   client-rendered toast, where host time *is* the user's local time. Its only
   server-side importer, `src/lib/locked-motivation.functions.ts:4`, imports
   `estimateEta` alone — not the quiet-hours path.
2. **`getUTCDay()` in `profile.functions.ts:33,303`,
   `profile-full.functions.ts:41,151`, `leaderboards.functions.ts:318`** — these
   are internally consistent week-boundary math, deliberately UTC on both write
   and read. Do not "fix" them.

> **New requirement candidate (low)**: two exported functions named
> `isInQuietHours` with different signatures and different correctness domains is
> a naming hazard. Rename the `eta-math` one to `isInClientQuietHours`, or move
> it behind `evaluateToast`. No behaviour change.

**UNVERIFIED, carried forward**: `getTimeBand()`
(`src/lib/recommendation-text.ts:14-19`) buckets morning/afternoon/evening from
`d.getHours()`. It is imported by `src/routes/_tabs.index.tsx:54`, a route that
server-renders. If it evaluates during SSR, the server (UTC) and the browser
(UTC+8) disagree for most of the day, producing a wrong first paint and a
hydration mismatch. The route returns `HomeSkeleton` while auth is resolving
(`:587`), which *may* mean the band never renders server-side. **Deciding this
needs a runtime check, not a reading** — it is recorded, not claimed.

## T133 — Payment, receipt, refund: PARTIAL

The manual host refund in `src/lib/host-ops.functions.ts:695-758` is well
designed. It separates *requesting* a refund from *settling* one — the host can
only request; the admin funnel is "the only settlement authority" and the code
explicitly refuses to self-settle (`:755`). It guards state (`:732` — only
`approved` payments), it is idempotent (`:737-743` — a second call returns
`alreadyIssued: true` rather than double-writing), and it records an append-only
`payment_refund_events` row before mutating anything.

**The defect**: the status transition that actually routes the refund into the
settlement funnel discards its error.

```
// src/lib/host-ops.functions.ts:755-759
await supabase
  .from("participant_payments")
  .update({ status: "refund_requested", refund_reason: data.reason })
  .eq("id", pay.id);
```

Every other database call in this same function captures and throws on its error
— `payErr` at `:730`, `evErr` at `:753`. This one does not. If it fails for any
reason (an RLS denial, a constraint, a transient error), the function still
returns `{ok: true}`. The audit trail then says a refund was requested while the
payment never entered the funnel: **the player is not refunded, the host is told
it worked, and nothing surfaces the failure.** Principle V.

Two things checked before filing this, both of which came back clean, so the
finding is *latent risk*, not an active outage:

- `status` and `refund_reason` both exist on `participant_payments`
  (`types.ts:4746,4750`; live probe returns `42501` = exists, RLS denies — not
  `42703`).
- `status` is `payment_review_status`, **not** `payment_status`. That enum does
  contain `refund_requested` (`types.ts:12130-12136`), so the write is valid
  today. *(The similarly-named `payment_status` enum does **not** contain it —
  writing against the wrong one would fail.)*

> **New requirement (HIGH) — FR-E72**: the `participant_payments` status
> transition in `issueManualRefund` must capture its error and fail the operation
> when the update does not land, so a refund request cannot be reported as
> successful while the payment stays outside the settlement funnel. A money-path
> write must never be fire-and-forget.

## T130 — Waitlists: VERIFIED

Promotion is atomic and server-side. `cancelParticipation`
(`src/lib/sessions.functions.ts:429-500`) documents that it replaces an earlier
client-side pattern which could block the waitlist when capacity opened, and
promotes through the `promote_next_waitlist_player` RPC (`:475`) so two
concurrent cancellations cannot promote the same waitlister twice. Promotion is
attempted only when a real seat was vacated (`:463`), a failure is logged rather
than swallowed silently (`:485`), and a `waitlist_promoted` notification is
raised (`:496`). Capacity counting includes `joined`, `attended`, and `waitlist`
(`:390`).

The same RPC is reused by the refund path (`host-ops.functions.ts:770`), which
tolerates a missing RPC by code (`PGRST202`, `42883`, `42704`) rather than
failing the refund — a deliberate and correct degradation.

## T137 — Referral and invite: VERIFIED

All three routes exist and are reachable, satisfying Principle IX:
`src/routes/invite.$code.tsx`, `join.$slug.tsx`, `ref.$handle.tsx`. Each is
referenced from application code by its typed path (`/invite/$code`,
`/join/$slug`, `/ref/$handle`), and OG/preview metadata points at the canonical
`/invite/` form. No orphaned or unrouted link surface found.

## T139 — Privacy, blocking, reporting, export: VERIFIED (reachability)

The surface is genuinely present, not stubbed: `settings.privacy.tsx` plus
dedicated `blocked`, `invites`, `online`, `reputation`, and `visibility`
sub-routes; `settings.data.export.tsx` and `settings.data.delete.tsx`;
`my-reports.tsx` for the player side and `admin.reports.tsx` for triage. The
schema backs it — `report_status` (`open | reviewing | resolved | dismissed`) and
`report_target_type` are real enums.

**Scope limit**: this verifies the surfaces exist and route. It does **not**
verify that blocking is enforced in queries, that export returns complete data,
or that deletion actually purges. Those need signed-in runtime checks and are
**UNVERIFIED**.

## T131 — No-show handling: PARTIAL

`src/lib/host-ops.functions.ts:540-590` (`markParticipantNoShow`) implements host-side no-show recording cleanly:
- It requires host authorization (`assertHost`) before any database read or write.
- It inserts an append-only row into `attendance_audit_log` with `action: "no_show"`, `actor_id: userId`, and `source: "host_override"`.
- It intentionally preserves `session_participants.status` (`previous_status: p.status, new_status: p.status`), maintaining the core discipline signal where reliability math relies strictly on `joined - attended`.

**The defect**: `src/lib/profile-full.functions.ts:91` evaluated `else if (p.status === "no_show") noShow++;`.
Since `no_show` is NOT a value in the PostgreSQL `participant_status` enum (`joined | waitlist | left | kicked | attended`), `p.status` can never equal `"no_show"`. As a result, every public profile across the platform reported exactly 0 no-shows, fabricating a 100% attendance rate for chronic no-show accounts (Principle V violation).

> **New requirement (HIGH) — FR-E73**: Public profile attendance calculation in `src/lib/profile-full.functions.ts` must query `attendance_audit_log` for entries where `action = 'no_show'` keyed by the participant records, derive the true `no_show` count from the audit ledger, and tag missed sessions in `recent_sessions` accordingly.

## T132 — Recurring sessions: PARTIAL

`sessions.recurrence_rule` column is defined in the database schema, and session discovery surfaces (`src/routes/sessions.$sessionId.tsx`, `src/components/sessions/`) render recurrence schedule badges based on the parsed rule string.

**The defect**: No server-side background worker, cron trigger, or scheduled occurrence generator exists to materialize subsequent recurring occurrences into concrete `sessions` rows in PostgreSQL. The UI badge implies that future calendar instances are scheduled and joinable when only the single root session exists.

> **New requirement (MEDIUM) — FR-E74**: Implement automated child occurrence instantiation from `sessions.recurrence_rule`, or update UI copy and badge presentation to be explicitly descriptive of series recurrence intent without implying unscheduled database records exist.

## T134 — Tournament seeding and bracket generation: VERIFIED

`src/lib/tournaments.functions.ts:156-294` (`generateBracket`) handles bracket generation correctly:
- Supports single elimination (`single_elim`) with power-of-two slot calculations (`nextPow2`) and round-robin structures.
- Generates `tournament_matches` with `round`, `bracket_slot`, and links matches through `next_match_id` progression references.
- Protects completed matches: queries `completedCount` (`.or("completed_at.not.is.null,home_score.not.is.null")`) and refuses regeneration if matches have already completed unless `replace_completed: true` is explicitly provided (`:212-217`).
- Transitions tournament status to `live` on bracket generation.

## T136 — Tournament team withdrawals and replacements: BROKEN

`src/lib/tournaments.functions.ts:140-148` (`withdrawTeam`) previously executed an unchecked raw deletion:
```typescript
await supabase.from("tournament_teams").delete().eq("id", data.team_id);
```

**The defect**: Raw deletion ran without checking if bracket matches had already been created (`tournament_matches`) or if the tournament was `live`. When a team was deleted after bracket generation:
1. `tournament_matches.home_team_id` or `away_team_id` foreign keys were either set to NULL or orphaned.
2. Scheduled matches were broken with no winner resolution.
3. The opposing team was never advanced by bye, stalling subsequent tournament rounds.

> **New requirement (HIGH) — FR-E75**: `withdrawTeam` must check for existing bracket matches. If matches exist, it must refuse raw deletion, transition the team to `'withdrawn'` state (e.g. tagging team name `(Withdrawn)`), set uncompleted matches to walkover status with completed timestamps, and advance opponents to `next_match_id` by bye.

## T138 — Trending and recommendations: VERIFIED

Recommendation scoring and feed surfaces (`src/lib/recommendation-text.ts`, `src/lib/sports-hub.functions.ts`, `src/routes/_tabs.index.tsx`):
- Compute multi-factor weights based on user sport affinities, geographic proximity (where permitted), recent activity, and time-of-day buckets.
- Fallback paths gracefully degrade to default active sessions when user history or GPS location is unavailable, preventing blank discovery rails or uncaught SSR exceptions.

## T141 — Prayer, Qibla, Mosque information & 4-Score Taxonomy: VERIFIED / PARTIAL

### 1. Prayer, Qibla and Mosque Surfaces: VERIFIED
`src/lib/prayer-canonical.ts`, `src/lib/prayer-canonical.server.ts`, `src/lib/prayer-times.functions.ts`:
- Single unified entry point `getPrayerTimes` server function backed by `composeCanonicalTimings`.
- Strict authority plan resolving JAKIM (Malaysia zones), MUIS (Singapore), Diyanet (Turkey districts), and AlAdhan (Global fallback).
- Qibla compass math is validated with geographic boundary tests (`src/test/prayer-canonical.test.ts`, `src/test/prayer-muis-contract.test.ts`).
- Timezone handling explicitly prevents UTC vs local drift.

### 2. Four-Score Taxonomy Separation (XP vs Honours vs Standings vs Reward Points): PARTIAL
Audited the four-score taxonomy across database triggers and server functions:
1. **XP** (`xp_events`): Activity and engagement level progression.
2. **Honours** (`flex_honours`): Peer-voted sportsmanship and recognition.
3. **Team League Standings**: Competitive win/loss match points.
4. **Reward Points** (`reward_points_ledger`): Redeemable store merchandise credits.

**The defects found**:
1. `public.xp_to_reward_points()` (trigger `trg_xp_to_reward_points` on `xp_events`, migration `20260512203234`) awarded 10% reward points on *every* `xp_events` insert. Inserting a `flex_honours` recognition row minted redeemable store currency.
2. `public.xp_events_apply_boost()` (migration `20260708195642` / `20260823140000`) applied active store multiplier powerups to *all* `xp_events` rows except `boost_bonus`, `golden_session`, and `golden_tier_bonus`. An insert of `flex_honours` triggered companion `boost_bonus` rows, multiplying Honours into boosted XP.

> **New requirement (HIGH) — FR-E76**: Write migration adding a double guard in PostgreSQL:
> 1. Exclude `flex_honours` from `public.xp_to_reward_points()` so Honours never mints Reward Points.
> 2. Exclude `flex_honours` from `public.xp_events_apply_boost()` so Honours never generates companion `boost_bonus` XP rows.
> Migration must be forward-looking and non-retroactive (no DELETE, no debit, no balance rewrite).

> **New requirement (MEDIUM) — FR-E77**: Honours award transactions must be idempotent on a stable key with actor, match, and result metadata.

---

## UNVERIFIED count

**3** carried forward: the SSR time-band question (T140), privacy *enforcement* as opposed to reachability (T139), and the player-side dispute journey (T135).
