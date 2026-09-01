# Feature Specification: Connected Competition Platform

**Feature Directory**: `specs/001-connected-competition-platform`
**Created**: 2026-09-01 · **Amended**: 2026-09-01 (owner decisions Q1–Q3 resolved)
**Baseline commit**: `67b6e5aa5` on `main`
**Parent plan**: `ILWIR_SPEC_KIT_EXECUTIVE_SUMMARY_PHASE_ROADMAP_2026-09-01.md` (Phases 0–10)
**Constitution**: `.specify/memory/constitution.md` v1.2.0
**Status**: Decisions resolved. Five source facts still unverified (§2.6). Ready for `/speckit.plan`
once the §12 diagnostic is run.

---

## 1. Why this specification exists

The roadmap defines eleven phases. This is the single specification covering all of
them, because the defects found while auditing are not confined to one phase — the
same three failure patterns recur across clubs, leagues, compete, and payments.

- **Pattern A — the silent zero.** A read fails or is filtered and the surface renders
  "nothing here". Constitution Principle V. Partly mitigated by `club-sections.ts`,
  which is why §2.1 can report real failures for the first time.
- **Pattern B — the half-read value.** A column holds three values and the code
  branches on two. `leagues.format` was read as flex-only in three places.
- **Pattern C — the English-only surface.** A feature ships and its strings never
  reach `i18n.tsx`. The Compete hub has **zero** translation keys across seven
  locales, two of them RTL.

---

## 2. Owner decisions (resolved 2026-09-01)

These are settled. They are requirements now, not options.

### D1 — Season completion: both triggers, one guard *(was Q1)*

Season completion supports **scheduled automatic processing AND ILWIR staff manual
close/retry**. An idempotency guard makes playoff generation and notification
dispatch un-duplicatable regardless of how many times either path fires.

### D2 — Tier discounts extend to competition fees *(was Q2)*

Pro and Elite receive **the same configured discount rules the Store already uses**
for league, Team League, and tournament fees.

The Store's rules, read from `src/lib/store-pricing.ts:8-14, 72-81`:

| Tier | Percentage |
|------|-----------|
| Elite | 10% |
| Pro | 5% |
| ILWIR+ | 0% |
| Free | 0% |

**Consequence to note:** "same rules as the Store" means **ILWIR+ receives no
competition discount**, because it receives none in the Store. Any membership page
implying otherwise must be corrected.

**Stacking:** discounts MUST NOT stack with promo codes. The Store's precedent is
that a fixed-amount or free-shipping promo *zeroes* the member percentage rather
than adding to it (`store-pricing.ts:74-76`). Competition pricing follows the same
mutual exclusion.

Free shipping does not port — it has no meaning for an entry fee.

Every competition payment summary MUST display: original fee, membership discount,
final amount, membership tier that earned it, and a receipt.

### D3 — Paid club membership is allowed, and is not an ILWIR tier *(was Q3)*

Paid club membership exists and is **separate** from Free / ILWIR+ / Pro / Elite.

**MVP money flow: payment goes directly to the club or organizer.** ILWIR does not
collect, does not remit, takes no platform fee, and performs no tax handling. Every
paid club surface must say so plainly.

**Not built in this scope:** marketplace payouts, remittance, tax handling, platform
fees. Deferred deliberately, not overlooked.

---

## Clarifications

### Session 2026-09-01

- Q: When a club owner taps `Create Team` on the club page, where should that take them? (FR-018, conflict X1) → A: Option A — build a club-scoped team wizard at `/clubs/:id/teams/new` that begins by selecting an eligible open season; the team is still created through season registration, and no orphan season-less teams are produced. **X1 resolved.**
- Q: How is the `club-model` contradiction on payment destination and new columns resolved? (conflict X2) → A: Amend `specs/club-model/spec.md` rather than let a contradiction stand. Its no-implied-migration rule is kept, with an explicit carve-out permitting this specification to introduce documented fields and migrations for club-to-team relationships, optional club membership products, payment recipient disclosure, competition representation, and audit/approval workflows. This spec is authoritative where the two overlap on those five subjects. **X2 resolved; amendment written into `club-model/spec.md`.**
- Q: Is club chat in scope for this specification? (FR-019) → A: No. Split into `specs/002-club-chat/`. Members-only by default, separate from announcements, owner-enabled, moderated, reportable, privacy-scoped search, documented retention, translated, and safe for blocked or removed members. A public read-only community feed may come later; public two-way chat is never the default.
- Q: What must session, map, weather, navigation, and prayer surfaces guarantee? → A: See §6 Phase 5b. Plain-language weather with explicit units and a visible toggle, forecast framing rather than guarantee, stale/unavailable states, a `Navigate` handoff that never fails silently, and prayer/qibla/mosque data that is optional, labelled approximate, and never presented as authoritative.
- Q: Which single section order is canonical for the club page, and how is it enforced? (FR-151) → A: The owner-specified seventeen-section order, now written into **FR-016**, implemented through one shared section configuration or shell that all eight viewer/data states render from. Both existing hardcoded orders in `clubs.$clubId.tsx` are replaced. **The FR-151 open decision is closed.**
- Q: Which moments get premium motion, and under what constraints? → A: Exactly eight — Flex League selection, Team League selection, tournament selection, map opening, session opening, `Make Golden` activation, successful RSVP or payment, and playoff qualification. Purposeful, non-blocking, reduced-motion-safe with an informative static fallback, low-power-mobile-safe, never obscuring price, capacity, permission state, or failure, and no decorative 3D that costs clarity. See §6 Cross-cutting — Premium motion.
- Q: How far do the OLOK observations translate into requirements? → A: Six organisational patterns — team directory, team profile, games and matches, position booking, payment summary, and the free-access model — become FR-124 to FR-129a and FR-032a. Structure only. No branding, palette, type, layout, or copy. See §14.
- Q: Is the `Make Golden` premium session state in scope? → A: Separately scoped. Specified in §6 Phase 5c as a future feature so its rules exist before anyone builds it; it changes presentation and discovery placement only, never payment or attendance truth.

---

## 3. Club membership model

**Clubs are free community spaces by default.** Free joining is the default and
remains so. Paid products appear only where a club has explicitly enabled them.

### 3.1 What a Free user can always do

Discover clubs · join free clubs · attend sessions · RSVP to activities · view public
announcements · meet other players · take part in free community chat · connect with
clubs anywhere in the world.

None of this requires a paid ILWIR tier. **Pro or Elite MUST NOT be required merely
to join a club.**

### 3.2 What ILWIR tiers unlock

| Tier | Unlocks |
|------|---------|
| Free | Join and participate in free clubs |
| ILWIR+ | Enhanced player and discovery benefits |
| Pro | Advanced club-management tools; a limited number of clubs |
| Elite | Unlimited or highest-level club management, branding, analytics, priority capabilities |

The tier gates **management and platform capability**, never basic participation.

### 3.3 What a club may optionally charge for

A club owner or authorised club administrator may configure: monthly or annual dues ·
private training · coaching · facility access · equipment access · team training ·
paid club events · verified club benefits · partner offers.

Each requires explicit enablement by the club. Absent that, no paid door renders
anywhere on that club — Constitution Principle X.

### 3.4 The five actions the UI must never blur

These are five different things and must never be presented as variations of one:

1. **Join free club** — free, immediate.
2. **Request to join private club** — free, needs approval.
3. **Buy optional club membership** — money to the club.
4. **Subscribe to ILWIR** — money to ILWIR.
5. **Manage a club using ILWIR subscription features** — capability, not admission.

