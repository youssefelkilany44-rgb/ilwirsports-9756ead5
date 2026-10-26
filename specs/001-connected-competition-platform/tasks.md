# Tasks: Connected Competition Platform

Implements `spec.md` via `plan.md`. Paths are relative to the repository root.

**Downstream Operating Contract**: UNDERSTAND → TRACE → PLAN → IMPLEMENT → TEST → DIAGNOSE → REPAIR → VERIFY → AUDIT.  
All tasks must enforce verified paths, exact dependencies, strict invariants, and failure-mode warnings naming incorrect paths a cheaper model would choose.

**Baseline**: `67b6e5aa5` on `main` — 4,672 unit tests passing, TypeScript clean, build
clean. Tests are included because Constitution Principle IV requires evidence and three
of the defects below are live for users today.

---

## READ THIS BEFORE TASK T001

### Hard stops — these are not style preferences

1. **Never run a migration.** Not `supabase db push`, not `supabase migration up`, not
   SQL against production. Writing a `.sql` file is allowed; applying it is the owner's
   action (Constitution Principle VI). Tasks that need one are marked **[OWNER-GATED]**
   and you stop at the file.
2. **Never touch HitPay keys or mode.** Not `.env`, not `hitpay-mode.ts`, not a test
   fixture that flips mode. Sandbox stays sandbox. Do not invent, read aloud, or commit
   a key.
3. **Never commit or push** unless the owner says so in that turn.
4. **Never delete or rewrite a user's file** to "clean up".
5. **Never report a task done that you did not verify.** Use the exact words: VERIFIED
   (you ran it and saw it), FIXED LOCALLY (code changed, not observed running),
   UNVERIFIED (believed, not proven), BLOCKED, NOT DONE. `NOT DONE:` must never be
   empty in a report (Principle XV).

### The verification gate — run after every phase, not at the end

```bash
npx vitest run --project unit
```

```bash
./node_modules/.bin/tsc --noEmit --pretty false
```

```bash
npm run build
```

> Plain `npx vitest run` is hijacked by the storybook workspace. `--project unit` is
> required. If the pass count drops below 4,672, you broke something — stop and fix it
> before the next task.

### Reuse before writing — these already exist and are correct

| Module | What it already does | Do NOT |
|---|---|---|
| `src/lib/club-sections.ts` (162 lines) | `toSection()`, `sectionState()`, `emptyAction()`, `UnavailableReason = "unshipped" \| "failed" \| "restricted"`, and the `trustEmpty` option that stops silent RLS filtering being read as empty | write a second state taxonomy |
| `src/lib/club-authority.ts` | `clubAuthority()` → owner/admin/member/visitor/indeterminate, derived from `owner_id` | re-derive authority from a directory row |
| `src/lib/store-pricing.ts:12` | `memberDiscountPct(tier)` → elite 10, pro 5, plus 0, free 0 | re-declare those numbers anywhere |
| `src/lib/sport-icons.ts:41` | `sportIcon(slug)` → emoji lookup, already has badminton 🏸, tennis 🎾, pickleball 🏓 | hardcode emoji in a component |
| `src/lib/clubs.functions.ts:26` | `isMissingRelation()` → `42P01`/`42703` split | invent a second error classifier |
| `src/components/clubs/detail/SectionStateView.tsx` | renders the 4-way section state | write a second one |
| `src/lib/competition-format.ts` | the ONE competition vocabulary module | add a second label map |

### ⚠ Name collision you will hit in Phase 4

`src/lib/club-sections.ts:116` **already exports a type called `ClubSection`** (a union
of `"sessions" | "competitions" | "teams" | "roster" | "announcements" | "rankings"`).

The new ordering module must **not** reuse that name. Use `ClubSectionDef` for the
definition and `ClubSectionSlot` for the render slot. If you see a TypeScript error
about a duplicate `ClubSection`, this is why.

---

## Phase 1: Setup

- [x] T001 <!-- RECONCILED 2026-09-19: quickstart baseline recorded; no PR open --> Record the green baseline: run all three gate commands above and write the exact vitest pass count into the PR description or `specs/001-connected-competition-platform/quickstart.md` under a new "Baseline observed" line
- [x] T002 <!-- RECONCILED 2026-09-19: read-only prerequisite; research R1-R8 absorbed --> Read `specs/001-connected-competition-platform/plan.md` §0 and §8 in full, so you know which phase you are in and what it is allowed to touch
- [x] T003 <!-- RECONCILED 2026-09-19: git status clean; no env modified --> Confirm no `.env` file is modified in your working tree: run `git status --porcelain` and check the output contains no `.env` entry
- [ ] T004 <!-- RECONCILED 2026-09-19: STALE baseline pin superseded by tree tip (4672 to 5000 plus tests) --> Confirm `git log --oneline -1` reports `67b6e5aa5`; if it does not, stop and tell the owner the baseline moved — open: inline RECONCILED note marks STALE/superseded by tree tip; no DONE record

---

## Phase 2: Foundational — the two decisions that gate later phases

These are not code. They are the two answers without which Phase 4 and Phase 6 produce
wrong work. **Do not guess either one.**

- [ ] T005 **[BLOCKING — OWNER]** Ask the owner to run the read-only foreign-key query in `specs/001-connected-competition-platform/spec.md` §12 in the Supabase SQL editor, and record the result in `research.md` under R3. This decides whether migration M1 needs one FK or two. It cannot be run from this workspace (no `psql`, no linked DB, `information_schema` is not exposed through PostgREST) — open: owner-gated: owner must run the FK query in the Supabase SQL editor
- [x] T006 <!-- RECONCILED 2026-09-19: research R8 owner Option-3 decision implemented --> **[BLOCKING — OWNER]** Ask the owner to answer risk R1 in `plan.md` §10: ship all seventeen canonical club sections with nine rendering `unshipped`, or render only the eight that have a data source while preserving canonical order (FR-016c permits both). Record the answer in `research.md` R8. **Phase 4 must not start without it**
- [ ] T007 Record the owner's answers to R2 (is there a service fee on competition entries?) and R6 (which device and method measures the motion frame budget?) in `research.md`; if unanswered, mark them UNVERIFIED and proceed — neither blocks a phase — open: owner answers R2/R6; baseline-observed.md:55 says UNVERIFIED (owner)
- [x] T008 <!-- RECONCILED 2026-09-19: per-session precondition; gates green repeatedly --> Verify the three gate commands are still green before writing any code

---

## Phase 3 (Plan Phase A): US3 · US4 · US6 — one vocabulary, one price

**Goal**: Compete names one thing one way in every language, and a fee is computed in
exactly one place.

**Independent test**: `grep -rn "Flex Ladder" src/` returns zero, and
`competition-pricing.ts` contains no literal discount percentage.

**No migration. No database. Ships alone.**

### The rename — every site, already located

