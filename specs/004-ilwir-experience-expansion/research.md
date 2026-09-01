# Research: ILWIR Experience Expansion

**Created**: 2026-09-01 · Feature `004-ilwir-experience-expansion`
**Status**: discovery and planning only. No code, no migration, no commit.

---

## Method, and the confidence it earns

Three techniques were used, and they earn different confidence. Every verdict below is
tagged with which one produced it, because conflating them is how a fake feature ships.

| Method | What it proves | Confidence |
|---|---|---|
| **Route inventory** — `ls src/routes/` (300 files) | A surface exists at a URL | Presence only. **Not** that it works |
| **Schema read** — `src/integrations/supabase/types.ts` (352 KB, generated from the live database) | A table or column exists | High for existence |
| **Targeted grep** — feature keywords across `src/lib/` and `src/routes/` | A concept is referenced somewhere | Weak. A hit is not an implementation |

**Not used**: end-to-end flow reading, browser rendering, live database queries. Nothing
here is marked `complete` on grep evidence alone.

**Schema source of truth**: `src/integrations/supabase/types.ts`. The `supabase/migrations/`
folder is an incomplete history — it contains no `CREATE TABLE` for `clubs`, `sessions`,
`club_members`, or `tournaments`. Any claim about a column must be read from the types file.

---

## R1 — How much of this already exists?

**Far more than the feature brief implies.** The app has **300 routes**, of which **116
are admin**. Most of the nine candidate areas are substantially built. The value of this
feature is therefore *not* a build-out — it is (a) finding the small number of genuine
gaps, and (b) finding surfaces that **look** shipped and are not.

Category (b) is the dangerous one, and R2 is the proof it exists here.

---

## R2 — CRITICAL: club chat is a fake feature in production

**Verdict: BROKEN. Shipped UI, absent backend, silently discarded user input.**

`src/routes/clubs_.$clubId.room.tsx` (331 lines) renders a complete club chat surface:

- `:210` — heading **"Realtime club chat is warming up."**
- `:213` — body copy **"Drop a message below — your crew will see it the moment they open ILWIR."**
- `:196-203` — a pulsing dot and an uppercase **"Live"** badge
- `:226-229` — a message `input` with placeholder `Message {club name}…`
- `:230-238` — a gradient **Send** button, `aria-label="Send"`

The defects, read from source:

1. The `input` has **no `value` and no `onChange`**. It is unbound to any state.
2. The Send button has **no `onClick`**. It has a `whileTap` animation only — it visibly
   responds to touch and does nothing.
3. There is **no club chat table in the schema.** `types.ts` contains
   `session_chat_messages`, `session_chat_reactions`, `session_chat_reads`, `dm_messages`
   and more — but no `club_chat_messages` or equivalent. There is nowhere for a message
   to go.

A club member types a message, taps a button that animates, and the message is destroyed
with no error and no feedback — beneath copy asserting their crew will receive it and a
badge asserting the channel is Live.

This violates **Principle V (Fail Closed, No Fabrication)** and **Principle IX (Shipped
Means Reachable)**. It is the single most serious finding in this audit and it is
independent of everything else in this feature.

**Relationship to `specs/002-club-chat/`**: that spec treats club chat as unbuilt and to
be designed. It is correct about the backend. It does **not** record that a misleading
front end is already live. Whatever the schedule for building chat, the false surface
should not keep shipping in the meantime.

---

## R3 — Genuine functional zeros

Grep across `src/lib/` and `src/routes/` returned **no implementation** for these. Each
was checked for synonyms before being called absent.

| Capability | Evidence | Consequence |
|---|---|---|
| **Session co-hosts** | `co_host` 0 files, `cohost` 0 files | A host cannot delegate. Every session has a single point of failure |
| **Promotion and relegation** | `relegation` 0 files. `promotion` hits are promo codes, not divisions. `src/lib/flex-leagues.functions.ts:315` `pickSmartDivision` assigns a division **at registration only** | Divisions never respond to results. A league product where nobody moves up or down |
| **Team directory and team profile** | The only route matching `team` is `leagues_.$leagueId.team.$teamId.tsx`. No `/teams` index, no league-independent team profile | A team is reachable only from inside its league. It has no identity of its own |
| **Club verification** | No `verified` column on `clubs`. Columns are: `banner_url, city, country_code, created_at, description, featured, id, is_public, is_recruiting, logo_url, member_count, name, owner_id, region, reliability_pct, slug, sport_id, suspended, suspended_at, suspended_by, suspended_reason, tags, updated_at`. `featured` is a different concept | Canonical club section 3 cannot show verification without fabricating it (open question U6 in `001`) |
| **Club history and achievements** | `achievements` and `user_achievements` are **per user**. No club-level honours record exists | Canonical club section 15 has no source (open question U7 in `001`) |

---

## R4 — Substantially built, needs verification not construction

Grep coverage is high for each. **Presence is not correctness** — these need flow reading
before any of them is called complete.

| Area | Signal | Verdict |
|---|---|---|
| Waitlists | 28 files | Likely built |
| Trending | 32 files | Likely built |
| Referral and invite | 25 files; routes `invite.$code`, `join.$slug`, `ref.$handle` | Likely built |
| Recommendations | 20 files | Likely built |
| Brackets and seeding | 21 / 12 files; routes `tournaments.index`, `.new`, `$tournamentId`, `_.manage`, `_.register`, `.matches.$matchId` | Likely built |
| Disputes | 18 files | Likely built |
| No-show handling | 7–9 files | Likely built |
| Recurring sessions | 9 files | Likely built |
| Withdrawals | 9 files | Likely built |
| Prayer, qibla, mosque | 11 / 15 files | Likely built |
| Privacy, blocking, reporting | routes `settings.privacy.{blocked,invites,online,reputation,visibility}`, `my-reports`, `guidelines` | Likely built, and unusually thorough |
| Data export and deletion | routes `settings.data.export`, `settings.data.delete` | Built |
| Sessions | 17 routes including arena, chat, dm, host, payments, recap, requests, scan, settings, checkin, qr | The most mature domain in the app |

---

## R5 — What this feature should therefore be

Not an expansion across nine areas. The evidence supports a narrower and more valuable
shape:

1. **Remove or complete the false club chat surface** (R2). Highest severity, smallest change.
2. **Close the five functional zeros** (R3), each a real product gap.
3. **Verify, do not rebuild, the twelve areas in R4.** Reading them *is* the work.

Anything beyond that is speculative building on top of an app that is already dense.

---

## Unresolved — carried into `spec.md`

| # | Question | Blocks | Owner action |
|---|---|---|---|
| E1 | Club chat: remove the false surface now, or hold it until `002` ships? | R2 remediation | Product decision |
| E2 | Promotion and relegation: automatic on season close, or staff-approved? | Division movement | Product decision |
| E3 | Does a team have an identity independent of a league season, or only within one? | Team directory shape | Product decision. Interacts with `001` FR-118 |
| E4 | U6 — is a club "verified", and who grants it? | Club section 3 | Product decision + column |
| E5 | U7 — what counts as club history and achievements? | Club section 15 | Product decision |
| E6 | Co-hosts: full host parity, or a restricted subset of host powers? | Session delegation | Product decision |

---

## NOT DONE

- **No flow was read end to end.** Every R4 verdict is "likely", inferred from grep density.
- **No browser evidence.** No surface in this document was rendered.
- **No live database was queried.** Schema claims come from a generated types file that
  may lag the live database.
- The 116 admin routes were counted, not audited.
- R2 is the only finding here verified by reading source line by line.