---

## 4. Current-State Audit

Audited at `67b6e5aa5`. Each row states how it was checked. Rows in §2.6 were not
provable from source.

### 4.1 BROKEN — user-visible today

| ID | Finding | Evidence | Severity |
|----|---------|----------|----------|
| B1 | **Club page "Crew & Leadership" and "Club Rankings & Standings" fail for every viewer.** Both render the red "Couldn't load…". | Owner screenshot, 2026-09-01 + source | CRITICAL |
| B2 | `/compete` is hardcoded English. `grep -c '"compete\.' src/lib/i18n.tsx` → `0`; three `t()` calls in ~750 lines | Measured | HIGH |
| B3 | **No tier discount on any competition fee.** `memberSavings*` appears only in `store-pricing.ts` | Measured | HIGH |
| B4 | "Flex Ladder" survives in 8 files incl. all 7 dictionaries and shared `leagueTierLabel()` | Measured | MEDIUM |
| B5 | **Playbook completion is browser-local, not user-persistent.** `playbook-store.ts` is a zustand `persist` store on `localStorage`. `PlaybookPill.tsx:49` comments "Permanently completed for this user — never show again" but localStorage is per-browser, not per-user. New device, new browser, or cleared storage replays it. No settings entry reopens it | Measured | MEDIUM |
| B6 | **Club creation is a single form, not a guided flow.** `clubs.new.tsx` is 287 lines with zero occurrences of `step`/`Step` | Measured | MEDIUM |

**B1 root cause — confirmed for rankings, correlated for crew.**
Ten reads run in parallel in `getClubDetail`. Exactly two embed `profiles:profiles(...)`
and exactly those two fail:

- `club_members … profiles:profiles(display_name, avatar_url, display_tier)`
- `club_rankings … profiles:profiles(display_name, avatar_url)`

`public.club_rankings` is declared `user_id uuid NOT NULL` with **no foreign key at
all** (migration `20260510145948:158-167`). PostgREST resolves embeds through declared
foreign keys; with none, the request is rejected with a relationship error (`PGRST200`),
not a Postgres `42P01`/`42703`. `isMissingRelation` returns false, `toSection`
classifies `"failed"`, and the viewer correctly sees "Couldn't load".

**This is not a regression from the club page rebuild — the rebuild revealed it.**
Before `club-sections.ts` the same rejected read rendered as an empty roster and an
empty rankings board. Pattern A, on the most-visited club surface, for months.

Permission theories are ruled out: `display_tier` **is** granted to `anon,
authenticated` (migration `20260815072840`), and `club_rankings` carries
`FOR SELECT TO authenticated USING (true)`.

`club_members` is created by no migration in `supabase/migrations/` (it predates the
set), so its foreign keys could not be read from source. Attribution is by
correlation. §12 settles it.

### 4.2 PARTIAL — built, needs finishing

| ID | Finding | Evidence |
|----|---------|----------|
| P1 | Compete uses two generic icons (`DiamondIcon`, `Trophy`). No per-sport identity | Read `compete.tsx` |
| P2 | Reduced-motion honoured in 76 files, but Compete has no card-open motion to gate yet | Measured |
| P3 | `UNBUILT_PERKS` is honest and maintained, and long: coach tools, host featured/spotlight/top-of-home, community featured ranking | Read `membership-perks.ts` |
| P4 | Flex representation approval chain (`requested→club→organizer→active→frozen`) exists as migration `42b538e9f`. No audited UI walks a player through it | Git log + route scan |
| P5 | `emptyAction("teams")` links to `/leagues`; no standalone club-team creation route | Read `club-sections.ts` |
| P6 | `SectionStateView` already renders three distinct unavailable reasons with a Retry. The copy does not yet say what failed, whether it is page-wide or section-only, when to retry, or whether existing data is safe | Read `SectionStateView.tsx:26-100` |
| P7 | Club membership plans store `name, description, fee_cents, currency, period, active` — and **no** recipient, refund policy, cancellation policy, or expiry rule fields. D3's disclosures cannot be satisfied from stored data today | Read migration `20260616212848:4-14` |

### 4.3 COMPLETE — verified present, do not rebuild

| ID | Finding |
|----|---------|
| C1 | `club-sections.ts` four-way state model with `trustEmpty` and three `UnavailableReason` values. Correct shape; extend, don't replace |
| C2 | `list_public_league_teams` RPC used for club→teams, with an in-code note on the captain-only policy. US6 resolved |
| C3 | `resolveHitpayMode()` centralises mode in one place and **defaults to sandbox** on unset/empty/unrecognised input. `payment-mode.ts` records mode per order, `UNKNOWN` for pre-column rows |
| C4 | Store pricing: one formula (`computeStoreOrderTotals` mirroring `orders_recompute_totals()`), documented order of operations, non-stacking already enforced |
| C5 | Seven locales (en, ms, ar, id, tr, ur, fr) with a working dictionary structure |
| C6 | The `20260903010000` backfill affected **zero rows** — owner ran the diagnostic, result `0`. Latent design defect, not live data damage |
| C7 | **The Clubs directory already has Mine / Explore / Hubs.** `_tabs.clubs.tsx:146-150` documents each segment and why Hubs exists as its own. The requested tab structure is built; the filters are not |
| C8 | `club_memberships.status` lifecycle exists: `pending_payment \| active \| expired \| cancelled`, with period dates and a payment reference |

### 4.4 DUPLICATED

| ID | Finding |
|----|---------|
| D-1 | Competition naming duplicated across `competition-format.ts`, seven dictionaries, and three hardcoded strings in `compete.tsx`. One rename must touch all three layers or the product says two names on two screens |
| D-2 | `specs/club-model/` and `specs/club-page-rebuild/` overlap on club scope. See §11 |

### 4.5 MISSING

| ID | Finding |
|----|---------|
| M1 | Season-close automation: no job, no staff trigger, no idempotency guard. D1 now requires all three |
| M2 | Tier discount on competition fees (B3). D2 now requires it |
| M3 | Compete translations (B2) |
| M4 | Club payment recipient / refund / cancellation / expiry disclosure and its storage (P7) |
| M5 | Club-team creation route (P5) — and §11 shows this now contradicts an existing spec |
| M6 | **Club chat.** No `club_chat` / `club_messages` table or route. Session chat exists (`sessions_.$sessionId.chat.tsx`); club chat does not. §3.1 promises Free users "free community chat" |
| M7 | Club directory filters: search by name, sport, city, skill level, recruiting status, free/paid, upcoming session, member count, verified, public/private |
| M8 | Spec-to-memory record: each spec's decisions live only in its directory; nothing writes them back, so the next agent re-derives them |

### 4.6 UNVERIFIED — needs a database or browser check

| ID | Question | How to settle it |
|----|----------|------------------|
| U1 | Does `public.club_members.user_id` have a foreign key to `public.profiles(id)`? | §12 — one read-only query |
| U2 | Are `tournaments` and `clubs` enabled in the live `feature_flags` table? | `SELECT key, enabled FROM public.feature_flags ORDER BY key;` |
| U3 | Is the published build at `67b6e5aa5`? Principle I: a push is not a publish | Owner confirms in Lovable |
| U4 | Do the seven dictionaries have equal key counts, or has drift accumulated? | Per-locale key count |
| U5 | Does HitPay sandbox complete pay→webhook→receipt end to end? | Sandbox run; owner-gated |

