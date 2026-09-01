# Feature Specification: ILWIR Experience Expansion

**Feature**: `004-ilwir-experience-expansion` · **Created**: 2026-09-01
**Status**: specification. Not planned into tasks. **Nothing here is implemented.**
**Companion**: `research.md` (the source audit this specification is built on)

---

## 1. Why this feature exists, and why it is smaller than it looks

The brief listed nine areas and roughly two hundred capabilities. The source audit
(`research.md`) found that **most of them already exist**: 300 routes, 116 of them admin,
with sessions, tournaments, privacy, reporting, referrals, waitlists, disputes and prayer
features all substantially built.

So this feature is not an expansion. It is three things:

1. **One shipped lie to remove** — club chat renders a live-looking composer that
   silently destroys every message (`research.md` R2).
2. **Five genuine zeros to close** — co-hosts, promotion/relegation, team identity, club
   verification, club history.
3. **Twelve mature areas to verify rather than rebuild** — where the work is *reading the
   flow*, not writing new code.

**The single most important rule in this document**: an area in group 3 must not be
rebuilt. Rewriting a working waitlist because nobody read it is how a dense app becomes a
broken one.

---

## 2. Scope classification

Every capability from the brief is placed in exactly one bucket. Confidence tags come
from `research.md`'s method table: **[src]** read line by line · **[schema]** read from
`types.ts` · **[grep]** inferred from keyword density, presence only.

### 2.1 Already implemented — verify, do not rebuild

Sessions discovery, map and list view, filters, RSVP, waitlists, attendance
confirmation, recurring sessions, venue details, navigation handoff, weather,
indoor/outdoor state, prayer/qibla/mosque, session chat, session payment and receipt,
cancellation, no-show handling, reminders, recap **[grep]** · tournaments registration,
approval, seeding, brackets, live scores, match scheduling, score correction, disputes,
MVP voting **[grep]** · privacy controls, member visibility, blocking, reporting,
moderation, notification preferences, data export, data deletion **[grep]** · invite
links, referral flows, shareable join links **[grep]** · trending, recommendations
**[grep]** · memberships Free / ILWIR+ / Pro / Elite, billing, playbook **[grep]** ·
club creation, announcements, member directory, roles, sponsors, social links, join
requests **[src, from `001`]** · achievements, leaderboards, rewards **[grep]**

### 2.2 Partially implemented

| Capability | What exists | What is missing |
|---|---|---|
| Club room | Route, announcements, pinned announcement **[src]** | The chat half is fake — see 2.4 |
| Club sections | 8 of 17 render; 6 more need wiring only **[src, `001` R8]** | Verification and history have no source |
| Team registration | Teams exist inside a league season **[schema]** | No identity outside it |
| Divisions | Assigned at registration by `pickSmartDivision` **[src]** | Never change after results |
| Club paid products | `club_membership_plans` table **[schema]** | Disclosure columns pending migration M2 in `001` |

### 2.3 Missing

Session co-hosts · promotion and relegation · team directory · league-independent team
profile · club verification · club-level history and achievements · public read-only club
feed · club logo and cover upload flow (creation exists; upload path unverified)

### 2.4 Broken

**Club chat.** `src/routes/clubs_.$clubId.room.tsx` ships a message input with no state
binding, a Send button with no `onClick`, a "Live" badge, and copy promising delivery —
over a schema with no club chat table **[src]**. Every message a member types is
destroyed silently.

### 2.5 Future candidate — not specified here

Matchday mode · season progress visualisation · qualification countdown · club identity
animations · shareable result cards · streaks · milestones · personalised next-action
cards · respectful social proof · worldwide travel discovery · language-aware discovery
ranking

### 2.6 Rejected or out of scope

| Item | Why |
|---|---|
| Copying any external product's branding, layout, wording, or business model | Owner instruction, 2026-09-01. Inspiration only |
| Building club chat's backend here | It is `specs/002-club-chat/`. This feature only stops the false surface |
| Rebuilding any 2.1 capability | Directly forbidden by §1 rule |
| Live payment credentials | HitPay stays sandbox. Standing constraint |
| Age and safeguarding policy design | Requires legal input, not engineering specification |

