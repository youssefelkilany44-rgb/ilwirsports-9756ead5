# Club Page Rebuild — Feature Specification

**Status:** SPECIFIED. Both clarifications resolved 2026-09-01 (§10). Not a claim that any of
this is built.
**Created:** 2026-09-01
**Feature directory:** `specs/club-page-rebuild`
**Governing constitution:** v1.1.0 — Principles III, V, VI, VIII, IX, X
**Upstream contract:** `specs/club-model/spec.md` — classification, CTA labels, payment disclosure.
That document remains authoritative wherever the two overlap; §9 records the one place this
spec supersedes it and why.

**Scope:** what a viewer sees and can do on the club detail surface, and the honesty of the
data behind it. Presentation and data-integrity only.

**Out of scope:** the club-to-league domain model — Flex representation rules, sport-specific
roster formats (11v11 / 5v5 / 6v6), season → playoffs → tournament progression, and staff
approval / correction / postponement / dispute / audit. Those are a separate specification.

---

## 1. Why this exists

The capability behind the club surface is substantially ahead of what a viewer can see or
reach. Club CRUD, membership, Flex club affiliation, Team League club identity, tournament
and playoff creation, and staff controls all exist and pass their focused tests. The club
detail screen exposes almost none of it: an owner arriving at their own club sees a large
empty banner, four thin tabs, three counters, and — in the published build — an invitation to
join a club they own.

Under Principle IX that difference is not cosmetic. A capability with no reachable entry
point is not shipped, and a test count is evidence about code, not about reachability.

---

## 2. Source-grounding

Every requirement below rests on one of these. Anything outside the set is marked **NOT BUILT**.

| Signal | Where | Supports |
|---|---|---|
| `clubs.owner_id` | `clubs` | Authoritative ownership (Principle VIII) |
| `clubs.listing_kind` | `clubs` | `community` vs directory; gates the whole dashboard |
| `club_members.role` | `club_members` | Roster, captain/vice-captain, role enrichment |
| `sessions` | `sessions` | Next session: title, `start_at`, `venue_name`, `capacity` |
| `club_rankings` | `club_rankings` | Points, wins, losses, MVP count |
| `club_announcements` | `club_announcements` | Announcements, pinned ordering |
| `leagues.club_id` | `leagues` | Leagues this club runs, with `format` and `sport` |
| `tournaments.club_id` | `tournaments` | Tournaments and playoffs attached to this club |
| `tournaments.league_season_id` | `tournaments` | A playoff is a tournament closing a season |
| `flex_players.club_id` | `flex_players` | Members representing this club in a Flex season |
| `league_teams` | `league_teams` | `id, name, captain_user_id, status, season_id` |
| `league_teams.club_id` | **new column, see §2.1** | Teams representing this club anywhere |
| `whatsapp_groups` | `whatsapp_groups` | Matched on `sport_id` + `region`, not on club |
| `club_membership_plans` | plans | Paid layer — governed entirely by `club-model` §5 |

**NOT BUILT — WhatsApp groups are not club-owned.** They are matched by sport and region, so
the same group appears on every club sharing that pair. Copy must not imply the club owns it.

### 2.1 New link required — `league_teams.club_id`

Today a team is tied to a season and reaches a club only transitively through
`leagues.club_id`, so a club can see teams only in the leagues *it runs*. Resolution of Q1
(option B) puts a direct link in scope: a team records the club it represents, so a club page
shows every team carrying its name — **including teams playing in leagues organised by
another club or by ILWIR**.

This is the only schema change this feature requires. `flex_players.club_id` is the working
precedent and this link mirrors it exactly, including its membership rule.

**Applying the migration to production is owner-gated (Principle VI) and is not part of
implementation.** Until it is applied, the Teams group renders the honest unavailable state
of FR-019 — never a silent empty list.

---

## 3. User scenarios

### 3.1 Primary — the owner arrives at their own club

**Given** a signed-in player who owns a community club
**When** they open the club page
**Then** they are recognised as the owner regardless of whether a `club_members` row exists
for them, the primary action is the member action (not an invitation to join), an owner-only
management control is present, and every surface where they can create something is visible
and reachable even when it holds nothing yet — each stating the next concrete action.

### 3.2 A member checks what is next