---

## 5. User Scenarios

### US1 — A club page tells the truth about every section (P1)

1. **Given** the crew read succeeds, **then** I see the roster.
2. **Given** the crew read is rejected, **then** I see "couldn't load" with retry — never an empty roster.
3. **Given** the club genuinely has no announcements, **then** the empty state is distinct in wording and colour from the failure state.
4. **Given** I lack authority to read a section, **then** I see a restricted state that does not invite me to create what already exists.
5. **Given** I am the owner and a section is empty, **then** the empty state names the next action and links to a route that exists.

### US2 — A failure tells me what to do about it (P1)

**As** any viewer hitting a failed section, **I want** to understand the failure.

1. The message states **what** failed, in the section's own words.
2. It states **scope** — this section only, or the whole page.
3. It states **when to retry** — now, or after something changes.
4. It states whether **my existing data is safe**.
5. Retry re-runs only the failed read, not the whole page.

### US3 — Compete names one thing one way, in my language (P1)

1. The individual product is **Flex League** on every surface: hub, home card, league pages, standings, emails, all seven dictionaries.
2. Every visible Compete string resolves through `t()`: headings, descriptions, division names, payment labels, errors, empty states, buttons, notifications, tooltips, and motion-fallback text.
3. Arabic and Urdu render right-to-left without clipped or mirrored iconography.
4. No locale falls back to English for a Compete string.

### US4 — Compete looks like a premium product (P2)

1. Each gateway carries its sport's identity: badminton for badminton, tennis for tennis, padel for padel, pickleball for pickleball, football/futsal for Team League, trophy/bracket for Tournaments.
2. Opening a competition card plays a motion that **explains the transition** into that competition — not decoration. ≤ 250 ms, never blocks input, fully skipped under `prefers-reduced-motion`.
3. All three gateways render correctly at 360 px and desktop, no horizontal page scroll.
4. Text meets WCAG AA contrast on the obsidian ground.

### US5 — Every competition option explains itself (P2)

1. Beginner, Advanced, and Elite each carry "who this is for" and "what you get" before any payment step.
2. Every registration option states the next step and the expected timeline.
3. A disabled option states why, never just greys out.

### US6 — Money is legible before I pay (P1)

Every payment summary — ILWIR membership, club membership, Flex League entry, Team
League entry, tournament entry — shows: **item · season or event · base price ·
membership discount · promo discount · final amount · currency · recipient · payment
status · refund policy**.

1. Where a tier discount applies, the tier that earned it is named.
2. The recipient is named. For club products the recipient is **the club or organizer**, and the summary says ILWIR is not the recipient.
3. After paying I receive a receipt and can see status, renewal date, cancellation path, and refund path.
4. A failed payment states what failed and what to do; never an ambiguous state.
5. Submitting twice cannot produce two charges.
6. A membership discount and a promo code never both apply.

### US7 — I can tell the five actions apart (P1)

Given a club page, I can distinguish join free · request to join private · buy club
membership · subscribe to ILWIR · manage with my ILWIR subscription — by label alone,
without reading help text. §3.4.

### US8 — Creating a club is guided, not a wall of fields (P2)

**As** a founder, **I want** an eleven-step flow I can leave and return to.

Steps: Purpose · Identity · Sport · Location · Visibility and joining · Leadership ·
Activities · Community · Competition connections · Optional paid products · Review
and publish. Detailed in FR-110.

1. I can go back a step without losing what I entered.
2. If I close the browser, my draft is recoverable.
3. A duplicate club name is caught before I reach the end.
4. A failed image upload does not lose the rest of the form.
5. If my permission changes mid-flow, I am told before publish, not after.
6. A failed publish leaves a recoverable draft, never a half-created club.

### US9 — A club owner is never asked to join their own club (P1)

An owner sees: **Enter Club Room · Manage Club · Invite Members · Create Session ·
Create Team · Create Announcement**. Never `Join Free`.

### US10 — The playbook ends when I finish it (P2)

1. Completing the playbook records completion **against my account**, not my browser.
2. It does not reappear on a new device, a new browser, or after clearing storage.
3. A settings entry reopens it deliberately.

### US11 — I can find a club among many (P2)

Search by name plus filters for sport, city, skill level, recruiting status,
free/paid, upcoming session, member count, verified status, public/private.
Long club names stay readable — responsive wrapping, or a restrained marquee only
where appropriate. Important names are never clipped.

### US12 — I can find a session near me without granting location (P2)

1. The map offers search-nearby, and a fallback city selection when permission is denied.
2. Location permission state is visible and explained.
3. Filters: sport, date, distance. Toggle between map and list. Saved places. Report an incorrect location.
4. Markers distinguish clubs from sessions; a marker preview leads to join or RSVP.
5. Any 3D or motion transition supports reduced motion, never blocks navigation, keeps labels readable, works on low-power mobile, and has a graceful fallback.

### US13 — A team represents the club it actually chose (P2)

1. Affiliation is claimed by the player or team and approved by the club.
2. No process infers affiliation from an adjacent relationship.
3. "Independent" displays as valid standing, not missing data.
4. Affiliation freezes at season start; only staff may change it, audited.

### US14 — Staff can recover without touching the database (P3)

1. Cancellation, postponement, result voiding, force-confirm, and refund all available in the staff interface.
2. Each captures reason, affected records, staff identity, timestamp, audit entry, and states its notification impact before commit.
3. Season close runs exactly once regardless of trigger count.

### US15 — A season closes into a playoff exactly once (P3)

1. Closing a valid season produces one qualifier set, one bracket, one notification batch.
2. Re-running produces no duplicates and reports "already closed".
3. A season not ready to close names the unmet condition.

---

## 6. Functional Requirements

### Phase 0 — Governance
- **FR-001** Each roadmap phase MUST resolve to a spec directory or an explicit note that it is covered here.
- **FR-002** `specs/club-model/` and `specs/club-page-rebuild/` MUST be reconciled with this spec; §11 lists the three conflicts to settle.
- **FR-003** Each spec MUST record its decisions where the next agent finds them without reading the whole directory (M8).

### Phase 1 — Club foundation
- **FR-010** Crew and rankings MUST load for every viewer permitted to see them (B1).
- **FR-011** A profile join MUST NOT depend on an undeclared foreign key. Either declare the relationship or issue two reads and join in code.
- **FR-012** A rejected read renders "couldn't load"; an authority-filtered read renders restricted; a genuine zero renders empty. Three treatments, never merged.
- **FR-013** Every empty state on a surface its viewer can create in MUST name the next action and link to an existing route.
- **FR-014** A failure message MUST state what failed, its scope (section or page), when to retry, and whether existing data is safe (US2).
- **FR-015** Retry MUST re-run only the failed read.
- **FR-016** The club page MUST render **one canonical section order**, decided by the
  owner on 2026-09-01 and binding on every surface that composes club sections:

  1. Club identity and crest
  2. Owner/member action
  3. Sport, location, visibility, and verification
  4. Club summary and key stats
  5. Next session
  6. Teams representing the club
  7. Flex League and Team League connections
  8. Tournaments and playoffs
  9. Upcoming sessions
  10. Announcements
  11. Club chat/community
  12. Crew and leadership
  13. Members and roster
  14. Rankings and standings
  15. Club history and achievements
  16. Social links, WhatsApp, and sponsors
  17. About, rules, privacy, and optional membership