---

## 3. Requirements

Each requirement carries the eleven fields the owner required. Where a field is genuinely
not applicable the entry reads **none**, never blank.

### FR-E01 — Stop the false club chat surface

- **User journey**: A club member opens the club room, sees a chat composer, types a
  message, and taps Send.
- **Route**: `/clubs/:clubId/room` — `src/routes/clubs_.$clubId.room.tsx`
- **Input**: Free text in the composer; a tap on Send.
- **Output**: Today, nothing — the message is destroyed. Required: the composer, the Send
  button, the "Live" badge, and the delivery-promising copy are **removed**, replaced by
  an honest unavailable state naming club chat as not yet available.
- **Permission**: Club member. Unchanged.
- **Database dependency**: **none** — that is the point. No table exists.
- **Payment dependency**: none.
- **Notification dependency**: none.
- **Acceptance criteria**: No composer, no Send control, and no "Live" badge render on
  the club room. No copy asserts message delivery. The section states plainly that club
  chat is not available yet. No control on the surface accepts input it cannot persist.
- **Verification command**:
  `grep -nE "aria-label=\"Send\"|Live|warming up" "src/routes/clubs_.\$clubId.room.tsx"` → zero matches
- **Browser evidence**: Required. Screenshot of the club room showing the honest state
  and no composer.

### FR-E02 — No control may accept input it cannot persist

- **User journey**: Any user, on any surface, interacting with any control.
- **Route**: Repository-wide.
- **Input**: Any user input.
- **Output**: Either persistence, or a visible failure. Never silent destruction.
- **Permission**: none.
- **Database dependency**: none.
- **Payment dependency**: none.
- **Notification dependency**: none.
- **Acceptance criteria**: A test asserts that every submit-style control in the club and
  session surfaces has a bound handler. A control with `whileTap` animation and no
  `onClick` fails.
- **Verification command**: `npx vitest run --project unit -t "control has a handler"`
- **Browser evidence**: Not required — this is a static guarantee.

### FR-E03 — Club chat's real state is recorded, not implied

- **User journey**: An owner or agent reads `specs/002-club-chat/` to plan the build.
- **Route**: none — specification only.
- **Input**: none.
- **Output**: `specs/002-club-chat/spec.md` records that a misleading front end shipped
  before the backend, and that FR-E01 removed it.
- **Permission**: none. **Database/payment/notification dependency**: none.
- **Acceptance criteria**: `002` names the false surface and its removal.
- **Verification command**: `grep -c "clubs_.\$clubId.room" specs/002-club-chat/spec.md` → at least 1
- **Browser evidence**: none.

### FR-E10 — Session co-hosts

- **User journey**: A host opens session settings, invites another member as co-host, and
  that member gains the delegated host powers. The host can revoke at any time.
- **Route**: `/sessions/:sessionId/settings` — `src/routes/sessions_.$sessionId.settings.tsx`
- **Input**: A member selection; a grant or revoke action.
- **Output**: A co-host record; the co-host sees host controls scoped by E6's answer.
- **Permission**: Only the session host may grant or revoke. A co-host may not grant
  another co-host.
- **Database dependency**: **New table required** — no `co_host` concept exists in the
  schema. Owner-gated migration. RLS required before use (Principle III).
- **Payment dependency**: none. A co-host must **not** inherit payout rights.
- **Notification dependency**: The invited member is notified. Quiet hours are evaluated
  in Kuala Lumpur time, not UTC.
- **Acceptance criteria**: Host grants and revokes successfully. A co-host can perform
  exactly the delegated subset and no more. A revoked co-host loses access immediately.
  A co-host cannot delete the session or reach payouts.
- **Verification command**: `npx vitest run --project unit -t "session co-host"`
- **Browser evidence**: Required. Session settings rendered as host and as co-host.
- **Blocked on**: E6.

