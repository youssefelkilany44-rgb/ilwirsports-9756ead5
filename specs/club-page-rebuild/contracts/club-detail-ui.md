# Contract: Club Detail Surface

Phase 1. The UI contract for `/clubs/{clubId}` — what the surface promises a viewer, per
authority. This is the interface this feature exposes; there is no external API.

Labels in backticks are **verbatim** and binding under `club-model` AC6. Do not paraphrase,
translate in place, or re-case them.

---

## C1 — Primary action

Exactly one primary action renders. First matching row wins.

| # | Precondition | Primary | Secondary |
|---|---|---|---|
| 0 | Authority `indeterminate` | *none* | Retry |
| 1 | Authority `owner` | `Enter club room` | `Manage club` |
| 2 | Authority `admin` | `Enter club room` | `Manage club` |
| 3 | Authority `member` | `Enter club room` | — |
| 4 | `join_policy = 'closed'` or not recruiting | `Closed` (disabled) | — |
| 5 | Join request pending | `Requested` (disabled) | `Withdraw` |
| 6 | Community + active positive-priced plan | `View membership` | — |
| 7 | `join_policy = 'request'` | `Request to join` | — |
| 8 | Free admission open | `Join free` | — |

Row 0 shows neither an admission CTA nor an owner control. Rows 1–2 are this feature's
addition; `Manage club` replaces `Manage console` (spec §9.2). Rows 3–8 are unchanged from
`club-model` §4.

**Never:** an admission CTA to an owner (FR-004); an owner control to a visitor — absent, not
disabled (§3.3); any row 6 treatment on a non-community row (FR-022).

---

## C2 — Section states

Each section renders exactly one of four states, from its own envelope.

| State | Renders | Must not |
|---|---|---|
| `loading` | Per-section placeholder | Block the page or other sections |
| `ready` | The data | — |
| `empty` | What is not there yet, plus the next action if the viewer can create it (FR-015) | Look like a failure |
| `unavailable` — `failed` | "Couldn't load" + retry | Show a zero, a count, or an empty list (FR-019) |
| `unavailable` — `unshipped` | "Not available yet" | Imply the club has none of the thing |
| `unavailable` — `restricted` | "Restricted access" / "Members only" | Imply the thing does not exist when RLS silently filters it (Principle V) |

A section in `unavailable` leaves every other section rendered (FR-020). `empty` and
`unavailable` must be visually and textually distinguishable (FR-021). A section whose
table is authority-gated must set `trustEmpty: false` when the viewer lacks read authority,
so that silent RLS filtering (`{ data: [], error: null }`) classifies as `unavailable — restricted`
rather than an honest `empty`.

---

## C3 — Sections, by authority

| Section | visitor | member | admin / owner |
|---|---|---|---|
| Header — crest, name, sport, city, member count, recruiting | ✓ | ✓ | ✓ |
| Next session — date, venue, capacity, join | ✓ | ✓ | ✓ + schedule action when empty |
| Competitions — leagues, Flex, Teams, tournaments, playoffs | ✓ | ✓ | ✓ + create actions when empty |
| Roster | Count + captain/vice-captain only | Full list | Full list |
| Announcements | ✓ | ✓ | ✓ + post action when empty |
| Social / WhatsApp | ✓ | ✓ | ✓ |
| Rankings | ✓ | ✓ | ✓ |
| Owner controls | absent | absent | ✓ |

A creatable section is **never hidden from a viewer who can create in it**, empty or not
(FR-014). It may be hidden from viewers who cannot.

**Directory rows** (`listing_kind != 'community'`) do not get this contract. They keep the
`club-model` §3.4 presentation — Overview, Sessions, Rankings, About — with no dashboard, no
owner identity from seed ownership, and no price in any section including About.

---

## C4 — Competitions groups

Four groups, each labelled, each with its own state.

| Group | Source | Empty-state action (owner/admin) |
|---|---|---|
| Leagues the club runs | `leagues.club_id`, labelled by `format` | `/leagues/new` |
| Flex players representing the club | `flex_players.club_id` | link to `/leagues` |
| Teams representing the club | `league_teams.club_id` | season registration |
| Tournaments and playoffs | `tournaments.club_id`; playoff when `league_season_id` set | `/tournaments/new` |

Every team shows which league and season it plays in, so a team in someone else's competition
is not read as one the club runs (FR-010a).

Before the migration lands, the Teams group is `unavailable — unshipped`, not `empty`.

---

## C5 — Link targets

Every link resolves. Verified present at `09a65b33b`:

`/clubs/{id}/manage` · `/clubs/{id}/room` · `/leagues` · `/leagues/new` · `/leagues/{id}` ·
`/leagues/{id}/register/{seasonId}` · `/tournaments` · `/tournaments/new` ·
`/tournaments/{id}` · `/tournaments/{id}/register`

No standalone club-team creation route exists; the team action routes into season registration
(FR-017a). A link with no existing target is a defect, not a placeholder (FR-017).

---

## C6 — Money

Payability is decided once, at a single guard the page derives from (FR-023). No price, plan,
payment sheet or paid CTA renders on a non-community row in any section, About included
(FR-022). Where a price is permitted, `club-model` §5 governs it entirely — this contract adds
no pricing, disclosure, renewal, refund, recipient or platform-fee behaviour (FR-024).
