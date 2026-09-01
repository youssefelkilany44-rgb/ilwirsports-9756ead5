# Research: Connected Competition Platform

**Created**: 2026-09-01 · Companion to `plan.md`.
All findings read from source at `67b6e5aa5`. Where a finding could not be verified, it
says so rather than being stated as fact.

---

## R1 — Does the "Flex Ladder" rename need a migration?

**Decision: No. It is presentation-layer only.**

**Rationale**: `leagues.format` is the discriminator between the two products sharing
the `leagues` table, and its values are `team` · `flex_singles` · `flex_doubles`
(`src/lib/competition-format.ts:26-27`). No database value contains the string
"ladder". The 12 user-visible literals and 8 `flex_ladder`/`flexLadder` identifiers are
all TypeScript, dictionary, or test strings.

**Alternatives considered**: renaming the enum values for consistency — rejected, it
would be a production migration to fix a label, and `competition-format.ts` exists
precisely so the storage vocabulary and the display vocabulary can differ.

---

## R2 — Where does competition pricing come from?

**Decision: import `memberDiscountPct` from `store-pricing.ts`. Do not re-table.**

**Rationale**: Constitution Principle II ("One Pricing Formula") and owner decision D2.
`store-pricing.ts:8-14, 72-81` already encodes elite 10 / pro 5 / plus 0 / free 0 and
the non-stacking rule (a fixed-amount or free-shipping promo zeroes `member_pct`).
Re-declaring the table in a competition module creates two sources that will drift.

**Explicitly not ported**: `eliteGetsFreeShipping`. A competition entry has no
shipment. Recorded so nobody "completes the parity" later.

**Open**: whether competition fees carry a **service fee** line at all. FR-032a
requires it to be its own line *when one exists*; whether ILWIR charges one on
competition entries is an unanswered product question. The type carries
`serviceFeeCents: number | null`, and `null` renders nothing.

---

## R3 — Why do Crew and Rankings show "Couldn't load"?

**Decision: a missing declared foreign key, not a permission problem.**

**Rationale**: `getClubDetail` issues ten parallel reads; exactly two embed
`profiles:profiles(...)` — `club_members` and `club_rankings` — and exactly those two
fail. PostgREST resolves embeds through *declared* foreign keys; with none it returns
`PGRST200`. `club_rankings` is confirmed to have no FK on `user_id`
(`supabase/migrations/20260510145948_...sql:158-167` — `user_id uuid NOT NULL` with no
`REFERENCES`), and its RLS policy is `USING (true)`, so permission is ruled out.
`display_tier` is confirmed granted, ruling out the column-grant theory.

**The error-taxonomy trap**: `PGRST200` is neither `42P01` nor `42703`, so
`isMissingRelation()` (`src/lib/supabase-errors.ts`) returns false and the section
renders `failed` rather than `unshipped`. Any read added in Phase E that depends on a
pending FK must classify `PGRST200` explicitly.

**Not verified**: whether `club_members.user_id` has an FK to `profiles`. Inferred from
an identical failure symptom, **not** confirmed. The §12 diagnostic remains NOT RUN —
no `psql` in this workspace, no linked Supabase DB session, and `information_schema` is
not exposed through PostgREST, so no key would make it runnable from here. **This is
the single open question that changes the size of migration M1.**

---

## R4 — How should weather units be added?

**Decision: convert client-side in a pure formatter. Do not re-fetch in imperial.**

**Rationale**: `src/lib/weather.ts:52` fetches Open-Meteo with fixed metric parameters
and `timezone=auto`, returning `tempC`. Open-Meteo accepts a `temperature_unit`
parameter, but using it would double the cache keys and let the two unit variants
desync (they are the same forecast). A pure `weather-units.ts` formatter converts at
render time from one cached read.

**The defect being fixed**: `WeatherCompanion.tsx:168` renders
`` `${Math.round(data.tempC)}°` `` and `:219` renders `—°`. A bare degree symbol with
no unit letter is precisely what FR-075 calls a defect. There is currently no °F path,
no temperature toggle, no wind unit label, no visible source, and no update time.