**Given** a signed-in member of a community club
**When** they open the club page
**Then** the first screen shows identity (crest, name, sport, city, member count, recruiting
status), the next session with date, venue, capacity and a join control, the competitions the
club is connected to, and the club's announcements — without opening a tab.

### 3.3 A visitor evaluates the club

**Given** a signed-out or non-member visitor
**When** they open a community club page
**Then** they see identity, the next session, competitions, rankings, announcements and
social links, and exactly one admission CTA whose label follows `club-model` §4. The roster
appears as a **count plus captain and vice-captain only** — the full member list is a
membership benefit. Owner-only controls are absent — not disabled, absent.

### 3.4 A read fails

**Given** any viewer, **when** one of the page's reads is rejected — RLS, revoked column
grant, network — **then** that section says it could not load and offers a retry. It does not
render as "none yet", and it does not take the rest of the page down with it.

### 3.5 A directory hub is opened

**Given** any viewer on a `listing_kind != 'community'` row
**When** they open it
**Then** they get the restricted directory presentation of `club-model` §3.4 — Overview,
Sessions, Rankings, About — with no dashboard, no owner or staff identity derived from seed
ownership, and no price or payment entry point in any section, About included.

### 3.6 Empty club, first day

**Given** an owner whose club has no sessions, members, competitions or announcements
**When** they open the club page
**Then** every empty section names what they can create and links to where they create it.
No section is hidden on the grounds of being empty.

---

## 4. Functional requirements

### Identity and authority

- **FR-001** Ownership MUST be established from `clubs.owner_id` for the signed-in viewer,
  with `club_members.role` adding — never solely determining — a role. (Principle VIII)
- **FR-002** The `owner_id` path MUST apply only where `listing_kind = 'community'`. A
  directory row MUST NOT present its seeded `owner_id` as a club owner. (`club-model` §1.1)
- **FR-003** When the authority check cannot be evaluated — the club read or the membership
  read failed — the surface MUST show an indeterminate state and MUST NOT render either an
  admission CTA or an owner control. (Principle VIII)
- **FR-004** An owner MUST NOT be offered an admission CTA on their own club.

### Header

- **FR-005** The header MUST show crest, club name, sport, city, member count and recruiting
  status, and MUST be legible without scrolling on a 360 px-wide viewport.
- **FR-006** The header MUST NOT reserve banner space when no club image exists. With an
  image it may expand; without one it collapses to the compact form.
- **FR-007** Exactly one primary action MUST be present, per the state table in §5.

### Dashboard body (community clubs)

- **FR-008** The first screen MUST present, without requiring a tab change: next session,
  connected competitions, roster summary, announcements, and social links.
- **FR-009** Next session MUST show date, venue, capacity and a join control.
- **FR-010** Connected competitions MUST cover, each as its own group: leagues the club runs
  (`leagues.club_id`, labelled by `leagues.format`), members representing the club in a Flex
  season (`flex_players.club_id`), Team League teams representing the club
  (`league_teams.club_id`, per FR-010a), tournaments (`tournaments.club_id`), and playoffs
  (`tournaments.league_season_id` non-null).
- **FR-010a** The Teams group MUST include every team representing the club regardless of who
  organises the league it plays in — the club itself, another club, or ILWIR. Each team MUST
  show which league and season it plays in, so a team in someone else's competition is not
  mistaken for one the club runs.
- **FR-010b** A team MAY claim only a `listing_kind = 'community'` club that its captain is a
  member of, mirroring the rule `listRepresentableClubs` already applies to Flex. A team with
  no club is independent — a normal state, not missing data.
- **FR-010c** Existing teams MUST be backfilled from `leagues.club_id` where the league is
  club-run, and left unclaimed otherwise. Backfill MUST NOT invent an affiliation for a team
  in an ILWIR-run or independent league.
- **FR-011** The roster MUST show captain and vice-captain distinctly from ordinary members.
- **FR-011a** The full member list MUST be shown only to members, owners and admins. A
  signed-out or non-member viewer MUST see the member count and the captain and vice-captain,
  and MUST NOT see the remaining members' identities.
- **FR-011b** The reduced roster MUST be produced by reading less, not by fetching the full
  list and hiding it in the client. Member identity reads MUST stay within the granted
  `profiles` columns; a request for a revoked column rejects the whole query and takes the
  section down. (Principle III)