- **FR-016a** The order MUST be expressed as a **shared section configuration or
  shell** — one ordered definition every branch renders from. A second hardcoded list
  anywhere is a defect (FR-151, FR-158).
- **FR-016b** All eight viewer and data states — owner, member, non-member, private
  club, empty, loading, failed, unavailable — MUST render through that same structure.
  A state changes what a slot *contains*; it MUST NOT change where the slot *sits*, and
  MUST NOT bypass the shell.
- **FR-016c** A section absent for a viewer (private, unshipped, not applicable) MUST
  leave the remaining sections in canonical order. Sections MUST NOT reflow in a way
  that changes their relative order between two viewers of the same club.
- **FR-016d** Two entries from this specification's earlier section list are **not** in
  the canonical order: *reviews or community trust indicators*, and *sponsors and
  partners* as a standalone section (sponsors now sit inside slot 16). Reviews and
  trust indicators are therefore **deferred**, not silently dropped — they need their
  own specification before they return.
- **FR-017** A section with no data source yet MUST render `unshipped`, never a fabricated placeholder.
- **FR-018** A club owner MUST NOT see `Join Free`. The owner action set is: Enter Club Room · Manage Club · Invite Members · Create Session · Create Team · Create Announcement (US9). `Create Team` routes to the wizard in FR-117.
- **FR-019** Club chat is **out of scope here** and specified in `specs/002-club-chat/spec.md`. Until it ships, §3.1's promise of free community chat is unmet and MUST NOT be advertised as available.

### Phase 1b — Club creation journey
- **FR-110** Club creation MUST be an eleven-step guided flow:

  1. **Purpose** — community · competitive · training · team club
  2. **Identity** — name · automatic slug · crest/logo upload · cover image · club colours · short description
  3. **Sport** — sport · discipline · singles/doubles/team format · age group · skill level · gender options where relevant
  4. **Location** — country · city · area · venue · map location · discovery radius
  5. **Visibility and joining** — public hub · private · invite-only · approval required · member privacy · roster visibility
  6. **Leadership** — owner · captain · coaches · moderators · ownership transfer
  7. **Activities** — recurring sessions · open play · training · events · announcements · RSVP limits
  8. **Community** — club chat · public or members-only · WhatsApp link · social links · community rules · reporting and moderation
  9. **Competition connections** — Flex League representation · Team League teams · tournament participation · team creation · player affiliation approval
  10. **Optional paid products** — free or paid · price · billing period · benefits · payment recipient · refund and cancellation policy
  11. **Review and publish** — preview public page · missing-information checklist · privacy summary · save draft · publish · invite members

- **FR-111** Back navigation MUST preserve entered data.
- **FR-112** A draft MUST survive browser close and be recoverable.
- **FR-113** Duplicate club names MUST be caught before the final step.
- **FR-114** An image upload failure MUST NOT discard the rest of the form.
- **FR-115** A permission change mid-flow MUST be surfaced before publish.
- **FR-116** A failed publish MUST leave a recoverable draft, never a half-created club.

### Phase 1d — Club-scoped team wizard *(resolves X1)*
- **FR-117** A club-scoped team wizard MUST exist at `/clubs/:id/teams/new`. It MUST
  open by **selecting an eligible open season**, then proceed:

  1. Select sport and format
  2. Name the team
  3. Confirm the club identity
  4. Add captain and manager
  5. Invite players
  6. Validate roster size
  7. Review registration fee and discount
  8. Submit the team for season approval

- **FR-118** The team MUST still be created **through season registration**. Orphan,
  season-less teams MUST NOT be created by this or any other path.
- **FR-119** Step 6 MUST enforce the per-sport roster rules of FR-050 before the wizard
  can advance.
- **FR-119a** Step 7 MUST show the fee breakdown required by FR-032, including the
  membership discount from FR-030 and the tier that earned it.
- **FR-119b** Steps 1–7 MUST support back navigation without data loss and draft
  recovery after a browser close, matching FR-111 and FR-112.
- **FR-119c** If no eligible open season exists, step 1 MUST say so plainly and offer
  the next real action, never an empty selector (Constitution Principle IX).

### Phase 1c — Directory and hubs
- **FR-120** The Mine / Explore / Hubs structure is **kept as built** (C7). Hubs MUST be explained on the surface as public meeting spaces for shared sports, locations, interests, and ILWIR values.
- **FR-121** The directory MUST offer: name search · sport · city · skill level · recruiting status · free/paid indicator · upcoming-session indicator · member count · verified status · public/private status (M7).
- **FR-122** Long club names MUST remain readable via responsive wrapping, or a restrained marquee only where appropriate. Important names MUST NOT be clipped.
- **FR-124** A **team profile** MUST carry in one screen: an identity area (crest,
  name, location, sport and category, verification state), key statistics, upcoming and
  past fixtures, members with role labels, captain and manager named explicitly, and
  one clear primary action. It MUST reuse the shared section shell of FR-016a rather
  than a parallel hand-built layout.
- **FR-125** A **directory card** — club, team, or hub — MUST answer the join
  decision without a tap: crest, name, verification state, location, sport, member or
  player count, activity indicator, and free/paid state.
- **FR-126** A **session, match, or fixture card** MUST carry every decision datum on
  the card itself: date with weekday, time, teams or format, venue **with its area**,
  capacity as a single joined/total token, and price per slot where a fee applies.
  Requiring a tap to learn the price or the remaining space is a defect.
- **FR-127** **Price is a listing property, not only a checkout property.** The fee and
  its discount (FR-032) MUST reach the card, the detail screen, and the payment summary
  — three surfaces showing one number.
- **FR-128** Filters MUST be **progressively disclosed**: a small primary set with an
  explicit Apply, the remainder revealed on request. FR-121's ten filters MUST NOT
  render as ten simultaneous controls.
- **FR-129** **Position or slot booking**, for sports that use it, MUST show the venue,
  the fixture identity and teams, date, time, price, remaining slots, the available
  positions as selectable cards, and one Book action. The chosen position MUST appear
  in the payment summary and on the receipt.
- **FR-129a** **Free access is the default and MUST be stated as such on the surface.**
  Players browse and join; organisers create and manage. A fee attaches to a *specific*
  session, slot, team registration, tournament entry, or club product — never to
  general access to the platform (§3.1, D3).
- **FR-123** The experience MUST be ILWIR-specific and connected to clubs, sessions, Flex League, Team League, tournaments, and the five pillars. OLOK is studied only as organisational inspiration for team profiles, upcoming/past games, member tables, team statistics, filters, free participation, payment summaries, player positions, and team history. No copying.

### Phase 2 — Memberships and entitlements
- **FR-020** Free / ILWIR+ / Pro / Elite MUST be presented as platform entitlements, distinct from club membership (§3.2).
- **FR-021** Pro or Elite MUST NOT be required to join a club (§3.1).
- **FR-022** Any paid surface MUST disclose recipient, what the payment covers, renewal, cancellation, refund, and expiry rules before payment.
- **FR-023** For club products the recipient is **the club or organizer**; the surface MUST state that ILWIR is not the recipient and handles no remittance (D3).
- **FR-024** A paid club flow MUST NOT render unless that club has explicitly enabled a paid product. Free joining stays default.
- **FR-025** The five actions in §3.4 MUST be visually and verbally distinct.
- **FR-026** Perks in `UNBUILT_PERKS` MUST be labelled "coming soon" wherever advertised, and removed from that set only when a server-side gate exists at the real entry point.
- **FR-027** Club paid-product disclosures MUST have a stored source. `club_membership_plans` currently has no recipient, refund, cancellation, or expiry fields (P7); storage MUST exist before any such claim is displayed. **Requires a migration — owner-gated.**

