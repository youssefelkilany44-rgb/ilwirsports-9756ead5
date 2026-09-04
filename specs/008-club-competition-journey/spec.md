# Spec 008 — Club & Competition User Journey

**Created:** 2026-09-03 · **Trigger:** owner walkthrough of the live club surface on `fb4abd437`
**Status:** specification only. Nothing here is claimed complete.

---

## 1. Why this spec exists

The owner walked the club surface on the deployed build and reported it "still feels like a
maze", and that a new user "will feel like, what is this, what is that". That is a journey
problem, not a component problem, so no existing spec owns it: 001 owns the club page
*contract*, 003 owns competition *operations*, 007 owns the admin operating system. Nothing
owns **the connective tissue between a club, its members, its sessions, and the competitions
it takes part in.**

### 1.1 Every reported defect was verified in code before being written down

| # | Owner's report | Verified | Evidence |
|---|---|---|---|
| 1 | "Post Announcement doesn't go to Make Announcement" | **CONFIRMED** | `src/lib/club-sections.ts:165` returns `{ label: "Post an announcement", to: /clubs/$clubId/manage }`. There is no club announcement composer route — only `admin.announcements.tsx`. The primary empty-state call to action lands on a settings page. |
| 2 | "New plan says SGD, should be MYR" | **CONFIRMED** | `src/routes/clubs_.$clubId.manage.tsx:73` hardcodes `currency: "SGD"`, while `competition-pricing.ts`, `entry-checkout.server.ts`, `flex-leagues.functions.ts` and `admin.functions.ts` all default to MYR. The club fee plan is the outlier. |
| 3 | "From Rankings I cannot get back to the club home" | **CONFIRMED** | `src/routes/clubs.$clubId.tsx` contains no back affordance. The only `ArrowLeft` handling is keyboard navigation *within* the tablist. |
| 4 | "Golden Week text looks bad, no contrast" | **CONFIRMED** | `src/components/sessions/GoldenWeekTeaser.tsx:69` sets `text-[10.5px] text-mist` over a three-stop gradient. 10.5px is below the app's own minimum body size, and the ground it sits on varies across the gradient. |
| 5 | "Clubs should be joining leagues" | **CONFIRMED as a gap** | `leagues.club_id` exists and records the club that *created* a league. There is no join path: no `joinLeague`, no club-league entry flow. A club can create a competition; it cannot enter one. |

The owner also asked whether the underlying idea might simply be wrong. It is not — but the
model is **half-built**, and the missing half is exactly the half a user looks for first.

---

## Clarifications

### Session 2026-09-04

- Q: Should a club enter a league as a single club team, or act as a hub from which several teams may enter? → A: **Neither — the question was already closed.** §9 records the owner's 2026-09-03 decision (store as B, present as A) and `src/lib/club-league-entry.ts` implements it. The `[NEEDS CLARIFICATION]` marker in §2 was a stale leftover that survived the decision.

**Verified in the repository at `19908ea4e`, not inferred.** `enterClubFirstTeam` creates one team
from the club name with no prompt. `addClubTeam` refuses a duplicate first entry with the message
*"This club has already entered this season — add another team instead"*. `withdrawClubTeam`
exists. Entry is gated to captain or vice-captain by `assertClubEntryRole`, which throws for every
other role. `readCommunityClub` refuses a directory hub, so a club misclassified by the
`listing_kind` backfill cannot enter a competition at all — that is the mechanism behind
[[the club journey being half-built]], and it is now repairable through the admin control merged
at `8996258f9`.

**Process note.** This is the drift the clarify gate exists to catch, running in the direction
nobody watches: the spec said *open* while the decision was taken, written into the same file, and
shipped in code. **An unresolved marker is not proof that a question is unresolved.** Read the rest
of the spec and the implementation before asking a human anything.

**Carried forward, not a question.** Migration `20260903010000_league_teams_club_id.sql` records
that its own backfill set `league_teams.club_id = leagues.club_id`, equating the league organiser's
club with the team's represented club, and states it *"cannot be cleanly reversed without guessing"*
because no previous-state snapshot was written. Any team row whose `club_id` equals its league's
`club_id` may be a backfill artefact rather than a real affiliation. The migration ships the
diagnostic query; running it is an owner action.

---

## 2. The core model question

Today a club can **create** a league or tournament. Nothing lets a club **enter** one.
That is why the surface reads as a maze: the club page offers "Run tournament" and "Launch
league" — two organiser actions — to a member who arrived looking for something to join.

Three participation models are possible, and they are not mutually exclusive:

