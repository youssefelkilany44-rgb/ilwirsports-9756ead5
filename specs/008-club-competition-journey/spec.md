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

**[NEEDS CLARIFICATION: participation model]** Should a club enter a league as a single club
team — one roster representing the club — or should the club act as a hub from which several
teams may enter? The data supports either; the answer changes the join UI and the roster
rules.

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