### Phase 2b — Payments
- **FR-030** Competition fees MUST apply Elite 10% / Pro 5% / ILWIR+ 0% / Free 0%, matching the Store (D2).
- **FR-031** Membership discount and promo code MUST NOT stack; a promo zeroes the member percentage, mirroring `store-pricing.ts:74-76`.
- **FR-032** Every payment summary MUST show item · season or event · base price · membership discount · promo discount · final amount · currency · recipient · payment status · refund policy.
- **FR-032a** A payment summary MUST additionally show any **service or platform fee
  as its own line** (never folded into the base price), the promo-code entry point, the
  **payment method**, and the terms and cancellation policy — all before the user
  leaves for the payment provider. The redirect MUST be visibly secure and MUST return
  to a stated payment-status surface, never to an ambiguous screen.
- **FR-033** The full chain MUST be audited: ILWIR membership · club membership · Flex League entry · Team League entry · tournament entry · discounts · promo codes · HitPay sandbox · receipts · failed payment · cancelled payment · duplicate payment · webhook retry · refund · membership expiry.
- **FR-034** Payment webhooks MUST be idempotent and reject replays.
- **FR-035** A failed webhook MUST be visible to staff and retryable.
- **FR-036** Duplicate submission MUST NOT produce a second charge.
- **FR-037** HitPay MUST remain in sandbox. Live credentials MUST NOT be entered, invented, changed, or committed. Mode MUST default to sandbox on any unrecognised value (already true — C3).
- **FR-038** The store MUST be structurally ready for live keys: every surface reads mode from `resolveHitpayMode()`, orders record `payment_mode`, no surface hardcodes a host. Readiness means switchover is an environment change only.

### Phase 3 — Flex representation
- **FR-040** Affiliation MUST be claimed and approved, never inferred.
- **FR-041** "Independent" MUST display as a standing, not an absence.
- **FR-042** Affiliation MUST freeze at season start; staff correction MUST be audited.
- **FR-043** No migration may write an affiliation derived from an adjacent relationship (Principle XII).

### Phase 4 — Team League
- **FR-050** Roster size rules MUST be per-sport (football 11v11, futsal 5v5), enforced server-side before a team is accepted.
- **FR-051** A team page MUST link to its club and the club page MUST list its teams, both through the sanctioned public projection.
- **FR-052** Roster lock, withdrawal, and replacement MUST each state their consequence before confirmation.

### Phase 5 — Compete hub
- **FR-060** "Flex Ladder" MUST become "Flex League" across `competition-format.ts`, all seven dictionaries, `compete.tsx`, and every comment or test asserting the old string.
- **FR-061** Every user-visible Compete string MUST resolve through `t()` and exist in all seven dictionaries, including RTL layouts (US3.2).
- **FR-062** Each gateway MUST carry its sport's icon: badminton · tennis · padel · pickleball · football/futsal for Team League · trophy/bracket for Tournaments.
- **FR-063** Card-open motion MUST explain the transition into the selected competition, complete in ≤ 250 ms, never block input, and be disabled under `prefers-reduced-motion`.
- **FR-064** All three gateways MUST render correctly at 360 px and desktop with no horizontal page scroll.
- **FR-065** The hub MUST show current status, next action, current division or team, and current club — or an honest empty state naming the first step.
- **FR-066** Organizer and staff actions MUST appear only to authorised viewers.

### Phase 5b — Sessions and map
- **FR-070** Session discovery MUST remain free.
- **FR-071** The map MUST provide: search nearby · location permission state · fallback city selection · sport filters · date filters · distance filters · nearby sessions · hosting sessions · club and session markers · session detail preview · join or RSVP · map/list toggle · saved places · report incorrect location.
- **FR-072** The map MUST remain fast, readable, mobile-friendly, and fully usable **without** location permission.
- **FR-073** Any 3D or motion transition MUST support reduced motion, never block navigation, preserve readable labels, avoid excessive effects, work on low-power mobile, and degrade gracefully.

#### Weather
- **FR-074** Weather MUST be written in plain language, not meteorological shorthand.
- **FR-075** Every value MUST carry an explicit unit — `29°C`, `84°F`, `5 km/h`,
  `3 mph`. A bare number is a defect.
- **FR-076** Units MUST default from locale and MUST offer a **visible** toggle. The
  toggle state persists for the user.
- **FR-077** The forecast source and its update time MUST be shown.
- **FR-078** It MUST be labelled a **forecast**, never presented as guaranteed
  conditions.
- **FR-079** An indoor session MUST carry indoor-appropriate weather messaging, not an
  outdoor forecast presented as relevant.
- **FR-079a** Stale or unavailable weather MUST render as its own state saying so —
  never as a blank, a zero, or a silently old value (Constitution Principle V).

#### Location and navigation
- **FR-079b** Location permission denied MUST fall back to manual city selection, with
  the permission state visible and explained.
- **FR-079c** An inaccurate venue location MUST be reportable from the session surface.
- **FR-079d** A venue address MUST have a copy action.
- **FR-079e** `Navigate` MUST hand off to Google Maps or an installed navigation app,
  with a web fallback when none is installed.
- **FR-079f** **`Navigate` MUST NEVER fail silently.** If the handoff fails, the
  surface MUST show the full address and a copy button. A tap that appears to do
  nothing is the failure this requirement exists to prevent.

#### Prayer, qibla, and nearby mosques
- **FR-079g** Prayer, qibla, and nearby-mosque information MUST be optional and
  user-controlled, with a disable/hide option.
- **FR-079h** Calculated values MUST be clearly labelled **approximate**.
- **FR-079i** The location and timezone used MUST be shown.
- **FR-079j** The data timestamp and source MUST be shown where available.
- **FR-079k** All religious labels MUST be translated in every supported locale.
- **FR-079l** Approximate information MUST NOT be presented as authoritative. This is a
  religious-accuracy obligation, not a UX preference.

#### Session state, chat, and time
- **FR-079r** A session MUST show the viewer's own **RSVP state** and their
  **attendance state** as separate facts: not attending · attending · waitlisted, and
  checked in · missed · not yet started. An RSVP is an intention; attendance is a
  record of what happened. Merging them into one badge is a defect.
- **FR-079s** Where a session carries a fee, the surface MUST show payment state
  (unpaid · pending · paid · refunded · failed) and link to the receipt when one
  exists (FR-032, FR-033).
- **FR-079t** Session chat MUST be available to that session's participants, MUST be
  distinct from club chat (`specs/002-club-chat/`), and MUST NOT expose a
  non-participant's messages or identity.
- **FR-079u** Every session time MUST render with a stated timezone, and the map MUST
  state the location it is resolving distances from. A time without a named zone, or a
  distance without a named origin, is a defect on a product used across borders.
- **FR-079v** The map/list toggle (FR-071) MUST preserve the active filters and the
  scroll or viewport position across the switch.

### Phase 5c — Premium session state: `Make Golden` *(separately scoped)*

Specified here so the rules exist before anyone builds it. Not part of this
specification's delivery scope.

- **FR-079m** A golden session MUST carry a visible premium identity and a clear
  active-state badge.