**Already correct, do not rebuild**: indoor venues are handled
(`WeatherCompanion.tsx:57` — `isIndoor` yields a sheltered informational chip, not an
outdoor advisory), satisfying FR-079. The EU/US **AQI** scale toggle at `:189` is the
existing precedent for where the temperature toggle goes.

**Alternatives considered**: a global unit setting in user preferences only, with no
in-context toggle — rejected, FR-076 requires the toggle to be *visible* at the point
of use.

---

## R5 — Where do wizard drafts persist?

**Decision: server-side, against the user account.**

**Rationale**: FR-112 requires a draft to survive a browser close, and FR-131 exists
specifically because playbook completion currently lives in
`playbook-store.ts` (zustand + localStorage) and therefore does not follow the user
across devices. Copying that pattern into two new wizards would create two more
instances of the exact defect FR-131 is being written to fix.

**Cost**: this puts wizard drafts in the owner-gated migration batch (M4), which is why
Phase F depends on Phase E.

**Alternatives considered**: localStorage now, migrate later — rejected on Principle
XV grounds; it would ship a known defect and describe it as done.

---

## R6 — Should the eight motion presets share one module?

**Decision: yes, with a *required* `reducedFallback` field.**

**Rationale**: `prefers-reduced-motion` is already honoured in at least ten components,
each inline. FR-163 does not merely require the animation to be removed — it requires a
static fallback that conveys the same information, because a motion that was the only
signal for a state change becomes a *silent* state change when removed, which Principle
V forbids. Making `reducedFallback` a required field on the preset type means a preset
cannot be declared without answering that question. The requirement becomes a type
error rather than a review comment.

**Open — not resolved by this research**: FR-162 sets ≤ 250 ms and FR-164 requires the
motion to hold on a low-power mobile device, but **no device, no baseline, and no
measurement method have been chosen**. No frame budget was measured. This is recorded
as an open decision, not a resolved one.

---

## R7 — How many club-page render sites are there?

**Decision: three, not two. All three are replaced.**

**Rationale**: FR-151 named two divergent orders at
`src/routes/clubs.$clubId.tsx:476-522` and `:606-676`. Reading the file at 695 lines
shows `SocialLinks` also renders at `:419`, inside the header branch — so it appears in
two of the three sites. Neither of the two ordered lists matches the owner's canonical
seventeen, so this is a re-order onto FR-016, not a merge.

---

## R8 — Do the seventeen canonical sections have data sources?

**Decision (CORRECTED 2026-09-01): eight are already rendered, six more need only
wiring, two need a migration that is already written or in flight, and exactly one is
genuinely unbuilt.** The earlier finding — "eight do, nine do not" — was wrong.

**Why it was wrong**: the original pass inventoried `src/components/clubs/detail/`,
which is a list of *components already built*, and reported the absence of a component
as the absence of a data source. Those are different questions. The live schema is
`src/integrations/supabase/types.ts` (352 KB, generated from the database), **not**
`supabase/migrations/`, which does not contain `CREATE TABLE` for `clubs`, `sessions`,
`club_members`, or `tournaments` at all. Any future scoping of club data must read the
generated types; the migrations folder is not the schema source of truth.

**Evidence, per canonical slot:**