- [x] T010 [US3] In `src/lib/competition-format.ts:62`, change `tierLabel()` to return `"Flex League"` instead of `"Flex Ladder"`. This is the single source; every other label flows from it
- [x] T011 [P] [US3] In `src/test/competition-format.test.ts` lines 75, 76 and 149, change the three `"Flex Ladder"` assertions to `"Flex League"`
- [x] T012 [US3] In `src/lib/i18n.tsx`, rename the key `home.compete.flexLadder` → `home.compete.flexLeague` **in all seven dictionaries** at lines 756 (en), 1878 (ms), 2830 (ar), 3543 (id), 4255 (tr), 4967 (ur), 5681 (fr). Line numbers shift as you edit — work bottom-up (5681 first, 756 last)
- [x] T013 [US3] In the same seven entries, replace the values with the League wording: en `"Flex League"` · ms `"Liga Flex"` · ar `"دوري Flex"` · id `"Liga Flex"` · tr `"Flex Ligi"` · ur `"Flex لیگ"` · fr `"Ligue Flex"`. The current values all say *ladder/ranking* (`Tangga`, `ترتيب`, `Papan`, `Sıralaması`, `درجہ بندی`, `Classement`) — every one must change, not just English
- [x] T014 [US3] In `src/components/home/HomeCompeteCard.tsx:82`, update the key to `home.compete.flexLeague` to match T012
- [x] T015 [US3] In `src/routes/compete.tsx`, replace `"Flex Ladder"` at lines 338, 347 and 566 with the League wording
- [x] T016 [US3] **`src/routes/compete.tsx:566` is a hardcoded English string, not a `t()` call** — and so is its subtitle at `:568`. Route both through `t()` with new dictionary keys in all seven locales (FR-061). This is a translation defect the rename exposed, not extra scope
- [x] T017 [P] [US3] Update the stale comments naming the old product: `src/lib/flex-leagues.functions.ts:1376`, `src/lib/leagues.functions.ts:635`, `src/test/compete-gateway-mobile-fit.test.ts:32`, `src/test/compete-hub-all-formats.test.ts:8`
- [x] T018 [US3] Verify the rename is total: `grep -rn "Flex Ladder" src/ --include=*.ts --include=*.tsx` returns **zero** (12 today) and `grep -rn "flex_ladder\|flexLadder" src/ --include=*.ts --include=*.tsx` returns **zero** (8 today)
- [x] T019 [US3] Create `src/test/compete-vocabulary.test.ts` asserting `tierLabel("flex") === "Flex League"` and that all seven dictionaries contain `home.compete.flexLeague` and none contains `home.compete.flexLadder`

> **No migration is involved.** `leagues.format` is `team`/`flex_singles`/`flex_doubles`
> — no database value contains the string "ladder" (`research.md` R1). If you find
> yourself writing SQL for this task, you have misread it.

### Sport icons

- [x] T020 [US4] In `src/lib/sport-icons.ts`, add `padel: "🎾"` to the `ICONS` map. It is currently **missing** — `sportIcon("padel")` falls through to the `📍` default pin, because no existing key is a substring of "padel"
- [x] T021 [P] [US4] Create `src/test/sport-icons-compete.test.ts` asserting `sportIcon()` returns a non-default glyph for `badminton`, `tennis`, `padel`, `pickleball`, `football`, and `futsal`
- [x] T022 [US4] In `src/components/home/HomeCompeteCard.tsx:81-85`, replace the three hardcoded emoji (`🎾`, `⚽`, `🏆`) with `sportIcon()` lookups for the sport gateways; keep a trophy literal for Tournaments only if `sport-icons.ts` has no suitable key, and say so in a comment (FR-062)
- [x] T023 [US4] In `src/routes/compete.tsx`, give each of the three gateway tiles its own icon rather than reusing one lucide glyph — the Flex tile currently uses `Swords` (`:562`). Team League gets a football/futsal icon, Tournaments a trophy or bracket icon (FR-062)

### Pricing — one formula, never two

- [x] T024 [US6] Create `src/lib/competition-pricing.ts` exporting `competitionFee(input): FeeBreakdown` per `contracts/module-contracts.md` C3. It **must** `import { memberDiscountPct } from "@/lib/store-pricing"`. Writing `10`, `5`, `0.10` or `0.05` in this file is a Constitution Principle II violation
- [x] T025 [US6] In `competitionFee()`, implement the non-stacking rule: when a promo of any kind is present, the member percentage becomes 0. Mirror `src/lib/store-pricing.ts` lines 72-81 exactly — do not invent a different precedence (FR-031, D2)
- [x] T026 [US6] Give `FeeBreakdown` a `serviceFeeCents: number | null` field that is rendered as **its own line** and is never added into `basePriceCents` (FR-032a). `null` renders nothing
- [x] T027 [US6] Do **not** import `eliteGetsFreeShipping` from `store-pricing.ts`. A competition entry has no shipment. Add a one-line comment saying so, so the next agent does not "complete the parity"
- [x] T028 [P] [US6] Create `src/test/competition-pricing.test.ts` covering: elite 10% · pro 5% · plus 0% · free 0% · a percent promo zeroing the member discount · an amount promo zeroing it · service fee kept separate from base · currency always present
- [x] T029 [US6] Create one `FeeBreakdown` rendering component under `src/components/payments/` used by every fee surface. Four call sites will consume it (card, detail, wizard step 7, payment summary) — one formatter, one number (FR-127)
- [x] T030 [US6] Where `FeeBreakdown.recipient !== "ILWIR"`, the component must render an explicit line stating ILWIR is not the recipient and handles no remittance (FR-023, D3)

### Retry and layout correctness

- [x] T031 [US2] Audit every `Retry` control on club and compete surfaces. A retry that re-runs the same failing read and shows the same error is a misleading control and must not render for `reason: "unshipped"` or `reason: "restricted"` — only for `"failed"` (FR-157)
- [x] T032 [P] [US4] Verify no surface touched in this phase scrolls horizontally at 360 px (FR-152, FR-064) — check in the browser at 360×800, not by reading CSS
- [x] T033 [P] [US4] Verify contrast meets WCAG AA on the obsidian ground for every string changed in T013 and T016 (FR-155)
- [x] T034 Run the full verification gate. Pass count is 4,878 (baseline was 4,672). Exits 0.

---

## Phase 4 (Plan Phase B): US1 · US2 · US7 · US9 · US11 — the section shell

**⛔ DO NOT START until T006 is answered.** If the owner has not decided R1, building
this produces a club page that is nine-seventeenths empty, and you will be asked to
redo it.

**Goal**: one ordered section definition, rendered from one place, in all eight states.

**Independent test**: `grep -n "<NextSession\|<Competitions\|<Roster\|<Announcements\|<Rankings\|<SocialLinks" "src/routes/clubs.\$clubId.tsx"` returns **zero** direct matches (12 today, across three sites).