- **FR-011c** The reduced roster is a normal state, not a failure. It MUST NOT use the
  "couldn't load" treatment of FR-019, and the count it shows MUST be the true member count.
- **FR-012** Social and WhatsApp links MUST be reachable from the first screen, not only from
  About, and MUST be labelled as sport/region groups rather than as the club's own channel.
- **FR-013** Rankings MUST use only real `club_rankings` fields — points, wins, losses, MVP
  count — with an honest empty state. (`club-model` §6)

### Reachability

- **FR-014** No navigation surface MUST be hidden from a viewer permitted to create the thing
  it holds. (Principle IX; supersedes `club-model` §3.2 — see §9)
- **FR-015** Every empty section on such a surface MUST name the next concrete action for its
  viewer, and that action MUST link to a route that exists.
- **FR-016** Creation actions MUST be offered to owners and admins: run a league, run a
  tournament, post an announcement, schedule a session, and enter a team in a Team League
  season on the club's behalf.
- **FR-017** Every link this page renders MUST resolve to an existing route. Verified as
  existing today: `/clubs/{id}/manage`, `/clubs/{id}/room`, `/leagues/new`, `/leagues`,
  `/leagues/{id}`, `/leagues/{id}/register/{seasonId}`, `/tournaments/new`,
  `/tournaments/{id}`, `/tournaments/{id}/register`.
- **FR-017a** No standalone club-team creation route exists. The team action MUST therefore
  route into the existing season registration flow, which MUST carry the club claim of
  FR-010b. This spec does not add a club-owned team entity that persists across seasons.

### Data honesty

- **FR-018** Every read backing this page MUST capture its error. A discarded error is a
  defect. (Principle V)
- **FR-019** A failed read MUST render as "couldn't load" with a retry, never as an empty
  list or a zero count.
- **FR-019a** Section unavailability MUST distinguish three distinct causes: `unshipped`
  (schema/column not yet migrated; renders "Not available yet"), `failed` (database error or
  network failure; renders "Couldn't load" + retry), and `restricted` (silent row-level RLS
  filtering when viewer lacks authority; renders "Restricted access"). An authority-gated
  table MUST NOT render as an honest empty state for unauthorized viewers.
- **FR-020** One failed read MUST NOT blank the sections whose reads succeeded.
- **FR-021** A genuinely empty result MUST be visually and textually distinguishable from a
  failed or restricted one.

### Money

- **FR-022** No price, plan, payment sheet or paid CTA MUST render on a non-community row, in
  any section including About. (Principle X; `club-model` §3.1, §3.4)
- **FR-023** Payability MUST be decided once, at a single guard the whole page derives from,
  and MUST NOT be re-derived per section. (Principle X)
- **FR-024** Where a price is permitted, `club-model` §5 governs it in full. This spec adds
  no pricing, disclosure, renewal, refund, recipient or platform-fee behaviour.

---

## 5. Primary action state table

Primary labels are inherited verbatim from `club-model` §4 (binding under its AC6) and are
unchanged. This spec adds the owner row, which the upstream table did not cover, and renames
the owner control to `Manage club` — the single amendment recorded in §9.

| Priority | Preconditions | Label | Secondary |
|---:|---|---|---|
| 0 | Authority indeterminate — a required read failed | *none* | Retry |
| 1 | Viewer owns the community club (`clubs.owner_id`) | `Enter club room` | `Manage club` |
| 2 | Viewer is an admin of the club | `Enter club room` | `Manage club` |
| 3 | Viewer is a member | `Enter club room` | — |
| 4 | Not a member; `join_policy='closed'` or not recruiting | `Closed` (disabled) | — |
| 5 | Not a member; join request pending | `Requested` (disabled) | `Withdraw` |
| 6 | Community row with valid active positive-priced plan | `View membership` | — |
| 7 | Not a member; `join_policy='request'` | `Request to join` | — |
| 8 | Not a member; free admission open | `Join free` | — |

---

## 6. Key entities

| Entity | Role on this page |
|---|---|
| Club | Identity, classification, ownership, recruiting state |
| Club member | Roster row; supplies captain / vice-captain / admin roles |
| Session | Next session — date, venue, capacity, join |
| League | A competition the club runs; `format` distinguishes Flex from Team |
| Flex player | A member representing this club in a Flex season |
| League team | A team in a season of a league; carries the club it represents (§2.1) |
| Tournament | A club tournament, or a playoff when it closes a season |
| Club ranking | Points, wins, losses, MVP count |
| Announcement | Club notice, pinned first |
| Membership plan | Paid layer, governed by `club-model` §5 |