| # | Section | Source in the live schema | Verdict |
|---|---|---|---|
| 1 | Identity and crest | `clubs.name, logo_url, banner_url, slug` | Rendered today |
| 2 | Owner/member action | `club_members.role` + `club-authority.ts` | Rendered today |
| 3 | Sport, location, visibility, verification | `clubs.sport_id, city, region, country_code, is_public, suspended` — **no `verified` column** | Wiring + one open decision |
| 4 | Summary and key stats | `clubs.member_count, reliability_pct` + aggregates over `club_rankings` | Wiring, **no migration** |
| 5 | Next session | existing | Rendered today |
| 6 | Teams representing the club | `league_teams` + `club_id` from M3 — **written, unapplied** | Apply M3 |
| 7 | League connections | `leagues.club_id` (`20260901040000`:58) | Wiring, **no migration** |
| 8 | Tournaments and playoffs | **`tournaments.club_id` already exists**, plus `tournament_matches`, `tournament_teams`, `tournament_registrations` | Wiring, **no migration** |
| 9 | Upcoming sessions | **`sessions.club_id` already exists** | Wiring, **no migration** |
| 10 | Announcements | `club_announcements` | Rendered today |
| 11 | Club chat | only `session_chat_*` exists; **no club chat table** | **Genuinely unbuilt** — `specs/002-club-chat/` |
| 12 | Crew and leadership | `club_members.role`, `is_club_admin`, `club_ownership_audit` | Wiring — blocked on M1's FK for the `profiles` embed |
| 13 | Members and roster | existing | Rendered today |
| 14 | Rankings and standings | `club_rankings` | Rendered today, **broken by the missing FK** (R3) |
| 15 | History and achievements | `achievements`, `user_achievements`, `club_ownership_audit` — **no club-level honours record** | Partial + one open decision |
| 16 | Social, WhatsApp, sponsors | `club_sponsors` + existing links | Rendered today |
| 17 | About, rules, privacy, membership | `clubs.description` + `club_membership_plans` | Wiring + M2 disclosure columns |

**Owner decision, 2026-09-01 — R1 resolved, Option 3.** All seventeen sections are to be
built and rendered against real data contracts, permissions, and RLS. Sections are
**not** hidden and **not** shipped as "not available yet" placeholder blocks on a live
club page. The canonical seventeen-section order is kept; a section renders once its
real data contract and permissions exist. No fabricated data.

Because of the correction above, that decision is far cheaper than it appeared: six of
the nine need no migration whatsoever, and only club chat is a build from zero.

**Two genuine gaps that need an owner answer before their slots can render:**

- **Slot 3, verification.** There is no `verified` column on `clubs`. `featured` exists
  and means something else; mapping one onto the other would be fabricated status
  (Principle V). Verification needs either a column and a granting process, or the
  claim must be dropped from the slot.
- **Slot 15, club history and achievements.** `achievements` and `user_achievements` are
  per-user. No club-level honours record exists. What counts as club history — past
  seasons, division changes, ownership transfers, trophies — is undefined.

## R9 — Is club chat in this plan?

**Decision: no. It is `specs/002-club-chat/`, scoped and not sized.**

**Rationale**: verified absent at `67b6e5aa5` — no `club_chat` or `club_messages` table
in `supabase/migrations/`, and no club chat route in `src/routes/`. Session chat exists
(`sessions_.$sessionId.chat.tsx`) and is a different surface with different
permissions; FR-079t requires them to stay distinct. Canonical slot 11 renders
`unshipped` until `002` ships, and §3.1's promise of free community chat remains unmet
and must not be advertised as available.

---

## Unresolved after this research

| # | Question | Blocks | Owner action |
|---|---|---|---|
| U1 | Does `club_members.user_id` have an FK to `profiles`? | Size of M1, scope of FR-011 | Run the §12 query in the Supabase SQL editor |
| U2 | Live feature-flag state (`tournaments`, `clubs`) | FR-093 | Read the live flags table |
| U3 | Is `67b6e5aa5` the published build? | Every "live" claim | Confirm the last Publish |
| U4 | Locale key drift across seven dictionaries | FR-061, FR-141, FR-156 | Measure |
| U5 | HitPay sandbox end-to-end cycle | FR-033, FR-037 | Owner-gated sandbox run |
| ~~R1~~ | ~~Ship nine `unshipped` slots, or build first?~~ | — | **RESOLVED 2026-09-01: Option 3, build all seventeen.** See R8 |
| U6 | Is a club "verified", and who grants it? No `verified` column exists; `featured` is not the same thing | Canonical slot 3 | Product decision + possible column |
| U7 | What counts as club history and achievements? No club-level honours record exists | Canonical slot 15 | Product decision |
| R6 | Frame budget device, baseline, and measurement method | FR-162, FR-164 | Decide before Phase D |
| R2 | Is there a service fee on competition entries? | FR-032a rendering | Product decision |