| Model | Meaning | Already possible? |
|---|---|---|
| **A. Club as organiser** | The club runs its own league or tournament | **Yes** — `leagues.club_id` |
| **B. Club as competitor** | The club enters a team into a league someone else runs | **No path exists** |
| **C. Member as competitor** | An individual member joins a Flex league on their own | Yes, unrelated to the club |

**B is the missing one**, and it is the one that makes a club feel like a club rather than a
folder. The `league_teams` table already exists and already carries a `club_id` column
(migration `20260903010000_league_teams_club_id.sql`), so the data model is **already shaped
for B** — only the journey is absent. This is a small build on an existing foundation, not a
redesign.

**RESOLVED — see §9.** The participation model question that stood here was answered by the
owner on 2026-09-03 and is implemented in `src/lib/club-league-entry.ts`. The answer is
**stored as B, presented as A**: the first entry auto-creates exactly one team named after the
club and asks nothing; `addClubTeam` opens a second and further teams only after a club has
entered once. The binding invariant is `UNIQUE (season_id, captain_user_id)` — **one team per
captain per season, not one per club** — and `league_teams.club_id` carries no unique
constraint, so the schema already permits many teams per club and needed no change.

**[DECIDED 2026-09-04 — Model B: Club as HUB of named teams]**
The FIRST entry auto-creates exactly one team named after the club and asks NOTHING (no team-selection input exists on that path); further teams are added explicitly ("Add another team"). A team picker appears in the join flow ONLY when the club already has more than one team. Single-team clubs render as a single entity without duplicate club/team names; multi-team clubs group by club first and team second (`Club · Team`).

---

## 3. User scenarios

**US1 — A member arrives at a club and knows what to do (P1).**
Landing on a club page, a member sees what the club is doing next and how to take part,
before seeing any organiser control.
*Acceptance:* the first screen answers "what can I do here" without scrolling into a
settings page.

**US2 — A club enters a competition (P1).**
A club captain finds an open league, enters the club, and every member can see the club is
competing.
*Acceptance:* a join path exists, is authorised, is audited, and the entry is visible from
both the club page and the league page.

**US3 — Navigation always has a way back (P1).**
From any club tab or child route, a user returns to the club home in one action.
*Acceptance:* no club surface is a dead end.

**US4 — A club session reaches its members (P1).**
When a club creates a session, its members are notified and the session appears publicly.
*Acceptance:* creating a club session produces a member notification and a public listing,
both observable.

**US5 — Every empty state teaches (P2).**
An empty club section names what it is for and what to do next, and its call to action
performs that action.
*Acceptance:* no empty-state button navigates somewhere unrelated to its label.

**US6 — A club explains itself (P2).**
A club with no description still presents its identity and the ILWIR five pillars, rather
than the words "No description provided."

---

## 4. Functional requirements

### Journey and navigation

- **FR-001** Every club tab and child route provides a single-action return to the club home. No club surface is a dead end.
- **FR-002** An empty-state call to action performs the action its label names. Specifically, "Post an announcement" opens an announcement composer, not `/manage`.
- **FR-003** Build the club announcement composer, reachable from both the empty state and the announcements tab.
- **FR-004** The club page presents participation before administration: what a member can join or do sits above organiser controls. Organiser controls stay visible to those authorised, but do not lead the page.
- **FR-005** "Run tournament" and "Launch league" are labelled and grouped as organiser actions, visually distinct from any join action, so the two are never confused.

### Club as competitor

- **FR-006** A club can enter an open league using the existing `league_teams.club_id` relationship. The entry is authorised (captain or vice-captain), audited, and reversible before the season starts.
- **FR-007** A league surface shows which clubs have entered, and a club surface shows which leagues it has entered. The link is navigable in both directions.
- **FR-008** A club member can see, from the club page, which competitions their club is in and what their own status is.

### Sessions and members

- **FR-009** A session created by a club is publicly listed like any other session.
- **FR-010** Creating a club session notifies club members through the existing notification path, respecting quiet hours and notification caps. Delivery is proven at the bell and inbox, not only by a row in a table.

### Identity and presentation

- **FR-011** A club with no description presents its identity and the ILWIR five pillars — Iman, Leadership, Workrate, Ikhlas, Respect — rather than "No description provided." The pillars are presented as ILWIR's shared standard, clearly not club-authored, and no description the club did not write is ever fabricated.
- **FR-012** Club fee plans default to **MYR**, matching every other pricing surface. `clubs_.$clubId.manage.tsx:73` is the defect.
- **FR-013** The manage console's four tabs — Members, Earnings, Create, Settings — each state their purpose in one line, so an operator knows which they need without opening all four.

### Visual quality