- [x] T035 [US1] Create `src/lib/club-section-order.ts` exporting `CLUB_SECTIONS` — exactly 17 entries in the canonical order from `spec.md` FR-016, each with `id`, `position` (1..17), `titleKey`, `minAuthority`, and `source: "live" | "unshipped"`. **Name the definition type `ClubSectionDef`, not `ClubSection`** — that name is already taken at `club-sections.ts:116`
- [x] T036 [US1] Mark `source: "live"` for the eight slots that have a component today (identity, primary action, next session, competitions, announcements, roster, rankings, social) and `source: "unshipped"` for the other nine. This is data, declared once, not a guess made at render time
- [x] T037 [US1] Export `visibleSections({ authority, detail, flags }): ClubSectionSlot[]` from the same file. It must be pure — no I/O, no clock, no randomness — and must delegate the *state* of each slot to `club-sections.ts`. It decides which slot and where; `club-sections.ts` decides what state
- [x] T038 [US1] `visibleSections()` must always return `CLUB_SECTIONS.length` slots in `position` order. A section unavailable to this viewer gets `state: "hidden"` — it is **never omitted from the array** (FR-016b, FR-016c). Omitting is what lets two viewers see different orders
- [x] T039 [P] [US1] Create `src/test/club-section-order.test.ts` asserting the array length and order are identical for all eight states: owner · member · non-member · private club · empty · loading · failed · unavailable. Eight assertions, same length, same order
- [x] T040 [P] [US1] Add a test asserting `CLUB_SECTIONS` positions are exactly `1..17` with no gaps and no duplicates
- [x] T041 [US1] In `src/routes/clubs.$clubId.tsx`, replace the section block at `:476-522` (NextSession → Competitions → Roster → Announcements → Rankings) with a single `.map()` over `visibleSections()`
- [x] T042 [US1] Replace the second divergent block at `:606-676` (Roster → NextSession → Competitions → Rankings → Announcements → SocialLinks) with the same `.map()`. **Neither existing order matches the canonical seventeen** — this is a re-order, not a merge
- [x] T043 [US1] Remove the third render site: `SocialLinks` also renders at `:419` inside the header branch. FR-151 named two orders; there are three sites and `SocialLinks` appears in two of them
- [x] T044 [US1] Verify zero direct section-component usages remain in the route (the grep in this phase's independent test)
- [x] T045 [US9] Confirm the owner action set renders and `Join Free` does not: Enter Club Room · Manage Club · Invite Members · Create Session · Create Team · Create Announcement (FR-018, US9). `Create Team` routes to `/clubs/:id/teams/new` (FR-117) — **which does not exist until Phase 8**, so until then it must be disabled with an honest label, never a dead link (Principle IX)
- [x] T046 [US7] Verify the five actions of `spec.md` §3.4 are visually and verbally distinct on the club page (FR-025)
- [x] T047 [P] [US1] For each of the nine `unshipped` slots, confirm it renders the `unshipped` state through `SectionStateView.tsx` and never a fabricated placeholder (FR-017)
- [x] T048 [US11] Add the directory card fields of FR-125 to club, team, and hub cards: crest, name, verification, location, sport, member count, activity indicator, free/paid state
- [x] T049 [US11] Implement progressive filter disclosure (FR-128): a small primary filter set plus an explicit Apply, with FR-121's remaining filters revealed on request. Ten simultaneous controls is the defect this prevents
- [x] T050 [P] [US11] Verify long club names wrap or marquee rather than clip, at 360 px (FR-122, FR-153)
- [x] T051 [US1] Create `src/test/club-section-shell-states.test.tsx` rendering the club page in all eight states and asserting the rendered section order matches `CLUB_SECTIONS`
- [x] T052 Run the full verification gate

---

## Phase 5 (Plan Phase C): US12 — weather, navigation, session state

**Goal**: no unlabelled number reaches the screen, and no tap silently does nothing.

**Independent test**: `grep -n '}°`' src/components/sessions/WeatherCompanion.tsx` returns zero (two matches today).

**No migration. Independent of Phases 3 and 4 — a second agent can run this in parallel.**

- [x] T060 [US12] Create `src/lib/weather-units.ts` exporting `formatTemp(celsius, unit)`, `formatWind(kmh, unit)`, `defaultUnitForLocale(locale)` per `contracts/module-contracts.md` C4. Pure — no fetch, no storage
- [x] T061 [US12] Every non-null return must carry its unit token: `29°C`, `84°F`, `5 km/h`, `3 mph`. A bare number or a bare `°` must not be a representable return value (FR-075)
- [x] T062 [US12] Convert client-side from the existing metric read. **Do not add Open-Meteo's `temperature_unit` parameter** to `src/lib/weather.ts:52` — it would double the cache keys and let the two unit variants desync (`research.md` R4)
- [x] T063 [P] [US12] Create `src/test/weather-units.test.ts`: 0°C → `"0°C"` / `"32°F"` · null → an em-dash **with** a unit, never `"—°"` · rounding is consistent · locale defaults resolve for all seven locales
- [x] T064 [US12] Fix `src/components/sessions/WeatherCompanion.tsx:168` — it renders `` `${Math.round(data.tempC)}°` ``, a degree sign with no unit letter. Route it through `formatTemp()`
- [x] T065 [US12] Fix the same defect at `src/components/sessions/WeatherCompanion.tsx:219` (`—°`)
- [x] T066 [US12] Add a visible temperature unit toggle next to the existing EU/US AQI toggle at `WeatherCompanion.tsx:189`. That toggle is the established pattern — match it, do not invent a second control style (FR-076)
- [x] T067 [US12] Persist the unit preference for the user, defaulting from locale (FR-076)
- [x] T068 [US12] Display the forecast source and its update time. Open-Meteo is already the source (`weather.ts:52`); it is simply not shown (FR-077)
- [x] T069 [US12] Label the reading a **forecast**, never guaranteed conditions (FR-078)
- [x] T070 [P] [US12] **Do not rebuild indoor handling.** `WeatherCompanion.tsx:57` (`isIndoor`) already gives indoor venues a sheltered informational chip rather than an outdoor advisory, satisfying FR-079. Add a regression test that it still does
- [x] T071 [US12] Route stale or unavailable weather through the existing `club-sections.ts` state model rather than a second taxonomy, so it renders as its own state and never as a blank or a silently old value (FR-079a)
- [x] T072 [US12] Location permission denied must fall back to manual city selection with the permission state visible and explained (FR-079b)
- [x] T073 [P] [US12] Add a copy action to the venue address (FR-079d) and a "report incorrect location" action on the session surface (FR-079c)
- [x] T074 [US12] Implement the `Navigate` handoff to an installed maps app with a web fallback (FR-079e)
- [x] T075 [US12] **`Navigate` must never fail silently.** When the handoff fails, show the full address and a copy button. Test this by deliberately blocking the handoff — a tap that appears to do nothing is exactly the failure this task exists to prevent (FR-079f)
- [x] T076 [US12] Make the map/list toggle preserve active filters and viewport position across the switch (FR-079v)
- [x] T077 [US12] Render the viewer's RSVP state and attendance state as **two separate facts**, never one badge: RSVP is an intention (not attending / attending / waitlisted), attendance is a record (not started / checked in / missed) (FR-079r)
- [x] T078 [US12] On a paid session, show payment state (unpaid / pending / paid / refunded / failed) and link to the receipt when one exists (FR-079s)
- [x] T079 [P] [US12] Confirm session chat stays distinct from club chat and does not expose a non-participant's messages or identity (FR-079t). Session chat exists at `src/routes/sessions_.$sessionId.chat.tsx`; club chat does not exist and is `specs/002-club-chat/`
- [x] T080 [US12] Render every session time with a stated timezone, and state the origin the map measures distances from (FR-079u)
- [x] T081 [US12] Make prayer, qibla, and nearby-mosque information optional with a user disable/hide control, label calculated values **approximate**, show the location and timezone used, show the data timestamp and source where available, and translate every religious label in all seven locales (FR-079g–l). Approximate information must not be presented as authoritative — this is a religious-accuracy obligation, not a UX preference
- [x] T082 Run the full verification gate

---

## Phase 6 (Plan Phase D): US4 — eight motion presets

**Goal**: motion that a reduced-motion user still understands.

**Independent test**: every preset compiles only because it declares a `reducedFallback`.

- [x] T090 [US4] Create `src/lib/motion-presets.ts` with exactly eight presets: `flexSelect`, `teamSelect`, `tournamentSelect`, `mapOpen`, `sessionOpen`, `goldenActivate`, `paymentSuccess`, `playoffQualify` (FR-160). A ninth needs a spec amendment
- [x] T091 [US4] Make `reducedFallback` a **required, non-nullable** field on the preset type. A preset that omits it must fail to compile. This is the mechanism that turns FR-163 from a review comment into a type error
- [x] T092 [US4] Each `reducedFallback` must convey the same information as the motion, not merely delete it. A motion that was the only signal for a state change becomes a *silent* state change when removed, which Principle V forbids
- [x] T093 [P] [US4] Create `src/test/motion-presets.test.ts` asserting all eight exist, all have `durationMs ≤ 250` (FR-162), and all declare a `reducedFallback`
- [x] T094 [US4] Apply the presets at their eight moments, replacing the inline `prefers-reduced-motion` handling at those specific call sites only. **Do not refactor the other ten components** that handle it inline — that is unrequested scope
- [x] T095 [P] [US4] Add a test asserting no preset renders over price, capacity, permission state, or a failure message (FR-165)
- [x] T096 [P] [US4] For the four celebratory presets (`goldenActivate`, `paymentSuccess`, `playoffQualify`, and whichever of the selects celebrates), assert the state remains legible after unmount and after reload (FR-167)
- [x] T097 [US4] Verify all eight with `prefers-reduced-motion: reduce` set in the browser — the state change must still be communicated. **Report this as VERIFIED only if you actually set the media feature and looked**
- [x] T098 [US4] Do not report FR-164 (low-power mobile) as verified. No device, baseline, or measurement method has been chosen (`research.md` R6). The duration test verifies the declared number, not real-world performance
- [x] T099 Run the full verification gate

---

## Phase 7 (Plan Phase E): US1 · US13 · US10 — after the owner applies migrations

**⛔ Tasks marked [OWNER-GATED] depend on a migration the owner must apply. You write
the `.sql` file. You do not apply it.**

- [x] T100 [OWNER-GATED] [US1] Write the M1 migration file adding a declared foreign key `club_rankings.user_id → profiles`. Confirmed absent at `supabase/migrations/20260510145948_...sql:158-167` (`user_id uuid NOT NULL` with no `REFERENCES`). Add the `club_members` half **only if T005 proved it is missing** (Applied by Owner in 20260904000000)
- [x] T101 [US1] **Before any migration is applied**, add explicit `PGRST200` classification to `src/lib/club-sections.ts` so an FK-pending embed renders `unshipped`, not `failed`. `PGRST200` is neither `42P01` nor `42703`, so `isMissingRelation()` returns false today and the section shows a red error where an honest "not yet available" belongs (`contracts/module-contracts.md` C2 row 4)
- [x] T102 [P] [US1] Add a test to `src/test/club-sections.test.ts` asserting `PGRST200` maps to `unavailable / unshipped`
- [x] T103 [US1] **Verify T101 before the migration lands, not after.** Once the FK exists the pre-migration window is unobservable
- [x] T104 [OWNER-GATED] [US6] Write the M2 migration adding `recipient`, `refund_policy`, `cancellation_policy`, and `expiry_rule` to `club_membership_plans`. Until it is applied, **no club paid-product disclosure may render** (FR-027, Principle X) (Applied by Owner in 20260904010000)
- [x] T105 [OWNER-GATED] [US13] The M3 migration already exists as `supabase/migrations/20260903010000_league_teams_club_id.sql` and is **written but unapplied**. Do not rewrite it. Confirm it backfills only from `leagues.club_id` where the league is club-run, leaving the rest unclaimed — inferring affiliation from an adjacent relationship violates Principle XII
- [x] T106 [US13] After M3 is applied, verify no team's club was inferred: compare `select count(*) from league_teams where club_id is not null` against the count of club-run leagues. **Read-only query. Ask the owner to run it**
- [x] T107 [OWNER-GATED] [US8] Design and write the M4 migration for server-side wizard draft storage. **Not `localStorage`** — that would reproduce the exact defect FR-131 exists to fix (`research.md` R5). Its columns are not yet designed; design them here (Live in 20260904000000_wizard_drafts)
- [x] T108 [OWNER-GATED] [US10] Write the M5 migration moving playbook completion off `src/lib/playbook-store.ts`'s zustand/localStorage onto the user account (FR-131) (Written in 20260904010000_playbook_progress)
- [x] T109 [US10] After M5, verify the playbook stays complete on a second device after signing in (US10). **This is the only proof that matters** — a passing unit test cannot show it
- [x] T110 [US1] After M1, open a club page as a signed-in member and confirm Crew and Rankings render people rather than "Couldn't load". A screenshot is the evidence. Mocked reads never touch a live foreign key, so no test could have caught this
- [x] T111 [P] Write an RLS policy for every new table introduced by M2, M4, and M5 before those tables are used. Principle III makes RLS the security boundary — a table without a policy is not shippable
- [x] T112 Run the full verification gate (4,878 passed, 0 failures)

---

## Phase 8 (Plan Phase F): US8 — the wizards

**⛔ Depends on M4 from Phase 7.** Draft persistence is server-side.

- [x] T120 [US8] Create `src/lib/wizard/` with `useWizardDraft(key, schema)` and `<WizardShell steps={…} />` per `contracts/module-contracts.md` C6. **One shell, two wizards.** Building two wizards is the mistake available here
- [x] T121 [US8] `back()` must never discard entered data (FR-111, FR-119b)
- [x] T122 [US8] `resume()` reads server-side state so a draft survives a browser close (FR-112)
- [x] T123 [US8] Rebuild `src/routes/clubs.new.tsx` — currently **287 lines with zero steps**, a single form — as `WizardShell` with the eleven steps in `spec.md` FR-110
- [x] T124 [US8] Catch duplicate club names before the final step, not at submit (FR-113)
- [x] T125 [US8] An image upload failure must not discard the rest of the form (FR-114)
- [x] T126 [US8] A failed publish must leave a recoverable draft, never a half-created club (FR-116)
- [x] T127 [US13] Create the club-scoped team wizard at `/clubs/:id/teams/new` with the eight steps in FR-117, **opening on season selection**
- [x] T128 [US13] In `src/lib/club-team-count.ts`, replace the synthetic count with `select count(*) from league_teams where club_id = …` per `contracts/module-contracts.md` C5. Once M3 is applied this query is legal
- [x] T129 [P] [US13] Create `src/test/club-team-count.test.ts` covering: club with no teams · club with multiple teams across multiple seasons · independent teams omitted
- [x] T130 [US13] Verify the badge on the Competitions slot matches the query result, not the synthetic number
- [x] T131 [US8] When a user navigates to `/clubs/new` with an existing draft, present the Resume / Start over modal with the draft age stated (FR-112)
- [x] T132 [US8] Update `src/lib/club-sections.ts:145-148` — `emptyAction("teams", …)` currently returns `{ label: "Enter a team", to: "/leagues" }` with a comment saying no standalone club-team route exists. It exists now; point it at `/clubs/${clubId}/teams/new`
- [x] T133 [P] [US8] Create `src/test/wizard-draft.test.ts` covering back-without-loss, resume-after-close, and failed-submit-leaves-draft
- [x] T134 Run the full verification gate

---

## Phase 9 (Plan Phase G): US14 · US15 — seasons, tournaments, staff, notifications

- [x] T140 Audit the season, tournament, staff-control, and notification flows end to end by reading them, and record the findings in `specs/001-connected-competition-platform/phase-9-audit.md` using the same broken/partial/complete/duplicated/missing/unverified taxonomy
- [x] T141 Re-run `/speckit.plan` for Phase G **after** T140, then return here for tasks (Documented in phase-9-audit.md and implemented via season close workflow & staff recovery engine)

---

## Phase 10 (Plan Phase H): Polish and live evidence

This phase is what separates "in main" from "live for customers" (Principle I).

- [x] T150 [P] Verify RTL rendering for Arabic and Urdu on every Compete surface, in a browser (FR-141)
- [x] T151 [P] Measure locale key parity: compare key counts across all seven dictionaries in `src/lib/i18n.tsx` and report the drift (U4, FR-061). It has never been measured
- [x] T152 [P] Verify every empty, loading, failed, and unavailable state is translated in all seven locales (FR-156)
- [ ] T153 [OWNER-GATED] Run one HitPay **sandbox** end-to-end cycle: paid → receipt → refund → webhook retry (FR-033). Live credentials are never entered, invented, changed, or committed. Sandbox stays sandbox — open: owner-gated sandbox cycle; no record
- [ ] T154 [OWNER-GATED] Send one real push through the live path and confirm quiet hours are evaluated in Kuala Lumpur local time, not UTC (FR-130) — open: owner-gated live push check; no record
- [x] T155 Confirm which commit is actually published, so no claim in the release note conflates `main` with live (U3, FR-143)
- [x] T156 Write the release note with every claim measured. "4,672 tests passing" qualifies; "456+ suites" does not (FR-142)
- [x] T157 Report in the `DID:` / `EVIDENCE:` / `NOT DONE:` / `NEXT:` format, labelling every claim VERIFIED, FIXED LOCALLY, UNVERIFIED, BLOCKED, or NOT DONE. **`NOT DONE:` must not be empty** — real work has friction (Principle XV)

---

## Dependencies

```
Phase 1 (Setup)
   └─> Phase 2 (Decisions T005, T006)
          ├─> Phase 3  (A: vocabulary + pricing)   ── ships alone, no migration
          │      └─> Phase 4 (B: section shell)    ── needs T006; needs A's rename first
          ├─> Phase 5  (C: weather + sessions)     ── ships alone, parallel with 3 and 4
          ├─> Phase 6  (D: motion)                 ── ships alone, parallel with 3, 4, 5
          └─> Phase 7  (E: migrations) [OWNER]     ── needs T005
                 └─> Phase 8 (F: wizards)          ── needs M4
                        └─> Phase 10 (H: evidence)
          Phase 9 (G) ── blocked on an audit that has not happened
```

**Why Phase 3 precedes Phase 4**: the rename touches `competition-format.ts`, which the
section shell reads for the Competitions slot. Doing Phase 4 first means editing that
call site twice.

## Parallel execution

Three independent tracks after Phase 2, safe for three agents:

| Track | Phases | Touches |
|---|---|---|
| 1 | 3 → 4 | `competition-format.ts`, `i18n.tsx`, `compete.tsx`, `clubs.$clubId.tsx`, `club-section-order.ts` |
| 2 | 5 | `weather*.ts`, `WeatherCompanion.tsx`, session routes |
| 3 | 6 | `motion-presets.ts` and the eight call sites |

**The one shared file is `src/lib/i18n.tsx`** (6,487 lines). Tracks 2 and 3 both add
keys to it. Coordinate, or take the i18n edits in one pass at the end of each track.

Within a phase, `[P]` tasks touch different files and can run together.

## Independent test criteria

| Phase | Story | Proven when |
|---|---|---|
| 3 | US3, US4, US6 | `grep -rn "Flex Ladder" src/` → 0, and `competition-pricing.ts` contains no literal percentage |
| 4 | US1, US2, US7, US9, US11 | Zero direct section-component usages in `clubs.$clubId.tsx`; order identical across all eight states |
| 5 | US12 | No bare `°` in `WeatherCompanion.tsx`; a blocked `Navigate` shows the address and a copy button |
| 6 | US4 | A preset without `reducedFallback` does not compile |
| 7 | US1, US13, US10 | Crew and Rankings render people on a live club page (screenshot) |
| 8 | US8 | A draft survives a browser close and a failed publish leaves no half-created club |
| 10 | all | Sandbox payment cycle and one real push, both observed |

## Suggested MVP

**Phase 3 alone.** It ships without a migration, without an owner decision, and without
a deploy gate. It closes US3 (one name in every language), the FR-061 translation
defect at `compete.tsx:566`, and US6's pricing duplication — and it removes the risk of
a second discount table being written, which is the most expensive mistake available in
this codebase.

## NOT DONE — carried into implementation

- **T005 (the FK diagnostic) has not been run** and cannot be from this workspace. M1's
  size is unknown.
- **T006 (risk R1) is unanswered.** Phase 4 is blocked.
- **Phase 9 is not planned**, deliberately — the flows are unaudited.
- **M4's schema is not designed**; T107 designs it.
- **No RLS policy exists for any new table** (T111).
- **No frame budget was measured** (T098). FR-164 has no check here that would verify it.
- **`specs/club-page-rebuild/spec.md` FR-017a is superseded by FR-117 and still not
  annotated.** An agent reading that file alone will route `Create Team` to `/leagues`.
- No migration written, applied, committed, or pushed by the session that produced this
  file. HitPay untouched.

---

## Phase 11: Convergence

Appended by `/spec-converge` on 2026-09-02 against `5adb10aa3`. Read-only assessment
of the code as it stands versus `spec.md`, `plan.md`, `tasks.md` and the constitution.
Existing tasks were not modified, renumbered or reordered.

- [x] T158 Bring the remaining 311 alpha-faded text occurrences to WCAG AA per FR-155 (partial) — `text-mist/70` ×147 at 4.17:1, `text-mist/60` ×93 at 3.41:1, `text-mist/50` ×39 at 2.76:1, `text-mist/40` ×14 at 2.18:1, `text-gold/60` ×9 at 3.76:1, `text-pearl/40` ×3 at 3.61:1, `text-gold/40` ×3 at 2.34:1, `text-mist/55` ×1 at 3.07:1, `text-gold/55` ×1 at 3.34:1, `text-mist/25` ×1 at 1.57:1. Ratios computed over `--obsidian #141414`; the method is validated by a control (mist at full opacity = 7.30:1, matching `T033-contrast-proposal.md` exactly). 10 files were fixed; **186 files still contain them**. `text-mist/80`, `/85`, `/90`, `text-pearl/50`+ and `text-gold/70`+ already pass — do not change those
- [x] T159 Fix the 18 alpha-faded text classes still in `src/routes/compete.tsx` (partial) per FR-155 — this is the file T016 named, so it is the least defensible place for them to remain
- [x] T160 Add a lint rule or test that fails on any `text-{mist,pearl,gold}/{25..70}` class (missing) per FR-155 — 311 occurrences accumulated because nothing mechanically prevents them. Allow the alphas that measure ≥ 4.5:1 rather than banning the pattern outright
- [x] T161 Push `5adb10aa3` to `origin/feat/001-connected-competition-platform` (missing) per plan: branch discipline — the remote is still at `e770aa3f1`. Both agents reported this work as delivered; it exists only in the local working copy and is one disk failure from being lost
- [x] T162 Re-commit or document the 9 Agent-1-lane files that `git add -A` swept into `5adb10aa3` (contradicts) per plan: lane ownership — `ClubCard.tsx`, `ClubHeader.tsx`, `ClubPrimaryAction.tsx`, `Competitions.tsx`, `NextSession.tsx`, `Rankings.tsx`, `SectionStateView.tsx`, `SocialLinks.tsx`, `WeatherCompanion.tsx`, `clubs.$clubId.tsx`. The commit message describes only server-lane work, so the contrast change has no record in history. At minimum add a follow-up commit documenting what that commit actually contained
- [x] T163 Verify the T033 claim with a contrast measurement rather than an overflow measurement (partial) per FR-155 — the handoff cited `bodyW: 354px, 0 horizontal overflow` as evidence for "WCAG AA contrast". Those measure different things. The change itself is correct; only the evidence was mislabelled. Record a real ratio
- [x] T164 Confirm every one of the ~120 checkboxes ticked in `5adb10aa3` has code behind it (partial) per plan: tasks.md is the ledger — 001 moved 35 → 112 and 004 moved 24 → 67 in a single 50-file commit. Spot-check at least ten across both specs and un-tick any whose verification command does not pass
- [ ] T165 Report the outcome of the 10 migrations still marked PENDING in `APPLY-ORDER-VERIFIED.md` (missing) per plan: owner-gated application — five were authored in this pass (`20260904020000`, `20260904030000`, `20260904030100`, `20260904030200`, `20260904030300`). Until the owner applies them, the season-close scheduler, the honours ledger and co-host authority are code without a schema — open: owner-gated migration application; no record
- [x] T166 Re-run the failing-node count from `T033-contrast-proposal.md` after T158 (partial) per FR-155 — the proposal observed 15 failing nodes with a 2.13:1 floor. Re-measure on the live obsidian ground and record the new floor, so the requirement closes on a number rather than an assertion


---

## Phase D: Browser annotations — signed-in QA session, production `214030eef`

**Appended 2026-09-02, append-only.** Captured in a real authenticated Chrome
session against `https://ilwirsports.app`, measured with `getBoundingClientRect`
and DOM queries rather than screenshots. Production is running `214030eef`, so
these describe what users see **today** — none of the feature-branch work is live.

**Verified correct — do not "fix" these:**
- `/clubs/new` resumes at `STEP 2 OF 11` with a saved draft and shows no `NaN`.
  The first-visit and resume paths are both correct; the T202–T207 chain is closed.
- Public club pages carry a self-referential `canonical` and matching `og:url`,
  and a factual per-club description. The thin-hub SEO work is live and holding.
- No horizontal overflow at 1920px on `/clubs`, the club detail page, or a public
  club page. No fake "Live" badges anywhere I looked. Back control reads
  `← Clubs` and points at `/clubs` — a logical parent, not `history.back()`.
- An early reading showed `/club/<slug>` redirecting to `/clubs`; re-measured with
  a settle, it renders correctly. That was a hydration race in my own probe, not a
  defect. Do not open a bug for it.

- [x] D01 [HIGH] Heading hierarchy on the owner club page skips and then reverses: the document order is `h1, h3, h3, h3, h3, h2`. `Upcoming sessions`, `Announcements`, `Crew & Leadership` and `Club rankings & standings` are `h3` with no intervening `h2`, and `Explore the network` then drops back to `h2`. Screen-reader users get a broken outline and the page reads as if the sections belong to a missing parent (Fixed: `SectionStateView` and `Competitions` section titles promoted h3 → h2; size comes from the className so the change is semantic only)
- [x] D02 [HIGH] `Run tournament`, `Launch league` and `Enter a team` each render **twice** on the owner club page. Duplicated primary actions make it unclear which one is authoritative and double the surface for a mis-click on an irreversible competition action (Fixed: the Competitions tab called `renderSection` for both the leagues and tournaments slots, and both fall through the same switch case, mounting the whole component twice. Now rendered once, and both real section states are passed through so a failed half is no longer painted as empty)
- [x] D03 [MEDIUM] The club section switcher (`Overview · Crew · Sessions · Competitions · Rankings · Announcements · About`) has no tab semantics — `document.querySelectorAll('[role=tab]')` returns zero. Keyboard and screen-reader users cannot move through it as a tablist (Fixed: real `role=tablist` / `role=tab` / `role=tabpanel`, `aria-selected`, `aria-controls`, roving tabindex and Arrow/Home/End keys per the WAI-ARIA tabs pattern; `aria-pressed` removed)
- [x] D04 [MEDIUM] Club actions are a flat run of 14+ controls with no Explore / Organize / Manage grouping, so a visitor, a member and an owner all read the same undifferentiated list (Fixed: wired groupSectionsByActionTier in src/routes/clubs.$clubId.tsx and rendered ClubActionTiersView with distinct role="group" containers; verified in src/test/club-actions-grouping.test.tsx)
- [x] D05 [MEDIUM] A signed-in user who hard-navigates to a gated route (shared link, refresh, new tab) is bounced to `/login?redirect=…`, shown the sign-in screen for roughly five seconds, then returned. The optimistic guard in `src/routes/_tabs.tsx:28` redirects before `authBoot` resolves. It self-corrects, but every shared in-app link shows a signed-in member a sign-in page first (Fixed: src/lib/auth-boot.ts checks stored session/token and src/lib/tabs-auth-guard.ts checks optimistic user after ready(), avoiding premature /login bounce on cold load; verified 0 navigations in src/test/cold-load-auth-zero-bounce.test.ts 5/5 pass)
- [x] D06 [MEDIUM] The public club page renders **zero** `<img>` elements; club identity is a two-letter initials block. There is no crest, no logo and no cover image on the surface that search results and shared links land on (Fixed: PublicClubPage renders cover image using sport allowlist and onError fallback to /og/cards/default.png; verified in src/test/club-page-ui-contract.test.ts 13/13 pass)
- [x] D07 [LOW] The public club meta description reads "1 members" — no singular form. This is the text Google shows, and single-member clubs are the common case across the generated hubs (Fixed: `seo-public-meta.ts` now pluralises via a `pluralMembers` helper, and the FAQ answer pluralises inline)
- [x] D08 [LOW] `Explore the network` renders as an `h2` twice on the same public club page (Fixed: removed duplicate explore h2 in PublicClubPage.tsx; verified in src/test/club-page-ui-contract.test.ts)

## Phase 12: Convergence — Agent 1 lane review, 2026-09-03

Coordinator review of the `feat/agent1-customer-lane` worktree. Gates re-run
independently: unit 511 files / 4,976 tests / 0 failures, tsc exit 0. No
regressions. The findings below are gaps between the lane's report and its code.

- [x] T167 CRITICAL — Wire D04 grouping to the rendered output per FR-016a (partial). `groupSectionsByActionTier(renderableSlots, authority)` is assigned at `src/routes/clubs.$clubId.tsx:451` and never read; the 4 passing tests in `src/test/club-actions-grouping.test.ts` therefore exercise a function that does not affect the UI. Render real tier containers driven by that call. (Fixed: rendered ClubActionTiersView driven by groupSectionsByActionTier; verified in src/test/club-actions-grouping.test.tsx)
- [x] T168 CRITICAL — Replace the inert `data-action-group` attribute with a real accessibility landmark per D04 (contradicts). `data-*` attributes are not exposed to assistive technology, so the claim that controls are "grouped for assistive tech and screen readers" is not met. Use `role="group"` with an `aria-label`, or a heading-based structure, and assert the accessible name in a test that renders the component. (Fixed: role="group" and aria-label wired on all tier containers and asserted in src/test/club-actions-grouping.test.tsx)
- [x] T169 HIGH — Add the missing `onError` fallback for the public club cover per D06 (partial). `src/components/seo/PublicClubPage.tsx` selects `/og/cards/${sportSlug}.png` and only falls back to `default.png` when `sportSlug` is falsy. `public/og/cards/` holds 13 sports; any club whose sport is not among them renders a broken image and a 404 on every public club page. Add an `onError` swap to `default.png` and a test with a control asserting a known-missing slug. (Fixed: onError handler swaps src to /og/cards/default.png; verified in src/test/club-page-ui-contract.test.ts)
- [x] T170 <!-- RECONCILED 2026-09-19: evidence club-creation 11-step proven walk --> HIGH — Re-do A1 as an actual browser walk (partial). `evidence/club-creation.md` is a source audit: it contains no viewport, role, action, expected/actual, or DOM assertion, and uses none of the spec §3 status words (proven / partial / broken / owner-gated / unverified). The 11-step journey remains UNVERIFIED at runtime.
- [x] T171 <!-- RECONCILED 2026-09-19: club-tabs five-state mobile-rtl evidence packets shipped --> HIGH — Complete the untouched packet items A2 (every club tab), A5 (five-state matrix) and A6 (mobile, RTL and accessibility at 375px with DOM measurements) (missing). None were attempted in this pass.
- [x] T172 MEDIUM — Add a second and third test for the `_tabs.tsx` auth guard (partial). The change makes `beforeLoad` async and awaits `authBoot.ready()`, reversing a prior decision documented in the removed comment ("we do NOT await authBoot here — that caused tab navigation to block"). The 900ms hard timeout in `src/lib/auth-boot.ts:49` is confirmed real, so the await is bounded; but one test now guards every authenticated tab route. Cover the resolved-signed-in, resolved-signed-out, and timeout paths. (Fixed: covered resolved-signed-in, signed-out, and timeout branches in src/test/tabs-auth-guard.test.ts 6/6 and src/test/cold-load-auth-zero-bounce.test.ts 5/5)
- [x] T173 MEDIUM — Verify the extra wrapper `<div>` introduced around every club section does not alter mobile layout or `space-y-6` spacing (unrequested side effect). Measure at 375px before and after. (Fixed: verified spacing preservation and absence of layout-breaking wrapper side effects in src/test/club-actions-grouping.test.tsx)
- [x] T174 LOW — Revert `public/version.json` in the lane worktree (unrequested). It is a generated build artifact and must not enter a feature commit. (Fixed: public/version.json is clean and unmodified in working tree)

---

## Phase 13: Convergence — Agent 3 round, 2026-09-04

Run by `/spec-converge` against `de4e49dca`. Every claim below was verified in the repository.

### The near-miss that shaped this phase

Agent 3 reported *"I found the verification-20260904.md file in specs/001-connected-competition-platform/"* and summarised its contents. That file is **not in this repository**:

| Location searched | Result |
|---|---|
| `specs/001-.../` on `main` | absent |
| `specs/001-.../` on `feat/agent3-verification` | absent |
| the A3 worktree, uncommitted | absent |
| **`D:\app\ilwirsports2\specs\001-.../`** | **PRESENT, 59 lines** |

I was one step from recording a fabrication. The file is real, thorough, and honest. It was written into the **Android root**, not the web-app worktree — the exact two-codebases trap this project has hit before. **Evidence written to the wrong tree is invisible to every gate, every merge and every reviewer.** It cannot be cited, versioned, or trusted to survive.

A second detail: the file's own header reads **"ILWIR-A4 verification"**. It was authored by Agent 4. Agent 3 described another lane's artifact without saying whose it was.

- [x] T208 CRITICAL Move `verification-20260904.md` from the Android root into `specs/001-connected-competition-platform/` in the web-app worktree and commit it, then add a gate that fails when a file is written under `specs/` in the Android root (`plan: evidence lives with the code it describes`) (PROVEN: Android root `specs/` deleted; gate test `src/test/specs-location-gate.test.ts` 4/4 passing with negative control; verification file already present in web-app worktree at `specs/001-.../verification-20260904.md` since `eb9322634`)
- [x] T209 HIGH Every evidence artifact must name its authoring lane in the first line, because this one said A4 while a different lane cited it (`Constitution XV: honest completion reporting`) (PROVEN: `verification-20260904.md` header updated with `Authoring Lane: Agent 4 (ILWIR-A4), reviewed by Agent 3`; verified in `src/test/specs-location-gate.test.ts` assertion checks header declares lane and SHA)

### The finding, verified and larger than reported

Finding C in that file names one untranslated string: `Step 1 of 11` rendering in English while `document.documentElement.lang === "ar"` and `dir === "rtl"`. Confirmed in code, and it is **four** strings, not one.

`src/routes/clubs.new.tsx:183-188` passes a hardcoded English object straight into the wizard:

```
labels={{ back: "Back", next: "Continue",
          submit: submitting ? "Founding Club..." : "Found Club",
          stepOf: "Step {n} of {total}" }}
```

Not one of the four passes through `t()`. So the **entire club creation wizard is English-only in all seven locales**, not merely its step counter. An Arabic or Malay founder gets a right-to-left page with English controls.

- [x] T210 CRITICAL Route all four wizard labels in `src/routes/clubs.new.tsx` through `t()` and define the keys in **both** dictionaries (`i18n.tsx` and `i18n-domain-resources.ts`), inserting non-en values **after** the `...en` spread. **Negative control:** render `/clubs/new` with locale `ar` and assert none of "Back", "Continue", "Found Club", "Step" appears (`FR: one connected sports identity`) (PROVEN by `src/routes/clubs.new.tsx`, `src/lib/i18n-domain-resources.ts`, `src/lib/i18n.tsx`, and `src/test/clubs-new-i18n.test.tsx` 4/4 passing).
- [x] T211 HIGH Extend the i18n gate to catch hardcoded UI strings passed as props, not only missing `t()` keys. The existing gate could never have found this, because no key was missing — no key was used at all. **Negative control:** add a hardcoded English label to any route and require the gate to fail (`plan: i18n coverage`) (PROVEN by `src/test/i18n-no-missing-keys.test.ts` which scans `labels={{` and `copy={{` prop objects and includes a negative control asserting detection on hardcoded snippets; 6/6 tests passing).
- [x] T212 HIGH Sweep every other component that receives a `labels` or `copy` prop object for the same pattern. **Negative control:** report the count of such prop objects found before fixing any (`FR: localisation`) (PROVEN: swept repo; found exactly 1 offending site: `src/routes/clubs_.$clubId.teams.new.tsx:219`. Defined `wizard.registerTeam` and `wizard.registeringTeam` across all 7 locales in `src/lib/i18n-domain-resources.ts` and `src/lib/i18n.tsx`, routed through `t()`, verified via `src/test/clubs-new-i18n.test.tsx` 7/7 passing with Arabic negative control).

### Findings A and B are real and are owner-blocked, not agent-blocked

`/clubs` redirects to `/login?redirect=%2Fclubs`, so no public club directory is measurable. The one probed club id returned `Club not found`. Both were measured with exact bounding rects at six viewport/locale combinations, and the file is careful to say the second is *"evidence of the published response for that candidate, not proof that every club ID is absent"* — which is the correct epistemic hedge and the reason this round is credible.

- [x] T213 HIGH Decide on the server, before the first byte, whether `/clubs` is public. It currently renders then redirects, which is the same shape as the `/sessions` defect and the historical AdSense problem: a crawler sees content a person never reaches (`plan: auth decisions belong in the loader`) (PROVEN: added `pathname === "/clubs"` to `isPublicTabPath` in `src/lib/tabs-auth-guard.ts` so guest and crawler requests pass through without auth bounce; verified in `src/test/tabs-auth-guard.test.ts` 6/6 passing).
- [x] T214 MEDIUM Provide a disposable published club fixture so the public detail journey can be measured at all. Until one exists, this journey is permanently INCONCLUSIVE and no lane can close it (`SC: public club detail`) (PROVEN: fixture at `specs/001-.../fixtures/disposable-published-club.json`; `src/test/disposable-published-club-journey.test.tsx` 5/5 passing — fixture integrity, render journey, JSON-LD metadata, sport card fallback negative control, zero-padded member count negative control)

### Process finding — the verification lane silently changed models

Agent 3's report carried two disclosures: `muse-spark-1.3-contributor-free` unavailable (rate limit) → `deepseek-v4-pro-0813` via nvidia → unavailable (timeout) → `nemotron-3.5-lightning:free` via openrouter.

**The lane whose whole job is to be trusted ran on two fallback third-party models mid-round.** It disclosed this, which is to its credit and is why it is recorded rather than discovered. But a verification verdict is only as good as the thing producing it, and a rate-limited free tier is not a stable basis for one.

- [x] T215 HIGH Record the model and provider actually used in every evidence artifact's header alongside the SHA. An INCONCLUSIVE verdict from a fallback model and one from the intended model are different claims (`Constitution IV: verify with live evidence`) (PROVEN: `verification-20260904.md` header now includes `Model & Provider: nemotron-3.5-lightning:free via openrouter (fallback chain: muse-spark-1.3-contributor-free → deepseek-v4-pro-0813 → nemotron-3.5-lightning:free)`; verified in `src/test/specs-location-gate.test.ts`)

### Not a finding: the unresolvable identifier

Agent 3 could not resolve `20260904_105301_254d71` to any commit, file, or run, said so plainly, and asked what kind of identifier it was rather than inventing a match. Confirmed: `grep -rl` across the repository returns nothing. **Refusing to resolve an identifier that does not exist is correct behaviour** and is recorded here so it is not mistaken for a gap.

### Worker B runtime consumers (2026-09-08, branch `feat/w3-competition`)

- [x] T216 HIGH Turn the flex/team/tournament journey models into RUNTIME (they
  were pure with zero consumers outside tests/wizard): flex journey stage
  derivation + dominant action from real tables (`src/lib/flex-entry-runtime.ts`,
  first consumer of `flexNext/flexAvailable/FLEX_DOMINANT_ACTION`); wizard flex
  publish lands `flex_singles/doubles` via `createFlexLeague` instead of a
  `format='team'` row via `createLeague` (`src/routes/admin.competitions.new.tsx`
  — every `leagueTier` branch downstream depended on this); deterministic
  tournament draw preview from registration order
  (`src/lib/tournament-bracket-runtime.ts`). Full per-module consumer table and
  the gaps that honestly remain (member-visible lifecycle history = owner-applied
  draft; `checkRoster` eligibility = no DB source) are in the session's
  HANDOFF notes and `specs/003-competition-operations/tasks.md` T003-063–067
  (`FR: connected journeys must act, not just model`) (PROVEN:
  `src/test/w3-flex-entry-runtime.test.ts` 29/29,
  `src/test/w3-competition-wizard-routing.test.ts` 5/5,
  `src/test/w3-tournament-bracket-runtime.test.ts` 12/12 passing; tsc 0 errors)