---

## 7. Success criteria

- **SC-001** An owner opening their own club is never offered admission to it — 0 occurrences
  across every community club, including clubs whose owner has no membership row.
- **SC-002** From the first screen, without opening a tab, a member can identify the club, the
  next session, and every competition the club is connected to.
- **SC-003** An owner of a brand-new empty club can reach the creation flow for a session, an
  announcement, a league and a tournament within one interaction from the club page.
- **SC-004** Every empty section states what to do next; 0 sections render as blank space.
- **SC-005** When a read is rejected, the viewer is told that section failed; 0 rejected reads
  present as a zero or an empty list.
- **SC-006** A failure in any one section leaves the other sections rendered.
- **SC-007** 0 prices, plans or payment controls appear on any directory row, in any section.
- **SC-008** Every link on the page resolves; 0 dead destinations.
- **SC-009** The header occupies no more vertical space than its content requires — a club
  with no image shows no reserved empty banner.
- **SC-010** Nothing this page reports contradicts `club-model` §4 labels or §5 disclosure.
- **SC-011** Every team representing the club appears on its page, whoever organises the
  league — a club fielding a team in an ILWIR-run league sees that team on its own page.
- **SC-012** No team is shown as representing a club its captain does not belong to; 0
  affiliations are created by backfill for teams in leagues no club runs.
- **SC-013** A signed-out viewer can see how large a club is and who leads it, and cannot
  enumerate its members; 0 non-leader member identities reach a non-member viewer.
- **SC-014** A visitor who joins a club gains the full roster on the same page without any
  other section changing.

---

## 8. Assumptions

1. **Owner is a member for CTA purposes.** An owner recognised via `owner_id` alone gets the
   member primary action (`Enter club room`), consistent with `club-model` §4 priority 1.
   This spec does not create or backfill the missing `club_members` row; that is a data
   question, not a presentation one.
2. **Directory rows keep their existing presentation.** The dashboard is a community-club
   surface. Directory hubs keep Overview / Sessions / Rankings / About unchanged.
3. **Header image behaviour.** When a real club image exists the header may present it; the
   collapse applies only to the no-image case. No new image field is introduced.
4. **WhatsApp copy.** Presented as sport/region groups, since the match is on `sport_id` and
   `region`. No club-owned channel is claimed.
5. **Already fixed in `main` (`09a65b33b`), excluded from this spec.** Owner/admin-visible
   Competitions and Announcements tabs at zero, and the hub paywall guard, are implemented.
   The published build lags; those need a republish, not a code change (Principle I).
6. **Exactly one schema change.** Every requirement is satisfiable against the columns in §2
   except the Teams group, which requires `league_teams.club_id` (§2.1). No other column,
   table, enum or flag is introduced.
7. **A team's club is claimed at registration, not inherited.** The captain names the club
   when entering a season, as a Flex player already does. Inheriting from `leagues.club_id`
   applies only to the one-time backfill of FR-010c.
8. **Independent teams stay first-class.** A null `club_id` is the normal state for a team
   whose captain represents no club, and must never render as an error or a gap.

---

## 9. Where this spec supersedes `club-model`

### 9.1 Empty surfaces stay visible for owners

`club-model` §3.2 permits a community club to hide tabs with no real data "using the existing
visibility convention". Constitution v1.1.0 Principle IX forbids hiding a surface from a
viewer permitted to create in it.

**Resolution: the constitution wins, narrowly.** Empty surfaces stay visible for owners and
admins; they may still be hidden for viewers who cannot create in them. This is not a new
position — the code in `main` already keeps Competitions and Announcements visible at zero
for owner/admin. This spec extends the same rule to the remaining creatable surfaces and
records it so the two documents stop disagreeing.

### 9.2 One label amended

`club-model` §3.2 names the owner control `Manage console`. It is renamed **`Manage club`**.
This is a rename of an owner-only secondary control, not a change to the §4 CTA table: every
primary label in that table — `Enter club room`, `Closed`, `Requested`, `View membership`,
`Request to join`, `Join free` — is untouched, and AC6 continues to bind them verbatim.