- **FR-079n** Enabling it MAY play a tasteful celebration. No distracting animation,
  and a reduced-motion fallback is required.
- **FR-079o** It MAY surface session highlights and a featured venue or host.
- **FR-079p** It MAY receive stronger discovery placement **only when configured** —
  never silently, and never as a default ranking change.
- **FR-079q** It MUST NOT change payment or attendance truth. Golden is presentation
  and placement only; fees, capacity, RSVP state, and check-in records are untouched.

### Phase 6 — Seasons, standings, playoffs
- **FR-080** Season completion MUST support **both** scheduled automatic processing and staff manual close/retry (D1).
- **FR-081** An idempotency guard MUST make playoff generation and notification dispatch un-duplicatable regardless of trigger count or path.
- **FR-082** A season that cannot close MUST name the unmet condition.
- **FR-083** Standings MUST publish their tie-breaker order on the surface that displays them.
- **FR-084** Qualification rules MUST be visible to competitors before the season ends.

### Phase 7 — Tournaments
- **FR-090** A tournament MUST record its origin — direct registration or league playoff — and link back to it.
- **FR-091** Bracket generation MUST be idempotent and refuse to run twice.
- **FR-092** Score disputes MUST have a resolution path ending in an audited staff decision.
- **FR-093** The `tournaments` flag state MUST match the client-side default so a fresh browser does not advertise a withdrawn feature (U2, Principle IX).

### Phase 8 — Staff control centre
- **FR-100** Every sensitive staff action MUST capture confirmation, reason, affected records, staff identity, timestamp, audit entry, and notification impact.
- **FR-101** Every recovery in US14 MUST be reachable in the staff interface.
- **FR-102** Any recovery requiring a direct database edit MUST be recorded as a missing feature, not accepted as procedure.

### Phase 9 — Notifications and reliability
- **FR-130** Quiet hours MUST be evaluated in Kuala Lumpur local time.
- **FR-131** Playbook completion MUST persist against the user account, not the browser, and a settings entry MUST reopen it (B5, US10).

### Cross-cutting — UI and quality

These apply to every surface in this specification, not to one phase.

- **FR-150** Session and club screens MUST be reorganised into clear sections rather
  than one long scroll.
- **FR-151** **Section ordering MUST have one source of truth, and FR-016 is it.**
  `clubs.$clubId.tsx` currently composes its sections in two divergent hardcoded orders
  — `:476-522` renders NextSession → Competitions → Roster → Announcements →
  Rankings, while `:606-676` renders Roster → NextSession → Competitions → Rankings →
  Announcements → SocialLinks. **Neither matches the canonical order**, so this is a
  re-order onto FR-016, not a merge of the two. Both MUST be replaced by the shared
  configuration of FR-016a.
- **FR-152** Layout MUST be responsive and correct at 360 px through desktop, with no
  horizontal page scroll on any surface.
- **FR-153** Long names MUST remain readable — responsive wrapping, or a restrained
  marquee only where appropriate. Important names MUST NOT be clipped (FR-122).
- **FR-154** Crest and logo upload and replacement MUST behave identically everywhere
  they appear: same control, same states, same failure handling.
- **FR-155** Contrast MUST meet WCAG AA on the obsidian ground, including premium
  treatments.
- **FR-156** Empty, loading, failed, and unavailable states MUST all be translated in
  every supported locale.
- **FR-157** A `Retry` button MUST NOT appear where retrying cannot help. A retry that
  re-runs the same failing read and shows the same error is a misleading control.
- **FR-158** No duplicated or contradictory section ordering anywhere (see FR-151).

### Cross-cutting — Premium motion

- **FR-160** Purposeful motion MUST be specified for exactly these eight moments:
  Flex League selection · Team League selection · tournament selection · map opening ·
  session opening · `Make Golden` activation · successful RSVP or payment · playoff
  qualification.
- **FR-161** Motion MUST be purposeful — it explains a transition, a state change, or
  a hierarchy. Decoration without meaning MUST NOT ship.
- **FR-162** Motion MUST NOT slow navigation. The destination MUST be interactive
  within the FR-063 budget (≤ 250 ms) and input MUST never be blocked mid-animation.
- **FR-163** `prefers-reduced-motion` MUST be honoured on all eight, with a **static
  fallback that conveys the same information** — not merely the animation deleted. If
  the motion was the only thing communicating a state change, its removal creates a
  silent state change, which Principle V forbids.
- **FR-164** Every motion MUST hold up on a low-power mobile device. A frame budget
  that only holds on desktop is a failure, not a degradation.
- **FR-165** Motion MUST NEVER hide, delay, or obscure important information —
  specifically price, capacity, permission state, and failure messages.
- **FR-166** Decorative 3D that reduces clarity MUST NOT ship. Depth is permitted only
  where it aids comprehension and keeps labels readable (FR-073).
- **FR-167** A celebration (RSVP success, payment success, playoff qualification,
  Golden activation) MUST NOT be the only signal. The state change MUST remain legible
  after the animation ends and on reload.

### Phase 10 — QA and release
- **FR-140** Local, deployed, database, browser, payment, and notification behaviour MUST be evidenced separately (Principle IV).
- **FR-141** RTL rendering MUST be verified for Arabic and Urdu on Compete.
- **FR-142** Every release-note claim MUST be measured. "4,672 tests passing" qualifies; "456+ suites" does not.
- **FR-143** A release note MUST distinguish "in main" from "live for customers".

### Feature register — the missing-feature audit

Every item the owner named on 2026-09-01, with where it now lives. Nothing on this
list is dropped; items marked *future spec* are deliberately deferred with a named
home.

| Feature | Where it lives | Status |
|---|---|---|
| Club logo and cover-image upload/replacement | FR-110 step 2, FR-114, FR-154 | Specified |
| Club draft recovery | FR-112, FR-116, FR-119b | Specified |
| Multi-step club creation | FR-110 (eleven steps) | Specified |
| Club/team relationship | FR-051, FR-117, FR-118 | Specified — storage owner-gated |
| Club affiliation approval | FR-040, FR-042, FR-043 | Specified |
| Team roster rules by sport | FR-050, FR-119 | Specified |
| Free and optional paid club membership | §3, D3, FR-021 to FR-024, FR-027 | Specified — FR-027 blocked on migration |
| Club announcements | FR-016 slot 10, FR-110 step 7 | Specified |
| Private club chat | `specs/002-club-chat/` | Split out — scoped, not sized |
| Public read-only community feed later | `specs/002-club-chat/` §2.1, FR-011 there | Future, never the default |
| Sessions connected to clubs | FR-016 slots 5 and 9, FR-110 step 7 | Specified |
| Teams connected to clubs | FR-016 slot 6, FR-051, FR-117 | Specified |
| Leagues connected to clubs | FR-016 slot 7, FR-040 to FR-043 | Specified |
| Playoffs connected to seasons | FR-080, FR-081, FR-084 | Specified |
| Tournaments connected to playoffs | FR-090, FR-091 | Specified |
| Staff corrections and audit logs | FR-100 to FR-102, FR-042 | Specified |
| All Compete translations | FR-060, FR-061, FR-156 | Specified |
| All supported locales and RTL | FR-061, FR-141, FR-156 | Specified — key drift unmeasured (U4) |
| Persistent playbook completion across devices | FR-131 | Specified |
| Payment and refund visibility | FR-032, FR-032a, FR-033, FR-079s | Specified |
| Notification and FCM flows | FR-130, FR-081, FR-100 | Partially specified — Phase 9 unaudited |
| Loading, empty, failed, unavailable, retry states | FR-012 to FR-015, FR-017, FR-016b, FR-156, FR-157 | Specified |
| Real browser, database, payment, notification verification | FR-140 to FR-143, §12 | Specified — **none performed** |
| Reviews and community trust indicators | — | **Deferred** (FR-016d). No home yet |