### FR-E20 — Division promotion and relegation

- **User journey**: A season closes. Standings decide who moves up and who moves down.
  Every affected player sees what happened to them and why.
- **Route**: `/leagues/:leagueId` and the season close path.
- **Input**: Final standings at season close.
- **Output**: A recorded division movement per player, with the standing that caused it.
- **Permission**: ILWIR staff own official competition (Principle XIII). Whether movement
  is automatic or staff-approved is E2.
- **Database dependency**: A division-movement record. `pickSmartDivision`
  (`src/lib/flex-leagues.functions.ts:315`) assigns at registration only and is **not** a
  movement engine. Owner-gated migration.
- **Payment dependency**: none. Movement must never be purchasable — it would compromise
  competition integrity.
- **Notification dependency**: Each affected player is notified, quiet hours in Kuala
  Lumpur time.
- **Acceptance criteria**: Movement is deterministic from published standings and
  reproducible. A player can see the standing that moved them. Re-running season close is
  idempotent and never double-moves.
- **Verification command**: `npx vitest run --project unit -t "promotion relegation"`
- **Browser evidence**: Required. A player's division change visible after a closed season.
- **Blocked on**: E2.

### FR-E30 — Team directory and team profile

- **User journey**: A player browses teams, filters by sport and location, opens a team,
  and sees its identity, roster, record, and club affiliation.
- **Route**: New — `/teams` and `/teams/:teamId`.
- **Input**: Search text; sport and location filters.
- **Output**: A team list and a team profile.
- **Permission**: Public read for public teams. Roster detail follows the same reduced
  view rule as the club roster — a visitor sees a count and leaders, a member sees the list.
- **Database dependency**: `league_teams` exists **[schema]**. Club affiliation depends on
  migration M3 in `001`, which is **written and unapplied**. No new table if E3 answers
  "identity within a season"; a new table if it answers "independent identity".
- **Payment dependency**: none.
- **Notification dependency**: none.
- **Acceptance criteria**: A team is reachable without knowing its league. An
  RLS-filtered empty roster renders `restricted`, never an empty list implying the team
  has no players (`001` contract C2, `trustEmpty: false`).
- **Verification command**: `npx vitest run --project unit -t "team directory"`
- **Browser evidence**: Required. Directory and profile at 360 px and desktop.
- **Blocked on**: E3, and migration M3.

### FR-E40 — Club verification

- **Blocked on E4 and not specifiable until it is answered.** No `verified` column exists
  on `clubs`, and `featured` means something else. Displaying verification without a
  stored source would be fabricated status — Principle V. Canonical club section 3 omits
  the verification claim until E4 is answered.

### FR-E50 — Club history and achievements

- **Blocked on E5 and not specifiable until it is answered.** `achievements` and
  `user_achievements` are per user; no club-level honours record exists. Canonical club
  section 15 has no source. Deriving club history from member achievements would
  attribute individual honours to a club — a fabrication.

### FR-E60 to FR-E71 — Verification requirements for mature areas

For each area below the requirement is identical, so it is stated once and applied
twelve times. **No code is written unless a defect is found.**

- **User journey**: Varies by area.
- **Route**: Varies by area.
- **Input / Output**: The flow's own.
- **Permission**: The flow's own; the audit records what it is.
- **Database / payment / notification dependency**: Recorded by the audit, not assumed.
- **Acceptance criteria**: The flow is read end to end and classified
  complete / partial / broken / duplicated / missing / unverified, with every claim citing
  `file:line`. A flow that was not read is `unverified`, never `complete`. A defect found
  becomes its own requirement; it is not fixed inline.
- **Verification command**: `grep -cE "[a-zA-Z0-9_.$-]+\.(ts|tsx):[0-9]+" specs/004-ilwir-experience-expansion/flow-audit.md`
- **Browser evidence**: Required only for a defect that is visible to a user.

