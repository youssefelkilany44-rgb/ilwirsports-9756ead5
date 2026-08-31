# Data Model: Club Page Rebuild

Phase 1. Entities as this feature reads and writes them. Existing columns are named from
`main` at `09a65b33b`; the single addition is marked **NEW**.

---

## Schema change — the only one

### `league_teams.club_id`

| Property | Value |
|---|---|
| Type | `uuid`, nullable |
| References | `clubs(id)` |
| Default | `null` — independent team, a normal state (spec assumption 8) |
| Set by | Season registration, from the captain's club membership (FR-010b) |
| Backfill | From `leagues.club_id` where the league is club-run; unclaimed otherwise (FR-010c) |
| Mutability | Immutable for the season once registered (R8) |
| Cardinality | A club may have many teams; a team represents at most one club |
| Precedent | `flex_players.club_id` — identical rule (R5) |

**Validation:** a team may claim only a club where `listing_kind = 'community'` **and** the
captain holds a `club_members` row. This is the rule `listRepresentableClubs` already applies
to Flex players; the team registration path calls the same check.

**Applying it to production is the owner's action (Principle VI).** Until then the read returns
`42703`, `isMissingRelation` is true, and the Teams group renders "not available yet".

---

## Read entities

| Entity | Source | Fields this feature reads | Notes |
|---|---|---|---|
| Club | `clubs` | `id, slug, name, owner_id, listing_kind, join_policy, is_recruiting, sport, region, logo_url` | `owner_id` is authoritative (FR-001); meaningful only when `listing_kind = 'community'` (FR-002) |
| Club member | `club_members` | `user_id, role, joined_at`, `profiles(display_name, avatar_url, display_tier)` | Enrichment for authority, source for roster. `profiles` columns are grant-limited (Principle III) |
| Session | `sessions` | `id, title, start_at, venue_name, capacity` | Next session = soonest `start_at >= now` |
| League | `leagues` | `id, name, slug, status, format, sport` on `club_id` | `format` distinguishes Flex from Team |
| Flex player | `flex_players` | membership rows on `club_id` | Members representing the club in a season |
| League team | `league_teams` | `id, name, captain_user_id, status, season_id` + **NEW** `club_id` | Show `confirmed`; label other statuses (R7) |
| Tournament | `tournaments` | `id, name, status, starts_at, ends_at` on `club_id` | A playoff when `league_season_id` is non-null |
| Club ranking | `club_rankings` | `points, wins, losses, mvp_count, current_division` | Only these fields (`club-model` §6) |
| Announcement | `club_announcements` | `pinned` first, then `created_at` | |
| WhatsApp group | `whatsapp_groups` | `id, name, invite_url, verified` | Matched on `sport_id` + `region`, never club-owned |
| Membership plan | `club_membership_plans` | active plans | Governed entirely by `club-model` §5 |

---

## Derived types

### `Authority`

```
"indeterminate" | "owner" | "admin" | "member" | "visitor"
```

| Value | Condition |
|---|---|
| `indeterminate` | The club read or the membership read failed (FR-003) |
| `owner` | `listing_kind = 'community'` and `owner_id` matches the viewer (FR-001, FR-002) |
| `admin` | `club_members.role = 'admin'` |
| `member` | Any `club_members` row |
| `visitor` | Signed out, or signed in with no membership |

`indeterminate` renders neither an admission CTA nor an owner control — §5 priority 0. It never
falls back to `visitor`; a downgrade on a failed read is the defect Principle VIII names.

A directory row yields at most `member` from a seed `owner_id`, never `owner` (`club-model` §1.1).

### `SectionState`

```
"loading" | "ready" | "empty" | "unavailable"
```

`empty` and `unavailable` are distinct and must look distinct (FR-021). `unavailable` carries
whether it is "not shipped yet" (`isMissingRelation` true) or "couldn't load" (anything else),
per R1. Loading is per-section (R10).

### `RosterView`

| Authority | Shows |
|---|---|
| `owner`, `admin`, `member` | Full member list |
| `visitor` | Member count, plus captain and vice-captain only (FR-011a) |
| `indeterminate` | Nothing; the section is in its indeterminate state |

Produced by a narrower query, never by filtering a full result (FR-011b, R3). The reduced view
is a normal state and must not use the failure treatment (FR-011c).

---

## Section envelope

Every section the page renders arrives as:

```
{ data: T | null, state: SectionState, reason?: "unshipped" | "failed" }
```

This replaces the nine `{ data: x }` destructurings at `clubs.functions.ts:524-546` that
discard `error`. The envelope is what makes FR-020 possible: a section in `unavailable` sits
beside sections in `ready` without either knowing about the other.

---

## State transitions

**Team club claim** — `null` → claimed at registration → immutable for the season (R8).
Leaving the club afterwards does not unclaim a team already registered; a completed season
keeps its record.

**Nothing else in this feature writes.** The club page is a read surface; membership, session,
league, tournament and announcement writes all keep their existing flows.