`club-model` §3.2 MUST be edited to read `Manage club` in the same change that implements
this spec, so the two documents do not disagree.

Everything else in `club-model` — classification, CTA labels, payment disclosure, ranking
contract, and the AC1–AC8 acceptance criteria — is unchanged and binding here.

---

## 10. Clarifications

### Session 2026-09-01

- Q: Should the club page show Team League teams only for leagues the club runs, or every team
  representing the club? → A: Every team representing the club, including teams in leagues
  organised by another club or by ILWIR. Adds `league_teams.club_id`.
- Q: What are the owner's action labels, given `club-model` §4 binds the primary CTA verbatim?
  → A: `Enter club room` primary for owner and member alike; `Manage club` as the owner's
  secondary control, renamed from `Manage console`.
- Q: How much of the club should a signed-out or non-member viewer see? → A: Identity, next
  session, competitions, rankings, announcements and social links, plus roster count and
  captain/vice-captain only. The full member list requires membership.

The three entries below record what each answer changed.

### Q1 — Team League teams on the club page · answered 2026-09-01

`league_teams` had no `club_id`, so a club could reach teams only through leagues it ran.

**Answer: add `league_teams.club_id` and show every team representing the club, including
teams playing in leagues organised by another club or by ILWIR.** A club's identity travels
with its teams into competitions it does not own.

Consequences: §2.1 (new link), FR-010a–c, FR-016, FR-017a, SC-011, SC-012, assumptions 6–8.
The migration itself is owner-gated under Principle VI.

### Q2 — Owner action labels · answered 2026-09-01

**Answer: `Enter club room` is the primary action for owner and member alike; `Manage club`
is the owner's secondary control.** `Manage console` is renamed to `Manage club`; the §4 CTA
table is untouched. `Edit club` is not introduced as a separate action — editing lives behind
`Manage club`.

Consequences: §5 state table, §9.2, and the required edit to `club-model` §3.2.

### Q3 — Non-member visibility · answered 2026-09-01

The spec listed what a visitor sees in §3.3 but never said whether the roster was part of it.
The roster joins `profiles`, the table Principle III governs by column grant.

**Answer: non-members see identity, next session, competitions, rankings, announcements and
social links, plus the roster count and captain/vice-captain only.** The full member list is
a membership benefit. Private-club behaviour (`clubs.is_public = false`) was not decided and
is listed as outstanding in §12.

Consequences: §3.3, FR-011a–c, SC-013, SC-014.

---

## 11. Dependencies

- `specs/club-model/spec.md` — upstream contract, authoritative on overlap. Requires the one
  label edit recorded in §9.2.
- Constitution v1.1.0 — Principles III, V, VI, VIII, IX, X.
- The routes listed in FR-017 must continue to exist.
- **`league_teams.club_id` migration (§2.1).** Blocks the Teams group only; every other
  requirement ships without it. Applying it to production is the owner's action, not the
  implementer's (Principle VI).
- The confirmed data-layer defects are in scope for this feature: authority derived without
  `owner_id`, and the discarded-error fan-out behind the page.

---

## 12. Outstanding — decide during planning

None of these block planning; each has a workable default that planning should confirm rather
than assume silently.

1. **Private clubs (`clubs.is_public = false`).** FR-011a governs non-member roster visibility
   everywhere, but the spec says nothing about whether a non-public club restricts the rest of
   its page. Default: no additional restriction beyond what RLS already enforces.
2. **Team lifecycle on the club page.** `league_teams.status` includes at least `confirmed`.
   Which statuses surface — pending, withdrawn, eliminated — is undecided. Default: show
   confirmed teams, and label anything else with its status rather than hiding it.
3. **Team club-claim mutability.** Whether a team may change or drop its `club_id` after a
   season starts, and whether two teams in one season may claim the same club, is undecided.
   Default: the claim is set at registration and immutable for that season; a club may field
   more than one team.
4. **List lengths.** How many teams, leagues, tournaments, members and announcements appear
   before truncation. Default: mirror the limits the existing reads already use.
5. **Loading state.** Not specified. Default: per-section, consistent with the per-section
   failure handling of FR-020.

The three routes that render a club were checked and are **not** ambiguous: this spec targets
the in-app surface. `/club/{slug}` and `/{locale}/club/{slug}` are public SEO pages on the
separate `getPublicClub` read path and are out of scope.