---

## 7. Key Entities

| Entity | What it is | Rule it carries |
|--------|-----------|-----------------|
| Club | A community with an owner, members, optional paid products | Authority from `clubs.owner_id`, not a membership row |
| Club paid product | Dues, training, coaching, facility/equipment access, events, benefits, partner offers | Money goes to the club; ILWIR is not the recipient |
| Platform entitlement | Free / ILWIR+ / Pro / Elite | Gates management capability, never basic participation |
| League | A competition container with a format | Format has three values; every read handles all three |
| Season | A dated instance of a league | Closes exactly once, from either trigger |
| Team | A sport-specific roster in a season | Represents a club only by claim and approval |
| Affiliation | An approved club link | Claimed, approved, frozen at season start, staff-correctable with audit |
| Tournament | A bracket event | Records its origin |
| Section state | ready / empty / unavailable(unshipped\|failed\|restricted) | A failed read is never absence |
| Payment | A charge with mode, recipient, receipt | Idempotent; sandbox by default; discount never stacks with promo |
| Playbook progress | A user's walkthrough completion | Belongs to the account, not the browser |

---

## 8. Success Criteria

- **SC-001** Every club page section displays one of four states correctly; zero sections display a zero that was actually a failure.
- **SC-002** A player in any of seven locales completes a competition registration without meeting an untranslated string.
- **SC-003** A first-time visitor identifies which of the three competition products suits them within 30 seconds of opening Compete.
- **SC-004** Before every payment, 100% of users can state amount, discount, final total, currency, and recipient.
- **SC-005** Closing the same season five times, by any mix of triggers, produces one bracket.
- **SC-006** Staff perform every recovery in US14 without a database client.
- **SC-007** Compete gateway interaction completes within 250 ms and is fully usable with motion disabled.
- **SC-008** Switching HitPay sandbox→live requires an environment change only; zero code changes.
- **SC-009** No release note claims customer availability on the strength of a push.
- **SC-010** A founder completes club creation across two sessions on two devices without re-entering data.
- **SC-011** A completed playbook never reappears on a new device.
- **SC-012** A user finds a specific club by name in under 15 seconds from the Clubs tab.
- **SC-013** A user finds a nearby session with location permission denied.

---

## 9. Assumptions

1. Seven locales (en, ms, ar, id, tr, ur, fr); Arabic and Urdu are RTL.
2. "Flex League" replaces "Flex Ladder" for the individual product; "Team League" unchanged. The tier word distinguishes them.
3. Malaysia-first: local semantics use Kuala Lumpur time.
4. HitPay stays in sandbox for the whole of this specification.
5. Migrations are applied by hand by the owner after publish.
6. `club-sections.ts` is the section-state model; new surfaces adopt it.
7. Community organizer permissions are out of scope; ILWIR staff is the only operator of official competition.
8. `4,672 unit tests passing` at `67b6e5aa5` is the baseline. A lower number after any change is a regression to explain.
9. "Same discount rules as the Store" means the percentage table and the non-stacking rule. Free shipping does not port.
10. Club paid products are configured by the club owner or an authorised club administrator; ILWIR staff do not set club prices.

---

## 10. Out of scope

- Live payment credentials, live charges, merchant onboarding.
- **Marketplace payouts, remittance, tax handling, platform fees** — explicitly deferred by D3.
- Community organizer permission model.
- Marketing content generation. The scout agent recommends; it does not publish.
- Any production database write, migration, deployment, or publish — all owner-gated under Principle VI.

---

## 11. Cross-artifact analysis

Formal `/speckit.analyze` requires `spec.md` + `plan.md` + `tasks.md`. This feature has
no plan or tasks yet, so the coverage and task-mapping passes cannot run. The
constitution-alignment and cross-spec contradiction passes do not need them and were
run. Results:

### 11.1 Constitution alignment

No conflict found. Three requirements were *added* to satisfy principles that this
spec would otherwise have violated:

| Principle | Requirement it forced |
|-----------|----------------------|
| X — no paid door without a rail | FR-027: disclosures need stored fields before display |
| XII — affiliation claimed, never inferred | FR-043 |
| IX — shipped means reachable | FR-093 (flag/default parity) |

### 11.2 Contradictions with existing specs

| ID | Conflict | Status | Resolution |
|----|----------|--------|------------|
| X1 | `specs/club-page-rebuild/spec.md` **FR-017a**: "No standalone club-team creation route exists. The team action MUST therefore [route to `/leagues`]". This spec **FR-018** requires a `Create Team` owner action | **RESOLVED** 2026-09-01 | Club-scoped wizard at `/clubs/:id/teams/new`, season-first, team still created through season registration (FR-117–119c). **`club-page-rebuild` FR-017a is superseded** and must be marked as such when that spec is next touched |
| X2 | `specs/club-model/spec.md`: "This spec does not imply a new column, migration, fee, entitlement, verification flag, or **payment destination**." D3 introduces a payment destination and FR-027 requires new columns | **RESOLVED** 2026-09-01 | `club-model/spec.md` amended in place with a connected-platform carve-out naming five permitted subjects; this spec is authoritative where they overlap. Its paid-door suppression and unsourced-claim prohibition remain in force |
| X3 | `club-model` forbids "automatic renewal, refund, payout, or platform-fee claims that have no stored/published source". FR-022 *requires* renewal/refund/cancellation/expiry to be shown | **RESOLVED (sequencing)** | Not a true contradiction — club-model forbids *unsourced* claims and FR-027 supplies the source. Binding order: **storage lands before display**. The carve-out permits creating the source; it does not permit displaying a claim without one |
| X4 | `club-model`: a hub "must not display a paid membership door even if stray plan rows exist" | **NO CONFLICT** | Consistent with FR-024 and Principle X. Carried forward unchanged |
| X5 | FR-019 required club chat in one line; no data model, route, moderation surface, or retention policy exists | **RESOLVED** 2026-09-01 | Split to `specs/002-club-chat/spec.md`. FR-019 here is now a pointer plus the honest note that §3.1's chat promise is unmet until it ships |

### 11.3 Verified findings vs assumptions

| Verified from source or owner evidence | Assumed / carried from roadmap |
|---|---|
| B1 root cause for `club_rankings` (no FK, migration read) | B1 for `club_members` (correlation only — U1) |
| B2 zero Compete i18n keys (measured) | Locale key-count parity across all dictionaries (U4) |
| B3 no competition tier discount (measured) | That adding it needs no new pricing trigger |
| B4 eight "Flex Ladder" files (measured) | — |
| B5 playbook is localStorage-only (read `playbook-store.ts`) | — |
| B6 single-form club creation (287 lines, 0 `step`) | — |
| C3 HitPay sandbox default (read) | U5 — that the full sandbox cycle actually completes |
| C7 Mine/Explore/Hubs already built (read) | — |
| Store discount table 10/5/0/0 and non-stacking (read) | That the same trigger pattern suits competition fees |
| Phases 1, 2, 5, 6 findings | **Phases 4, 7, 8, 9 requirements are derived from the roadmap and constitution, not from a line-by-line audit** |