| # | Area | Primary route |
|---|---|---|
| FR-E60 | Waitlists | `/sessions/:sessionId` |
| FR-E61 | No-show handling | `/sessions/:sessionId/host` |
| FR-E62 | Recurring sessions | `/sessions/new` |
| FR-E63 | Session payment and receipt | `/sessions/:sessionId/payments` |
| FR-E64 | Tournament seeding and brackets | `/tournaments/:tournamentId` |
| FR-E65 | Score correction and disputes | `/tournaments/:tournamentId/matches/:matchId` |
| FR-E66 | Withdrawals and replacements | `/leagues/:leagueId/console` |
| FR-E67 | Referral and invite | `/invite/:code`, `/join/:slug`, `/ref/:handle` |
| FR-E68 | Trending and recommendations | `/discover` |
| FR-E69 | Privacy, blocking, reporting | `/settings/privacy/*`, `/my-reports` |
| FR-E70 | Notification preferences and quiet hours | `/settings/notification-preferences` |
| FR-E71 | Prayer, qibla, mosque | `/sessions/:sessionId/info` |

---

## 4. Cross-cutting constraints

- **CC-1 Honesty over completeness.** An honest unavailable state always beats a
  convincing fake. FR-E01 exists because this was violated.
- **CC-2 No fabricated status.** Verification, honours, and history require a stored
  source or they are not displayed (Principle V).
- **CC-3 RLS before use.** Every new table gets a policy in the same migration
  (Principle III).
- **CC-4 Owner-gated migrations.** Files are written here; only the owner applies them
  (Principle VI).
- **CC-5 Sandbox only.** HitPay stays in sandbox. No live credential is entered,
  invented, changed, or committed.
- **CC-6 Seven locales, two RTL.** Every string added reaches en, ms, ar, id, tr, ur, fr.
  Arabic and Urdu are RTL.
- **CC-7 Motion is purposeful.** Reduced motion gets a static fallback conveying the same
  information — not the animation deleted. Motion never hides price, capacity, permission
  state, or failure.
- **CC-8 Kuala Lumpur time.** Quiet hours and day boundaries are local, never UTC.

---

## 5. Success criteria

- **SC-1** No control anywhere in the club or session surfaces accepts input it cannot
  persist. Measured by FR-E02's test.
- **SC-2** All twelve mature areas are classified with `file:line` citations, and the
  count of `unverified` verdicts is stated rather than hidden.
- **SC-3** Each of the five zeros either ships with a stored source and an RLS policy, or
  is explicitly deferred with its blocking question named.
- **SC-4** No capability in §2.1 is rewritten.
- **SC-5** The unit suite does not fall below its baseline of **4,672** passing.

---

## 6. Clarifications needed before planning

`research.md` opens E1–E6. **E1, E2, E3 and E6 block requirements in this document.** E4
and E5 block FR-E40 and FR-E50 entirely, which is why those two are written as blocked
rather than specified.

---

## 6b. Clarifications — Session 2026-09-01

All six questions answered by the owner. These decisions are binding.

- **E1 — Club chat.** Remove the fake surface **now**. The composer and Send button must
  not appear functional while messages are discarded. Show an honest "coming soon" or
  unavailable state until `specs/002-club-chat/` ships. **Do not claim Live, Realtime, or
  successful sending.** → FR-E01 unblocked.
- **E2 — Promotion and relegation.** Calculated **automatically** at season close;
  **ILWIR staff approve and publish** before movement is final. Staff override requires a
  reason and an audit log. → FR-E20 unblocked.
- **E3 — Team identity.** A team has identity **independent of a season**: crest, name,
  location, captain, manager, roster, history, statistics, upcoming and past matches. For
  MVP the team is **created through open-season registration** — season selection first,
  team record and season-registration record created together. Season registration is a
  **separate participation record**. Ending a season must not destroy team identity. No
  orphan competition entries, no uncontrolled season-less creation. → FR-E30 unblocked;
  reconciles with `001` FR-118.