- **FR-014** Golden Week meets the app's own contrast and minimum-size standards: no body text below the established minimum, and computed contrast at WCAG 2.1 AA measured against the actual gradient stop behind it, not an assumed flat ground.
- **FR-015** Motion on Golden Week and any celebratory surface is purposeful, brief, and fully disabled under `prefers-reduced-motion`.

---

## 5. Success criteria

- **SC-001** A first-time member landing on a club page can state, unprompted, one thing they can do next.
- **SC-002** Zero club surfaces are dead ends — every one returns to club home in a single action.
- **SC-003** Zero empty-state buttons navigate somewhere unrelated to their label.
- **SC-004** A club captain enters an open league without assistance, and both surfaces show the entry.
- **SC-005** A club session reaches every member through the bell and inbox, observed, not inferred.
- **SC-006** Every price shown on a club surface is in MYR.
- **SC-007** Golden Week passes contrast and minimum-size checks measured against the real gradient.

---

## 6. Out of scope

Competition operations (spec 003), the admin operating system (spec 007), Store commerce
(spec 006), and the club page section contract (spec 001 — 008 changes the *journey between*
sections, not the contract of a section). Live HitPay. Any change to the XP engine.

## 7. Constraints

Constitution and `progress.txt` §N apply unchanged: obsidian/gold/emerald; `display_tier` is
visual only and never gating logic; worship is never paywalled; membership is never an entry
fee; no QR means no competition points; never disable RLS; nothing fabricated.

---

## 9. RESOLVED — the participation model (owner decision, 2026-09-03)

**Decision: Model B — the club is a hub that enters named teams — with a one-team default
that never asks the question until a second team exists.**

### 9.1 Why, from what actually won the market

The two apps that dominate this category did not choose. **TeamSnap supports both a single-team
setup and larger organisations managing multiple teams under one umbrella.** **Spond** ships a
deliberate *dual layer* — a club dashboard over the teams — described as serving "both the coach
on the ground and the treasurer managing the books." The published failure they both name is the
opposite of over-modelling: a communication-first app used by a multi-team club produces
**multiple disconnected app instances**, which is exactly the "maze" the owner reported.

So the market answer is not A or B. It is **B underneath, A on the surface.**

### 9.2 The conversion argument, stated plainly

A picker with one option is friction. A picker with several is power. Model A (one club = one
team) removes the decision but caps the club the day it fields a second side, and re-modelling
later is a migration. Model B removes the cap but taxes every first-time captain with a choice
they cannot yet make.

**Take both:** store as B, present as A until the second team exists.

- On a club's **first** competition entry, ILWIR creates one team automatically, named after the
  club, and enters it. The captain is asked **nothing**.
- A "add another team" affordance appears **only** once a club has entered at least one
  competition, and only to a captain or vice-captain.
- The moment a second team exists, the join flow gains a team picker. Never before.

This is the same shape as the club page fix in §2: participation before administration. A team
picker shown to someone who has never entered a competition *is* administration.

### 9.3 What this settles

| Question | Answer |
|---|---|
| Cardinality of `league_teams.club_id` | **Many** rows per club permitted; the schema already allows it, no migration |
| First-entry UX | Auto-create one team named after the club; zero questions |
| Roster pool | Club membership is the default pool for the auto-created team; additional teams draw from the same pool |
| Who may enter | Captain or vice-captain only, authorised server-side, audited, reversible before season start |
| When the picker appears | Only after a second team exists — never on first entry |

### 9.4 Consequences for the blocked tasks

T007-T010 are **unblocked**. Their acceptance is amended by this section:

- **T007** creates the entry server function **and** the auto-create-one-team-on-first-entry
  path. The single-team case must require no user input beyond "enter".
- **T008**'s join affordance renders without a team picker on a club's first entry, and with one
  thereafter. Both states are required.
- **T009** shows entered clubs on the league surface and entered leagues on the club surface —
  by **club**, with the team named underneath, so a club with one team never reads as two things.
- **T010** shows a member their own status in their club's competitions, per team.

### 9.5 Additional requirements

- **FR-016** A club's first competition entry creates exactly one team, named after the club, with no team-selection step.
- **FR-017** A team picker appears in the join flow only when the club already has more than one team. A picker is never shown with a single option.
- **FR-018** "Add another team" is available only to a captain or vice-captain, and only after the club has entered at least one competition.
- **FR-019** Every surface that lists a club's competitions groups by club first and names the team second. A single-team club never renders as two separate entities.

### 9.6 Additional success criterion

- **SC-008** A club captain enters their first competition without making any decision about teams, and a club with two teams chooses between them — both observed, at 375px and desktop.

**Sources:** TeamSnap product positioning (single team and multi-team umbrella);
Spond Club dual-layer dashboard; the multi-team "disconnected app instances" failure mode
reported across club-management comparisons, 2026.