---

## 12. The one diagnostic to run first (U1)

Read-only. Confirms whether the crew section shares the rankings root cause.

```sql
SELECT
  tc.table_name,
  kcu.column_name,
  ccu.table_name AS references_table
FROM information_schema.table_constraints tc
JOIN information_schema.key_column_usage kcu
  ON kcu.constraint_name = tc.constraint_name
JOIN information_schema.constraint_column_usage ccu
  ON ccu.constraint_name = tc.constraint_name
WHERE tc.constraint_type = 'FOREIGN KEY'
  AND tc.table_schema = 'public'
  AND tc.table_name IN ('club_members', 'club_rankings');
```

**Reading the result**: if neither table shows a foreign key referencing `profiles`,
B1 is confirmed for both sections and FR-011 covers both. If `club_members` does have
one, its failure has a different cause and must be diagnosed separately before any fix
is written.

**Execution status 2026-09-01 — NOT RUN. It cannot be run from this workspace.**
Checked and recorded so nobody repeats the search:

- `psql` — not installed.
- Supabase CLI — present (v2.116.0) and `supabase/config.toml` names the project, but
  the workspace holds no database URL or linked session, and authenticating to
  production is an owner action.
- PostgREST — cannot serve this query. `information_schema` is not exposed through the
  REST API, so no anon or service key would help even if one were available.

**The owner must run it** in the Supabase SQL editor, the same surface used for the
`teams_now_claiming_the_organiser_club` check. It is read-only: three
`information_schema` views, no write, no lock. Until it returns, B1's `club_members`
half stays **UNVERIFIED** and FR-011's scope is one section, not two.

---

## 14. Appendix — OLOK organisational study

Reviewed at `https://olok.ing`, 2026-09-01, in-app browser. **Organisation only. No
branding, palette, type, layout, or copy is to be reproduced.** Recorded because the
useful lessons are structural and easy to lose.

| Observation | The transferable lesson |
|---|---|
| A match card carries date + weekday, time, crest, team name, opponent (or `RANDOM`), venue with area, `0/11 joined`, and `RM 35.00/slot` | Every decision datum is on the card. Nothing needs a tap to answer "should I go?" |
| Price appears as `RM 35.00/slot` on the card itself | Payment clarity is a **listing** property, not a checkout property. FR-032 should reach the card, not just the summary |
| Capacity reads `0/11 joined` | One token carries both the format (11-a-side) and the remaining space. A word like "spots left" carries neither |
| Venue is written "Padang MBSA Seksyen 14, Shah Alam" | Venue plus area, always. A venue name alone is unlocatable to anyone outside that suburb |
| Filters are exactly three — DATE, TEAM, TYPE — plus Apply | Restraint. FR-121 lists ten filters; they must be progressively disclosed, not shown as ten controls at once |
| One Explore surface, two tabs (Matches / Teams), shared filters | Matches this app's existing Mine/Explore/Hubs pattern (C7). Reuse it for competitions rather than inventing a third navigation idiom |
| Positioning line names a specific local pain: "No more WhatsApp chaos" | Concrete beats abstract. Relevant to FR-123's ILWIR-specific framing |

### Patterns supplied by the owner, 2026-09-01

Six organisational patterns, each mapped to the requirement that carries it into
ILWIR's own system — clubs, hubs, sessions, Flex League, Team League, tournaments,
player profiles, club affiliation, free community participation, optional paid club
products, ILWIR memberships, and staff governance.

| # | Pattern observed | Carried by |
|---|---|---|
| 1 | Team directory — name search, status filter, explicit Apply, cards with crest, name, verification, location, established year, games, players, category | FR-125, FR-128 |
| 2 | Team profile — large identity area, crest/name/location/category/verification, key statistics, upcoming and past games, members, manager and assistant manager, one clear join action | FR-124 |
| 3 | Games and matches — upcoming/past switch, date/team/type filters, cards with venue, time, price, joined slots, capacity, and a clear detail page | FR-126, FR-127, FR-128 |
| 4 | Position booking — venue image, match identity and teams, date, time, venue, price, slots, available position cards, selection, Book | FR-129 |
| 5 | Payment — subtotal, service fee, promo code, total, payment method, terms and cancellation policy, secure redirect, payment status | FR-032, FR-032a |
| 6 | Free-access model — players browse and join, managers create and manage, payment attaches to a specific game, slot, or service rather than hiding behind a general subscription | FR-129a, §3.1, D3 |

**Explicitly not adopted**: their visual language, hero treatment, colour, promotional
ribbon, and information density. ILWIR's experience connects clubs, sessions, Flex
League, Team League, tournaments, and the five pillars — OLOK connects matches only.

**Limit of this study**: the Teams tab did not render new content in the session, so
their team-profile, member-table, and statistics organisation was **not observed** and
is not represented above. FR-123 cites those as inspiration areas; they remain
un-studied.

---

## 13. NOT DONE

- No code changed, no migration written, no test run, no commit, no push, no deploy. HitPay untouched.
- **U1 was NOT RUN — it cannot be run from this workspace.** No `psql`, no linked database session, and `information_schema` is not reachable through PostgREST. The owner must run it in the SQL editor (§12). B1's `club_members` half remains UNVERIFIED.
- U2–U5 unresolved; four statements in this document depend on them.
- **`club-page-rebuild/spec.md` FR-017a is now superseded but not yet edited.** Only `club-model/spec.md` was amended this session. Until FR-017a carries a supersession note, an agent reading that file alone will still route `Create Team` to `/leagues`.
- **Reviews and community trust indicators are deferred with no home** (FR-016d). They were in this spec's earlier section list and are not in the owner's canonical seventeen. They need their own specification before they return.
- **The eight premium-motion moments (FR-160) have no measured frame budget.** FR-162 sets ≤ 250 ms and FR-164 requires low-power mobile, but no device, no baseline, and no measurement method are named. That belongs in `plan.md`.
- **FR-016's seventeen sections have no data source for several slots.** History and achievements, sponsors, and about/rules/privacy have no verified storage. Each MUST render `unshipped` under FR-017 until one exists; none has been sized.
- Phase 5c (`Make Golden`) is specified but deliberately outside delivery scope. It has no owner, no phase slot, and no sizing.
- `specs/002-club-chat/` is scoped and **not sized** — no data model, no RLS design, no moderation surface, no retention duration chosen.
- The OLOK Teams tab did not render in the browser session, so their team-profile, member-table, and statistics organisation was not observed (§14). FR-123 names those as inspiration areas and they remain un-studied.
- FR-027 requires a migration that does not exist. Every club paid-product disclosure requirement is blocked behind it.
- **Phases 4, 7, 8, and 9 were audited by route inventory and targeted grep, not by reading each flow end to end.** Their requirements come from the roadmap and constitution. Treat Phases 1, 2, 5, 6 as evidenced; 4, 7, 8, 9 as scoped-but-unaudited.
- No browser verification performed. The only rendered evidence here is the owner's screenshot.
- Locale key-count drift (U4) not measured.
- `/speckit.analyze` could not run its coverage and task-mapping passes — no `plan.md` or `tasks.md` exists. Only the constitution-alignment and cross-spec passes ran (§11).
- Club chat (M6) is required by §3.1 but has no data model, no route, and no moderation design. It is the largest genuinely-new build in this spec and has not been sized.