- **E4 — Club verification.** Granted **only by ILWIR staff**. A club owner may never
  self-verify. **No verified badge renders** until the field, rules, badge and audit
  workflow all exist. `featured` must never be treated as verified. → FR-E40 unblocked as
  a build, still gated on the workflow.
- **E5 — Club history and achievements.** Derived **only from verified ILWIR records**:
  completed seasons, confirmed matches, tournament results, playoff qualification, awards,
  honours. Users may not fabricate official achievements. Manual stories and milestones
  may exist as **clearly labelled club content, separate from official honours**. →
  FR-E50 unblocked.
- **E6 — Co-hosts.** Restricted powers: manage attendance, approve or reject requests,
  post session updates, moderate session chat, help with check-in, edit permitted session
  details. **May not**: transfer ownership, delete the session, issue refunds, change
  payment recipients, alter official competition results, or bypass ILWIR staff controls.
  → FR-E10 unblocked.

### 6c. Score taxonomy — binding decision

Four separate scores. **None is ever used as another.** The existing XP system is
**preserved in full** — not deleted, renamed, narrowed, or replaced.

| # | Score | Covers | Never |
|---|---|---|---|
| 1 | **XP** | Sessions joined, attended, hosted; MVP; achievements; sharing; referrals; daily and Barakah streaks; weekly momentum and missions; levels; leaderboards; XP boosts; verified league participation; reward unlocks | Determines league placement |
| 2 | **Honours Points** | Flex League match performance, divisions, tiers, season ranking, competitive history, seeding, league awards | Redeemed into XP or store currency |
| 3 | **Team League standings points** | Wins, draws, losses, tie-breakers, promotion, relegation, playoff qualification | Mixed with personal XP or Honours |
| 4 | **Reward Points** | Store and reward currency only | Displayed as XP or Honours |

**`owner_points` is not a canonical metric** — it appears nowhere in the source
(`scoring-audit.md` S3) and must not be used.

**The defect this taxonomy exists to fix** is confirmed in `scoring-audit.md` S1:
`flex_honours` is an `xp_reason` enum value, and competitive Honours are written into
`xp_events` by `award_xp()` at
`supabase/migrations/20260824160000_flex_match_deuce_and_verify.sql:60,155-172` and again
at `20260830233000_fix_flex_notification_deep_links.sql:128,137`.

**Existing `xp_events` rows are real historical records and must not be renamed, deleted,
or reinterpreted in place** (S8).

The Flex rule is confirmed as implemented: win 5 · super-tie-break loss 3 · loss 0 ·
+1 per game won. **No tier coefficient exists** (S7); none is invented. Tiers identify
division eligibility only unless a coefficient is later specified explicitly.

### 6d. Automation-first season close — approved

The automated workflow must, in order: verify all required matches have confirmed
results · reject unresolved disputes · validate tie-breakers · calculate Honours Points ·
calculate Team League standings · calculate promotion and relegation · calculate playoff
qualification · create playoff brackets idempotently · update only eligible XP and Honours
ledgers · create a calculation snapshot · publish only after every validation passes ·
notify users **only after** successful publication.

Staff controls are **emergency and recovery controls, not the normal path**: pause
automation · inspect calculation snapshots · correct invalid source data · reverse
incorrect movement · regenerate playoffs safely · resend notifications. Each requires
actor, reason, timestamp, audit log, and a complete before/after history.

---

## 7. NOT DONE

- **Nothing in this specification is implemented.**
- No `tasks.md` exists, deliberately — the owner requires the task-count increase to be
  reported and approved first.
- FR-E40 and FR-E50 are not specifiable until E4 and E5 are answered.
- FR-E10, FR-E20, FR-E30 each depend on an unanswered question and a migration that does
  not exist.
- The twelve FR-E60..E71 areas are `unverified`. Their "likely built" status is grep
  density, not a read flow.
- No browser evidence was gathered for any statement here.
- The 116 admin routes are outside this specification's scope entirely.

---

## 7. Addendum — requirements raised after the task file (2026-09-02)

Six requirements were raised by the flow audit, by Agent 2's support-lane audit,
and by the owner's Q1 decision, all after `tasks.md` was authored. The analyze
pass found them uncovered; FR-E73 and FR-E74 existed in no file at all. Recorded
here so the project owns them, and tasked as T158–T165.

**FR-E72 — a failed refund write must fail the operation (HIGH)**
`src/lib/host-ops.functions.ts:755` updates `participant_payments.status` to
`refund_requested` and discards the error, while `payErr` and `evErr` in the same
function both throw. A failure returns `ok:true` after the append-only
`payment_refund_events` row is already written: the audit trail claims a refund
was requested, the payment never enters the settlement funnel, the player is not
refunded, and nothing surfaces it. The write must capture its error and fail.
Per clarify Q4 the mismatch must also be detectable by staff — any refund event
whose payment is not in `refund_requested` is a reconciliation exception.
*Verification*: `npx vitest run --project unit src/test/host-refund-status.test.ts`

**FR-E73 — public profile no-show count is always zero (MEDIUM)**
`src/lib/profile-full.functions.ts:91` evaluates `p.status === "no_show"`, but
`no_show` is not a member of the `participant_status` enum
(`joined | waitlist | left | kicked | attended`), and `markNoShow` leaves the row
as `joined` while writing an `attendance_audit_log` row. The comparison is
therefore always false and every public profile reports zero no-shows. Derive the
count from `attendance_audit_log` (`action = 'no_show'`) instead.
*Verification*: `npx vitest run --project unit src/test/profile-no-show-count.test.ts`

**FR-E74 — recurring sessions generate no occurrences (MEDIUM)**
`sessions.recurrence_rule` is captured by the wizard, editable by the host, and
rendered as a badge, but no scheduler, cron, or server path creates future
occurrences from it. A recurring session is presently a label on a single event.
Either generate occurrences or state plainly in the UI that the value is
descriptive — Principle V forbids a badge that implies behaviour that does not
exist.
*Verification*: `npx vitest run --project unit src/test/recurring-sessions.test.ts`

**FR-E75 — team withdrawal must not orphan bracket references (HIGH)**
`src/lib/tournaments.functions.ts:140` performs an unchecked raw `delete()` on
`tournament_teams` with no check for a live tournament or generated matches,
leaving dangling `tournament_matches` references and no bye advancement or
replacement path. Withdrawal must refuse deletion once a bracket exists,
transition the team to a withdrawn state, and advance the opponent by bye.
*Verification*: `npx vitest run --project unit src/test/tournament-withdraw.test.ts`

**FR-E76 — reconciliation proof that Honours never mints currency (HIGH)**
From the owner's Q1 cutover (rule 6): a standing test asserts that inserting an
`xp_events` row with `reason = 'flex_honours'` produces **zero** new
`reward_points_ledger` rows and **zero** `boost_bonus` companion rows. Both
guards are required — excluding `flex_honours` from `trg_xp_to_reward_points`
alone leaves `xp_events_apply_boost` writing a companion row that mints on its
own. The test must fail loudly if either trigger is widened again.
*Verification*: `npx vitest run --project unit src/test/honours-reward-reconciliation.test.ts`

**FR-E77 — Honours awards are idempotent and explainable (MEDIUM)**
From the owner's Q1 cutover (rule 5): every Honours award is idempotent on a
stable key and carries metadata naming the match, the result, and the actor. An
award that cannot be explained cannot be audited; one that is not idempotent
double-counts on retry.
*Verification*: `npx vitest run --project unit src/test/honours-idempotency.test.ts`

### Owner decision recorded — Q1, 2026-09-02

Existing Reward Points minted from Honours are **accepted, not clawed back**.
Balances are preserved and the historical defect is recorded in the audit rather
than corrected. The six cutover rules in `clarify.md` §Q1 are binding from the
cutover forward. T041 is unblocked.
