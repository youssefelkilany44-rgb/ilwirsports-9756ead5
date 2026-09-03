# Spec 007 — Launch Readiness Programme

**Created:** 2026-09-03 · **Source:** `D:\yusuf\mh islam\ilwir\progress.txt` (1,222 lines, dated 2026-08-15)
**Status of this document:** specification only. No task in here is claimed complete.

---

## 1. Why this spec exists

ILWIR has six specs (001–006), and each covers a vertical: the competition platform,
club chat, competition operations, the experience expansion, MCP staff operations, and
Store commerce. Between them they leave a large amount of the product unowned — the
admin operating system, the depth of the Sessions engine, Deen and Arena features, growth
and SEO, native packaging, and cross-cutting security debt. `progress.txt` is the only
document that ever enumerated those, and nothing has been tracking it.

This spec takes ownership of **what specs 001–006 do not cover**. It deliberately does
not restate their work.

### 1.1 The source is older than the specs, and it shows

`progress.txt` is dated 2026-08-15. Specs 001–006 and the repository have moved
substantially since. It states its own precedence rule, which this spec adopts verbatim:

> latest live/runtime proof → latest uploaded source → latest report → older planning docs

Every claim below was re-measured against the repository on 2026-09-03 before being
carried forward. Three of its headline numbers did not survive:

| `progress.txt` claim | Measured 2026-09-03 | Consequence |
|---|---|---|
| Test suite: 1,552 passing, 124 stale skipped (§M3) | **4,986 passing, 180 skipped, 0 failing** | §M3's premise is obsolete. The skipped-test backlog is a different, smaller problem than described. |
| 95 admin route modules, 105 registry entries, **76 `not_started` guides** (§A6, §B) | **116 admin route files.** Registry entries carrying an explicit `guideStatus`: 37 `full_guide`, 1 `compact_only`, 1 `not_started`, 4 `intentionally_excluded` | The admin-guide backlog is **dramatically smaller** than §B implies. §B's five batches must not be executed as written. |
| `analytics-registry.ts` added against the analytics ban (§M4) | **Still present** at `src/lib/analytics-registry.ts` | §M4 is still live and still needs the careful reconciliation it describes. |

The registry count could not be reconciled exactly: the file declares
`guideStatus: GuideStatus` as a required field, yet a raw scan finds fewer explicit
assignments than the number of `id:` fields in the file. **FR-001 exists to settle that
discrepancy rather than to guess at it.** No number from §B is treated as authoritative
in this spec.


### 1.2 Implementation scan, 2026-09-03 — what is already built

Before planning any work, the repository was scanned for every feature area
`progress.txt` describes. Counts are files containing the concept. **Much more is
built than the ledger implies**, and several items it lists as pending are shipped.

**Already built — do NOT re-plan these as new work**

| Area | Evidence | Effect on this spec |
|---|---|---|
| Arena scoring engine | `arena-engine.tsx`, `arena-sport-config.ts`, `flex-set-score.ts` | §E2's engine exists. FR-018 is a verification task, not construction. |
| Arena announcer (§E1 "next item") | `src/hooks/use-arena-announcer.ts`, wired into the arena route and `staff.arena.tsx` | C4 is **partly built**. FR-017 becomes completion + polish. |
| Light/dark theming | `ThemeQuickToggle.tsx`, `ThemeSettings.tsx`, `data-theme` in `__root.tsx` | A theme system exists. FR-037 is a **quality pass**, not a build-or-withdraw decision. |
| XP engine | `xp-logger.server.ts`, `xp-utils.ts`, `achievements.functions.ts` | Locked per §N. FR-023 is only about UI truthfulness. |
| Sessions core | `include_host` (11 files), host handling (29), no-show (17), RSVP status (13), **waitlist (56)**, `play_format` (23), `SportSettingsPanel` | Much of §D and §D5 is shipped. Re-scope to the genuine gaps below. |
| Identity | `AvatarTier` (39 files), `VerifiedTick` (12) | FR-026 is a coverage audit, not a build. |
| Deen | mosque/masjid (22 files), qibla (17) | §F1/§F2 are accuracy work, not construction. |
| Weather / AI | weather (41 files), companion (23), AI calling (21) | §J is far more built than "localStorage shell" suggests, except J1 below. |
| Native shell | `capacitor.config.ts` present | §L1 has a starting point. |
| i18n / RTL | i18n (158 files), RTL handling (48) | FR-036 is completion and QA, not adoption. |
| **AdSense placeholder (§K1)** | `AdSlot.tsx` defines `REPLACE_WITH_REAL_SLOT_ID` as a **sentinel**; `isRealSlot()` rejects it and `adslot-no-slot-null.test.tsx` proves it renders nothing | **Not a defect.** The placeholder can never ship an ad. §K1 is already handled defensively. |

**Confirmed still open — these are real**

| Item | Evidence | Requirement |
|---|---|---|
| Auth-event rate limiting | `auth-log.functions.ts:30` — `logAuthEvent` is a plain server function performing an insert with no throttle | **FR-032** |
| AI Companion is not server-backed | `ai_coach_snapshots` appears **only** in `src/integrations/supabase/types.ts` — the table exists in the schema and no code reads or writes it; `ReminderCompanionCard.tsx` still uses `localStorage` | §J1 stands |
| Analytics registry | `src/lib/analytics-registry.ts` present | **FR-034** |
| Player action sheet | no match for a participant action sheet anywhere in `src` | **FR-011** |
| Clone / duplicate session | no match | §D3.5 |
| Session recap surface | 1 file only | **FR-015** |
| Golden Week | 2 files only | **FR-022** |

**Method note.** Four of these entries were corrected mid-scan: an initial zero for the
Arena scoring engine, the XP rules, the announcer and the theme system were all naming
mismatches, not absences, and the AdSense placeholder looked like a live defect until its
guard and its test were read. A raw grep count is a hypothesis; the file it points at is
the evidence.

---

## 2. Scope

### 2.1 In scope — the seven areas 001–006 do not own

| Area | From `progress.txt` | Nature |
|---|---|---|
| **A. Admin operating system** | §A, §B, §C | Guide registry truth, Player Command Center URL state, admin data honesty |
| **B. Sessions engine depth** | §D | Host participant management, polls/awards, session-detail polish, manage-session editor, smart attendance |
| **C. Arena, Deen and location** | §E, §F | Announcer, per-sport rules, mosque layer, Qibla quality, prayer-aware sessions, Golden Week |
| **D. Identity, XP and reputation truth** | §G | XP source accuracy, profile/reputation polish, MVP unification |
| **E. Growth, SEO, ads and content** | §K | AdSense, Play page, sponsors, content engine, SEO pipeline |
| **F. Native and deployment** | §L | Capacitor, TestFlight, native push and deep links, local dev debt |
| **G. Cross-cutting security and quality** | §M + tail | Auth-event rate limiting, SECURITY DEFINER sweep, analytics reconciliation, seven-tab sweep, i18n/RTL/light mode, visual consistency |

### 2.2 Out of scope — owned elsewhere, do not duplicate

| `progress.txt` section | Owned by |
|---|---|
| §H1 Clubs redesign, club routes | **Spec 001** |
| §H4 competition polish, season close, disputes, refunds, notifications | **Spec 003** |
| §G partial — experience expansion items already ledgered | **Spec 004** |
| MCP tools, staff capability matrix | **Spec 005** |
| §I Store, memberships, checkout, payments, fulfilment, §I4 reward codes | **Spec 006** (§I4 is already closed there as S-C12) |
| §H2 organizer model, §H3 performance leaderboard | **Spec 003** extension — raise there, not here |

### 2.3 Not tasks — permanent constraints

`progress.txt` §N is a set of locked decisions, not backlog. They constrain every
requirement in this spec and must never be "implemented" or renegotiated by an agent:
ILWIR's meaning and five pillars; the obsidian/gold/emerald visual system; the tier
system and that `display_tier` is visual only and never gating logic; do not rewrite the
XP engine and keep Deen/Barakah private; HitPay-only for platform leagues with the manual
rail reserved for community organisers; membership is never an entry fee and worship is
never paywalled; never show "Kotam" to users; no QR means no competition points; never
disable RLS, never `USING(true)`, service role stays server-only.

---

## 3. User scenarios

**US1 — A founder operates the business without guessing (P1).**
As the owner, I open any admin surface and the page tells me what it reads, how fresh it
is, what each action does, what the audit trail records, what an empty state means, and
what to do next — so I can run the business without reverse-engineering the code.
*Acceptance:* every reachable admin route resolves to exactly one registry entry, and no
entry is counted complete on metadata alone.

**US2 — A host runs a session end to end (P1).**
As a host, I manage my roster, see myself as Host rather than a participant, mark
attendance and no-shows, and understand every payment and attendance chip.
*Acceptance:* the host is never double-counted as a participant, and every chip state
maps to a real record.

**US3 — A player is never confused or stranded (P1).**
As any user on any of the seven main tabs, on a cold load, signed out, signed in, on a
slow network, and at mobile width, I never see a blank screen, a wrong redirect, or a
dead button.
*Acceptance:* the §M5 seven-tab sweep passes on every listed condition.

**US4 — A worshipping athlete is served honestly (P2).**
As a Muslim user, prayer times, Qibla and nearby mosques are accurate or honestly absent —
never falsely precise, never paywalled, never publicly ranked.
*Acceptance:* no fabricated mosque pin, no false Qibla precision, and worship features
remain free at every tier.

**US5 — A non-English user gets the whole product (P2).**
As an Arabic-reading user, every surface reads correctly right-to-left with translated
copy, including accessible names.
*Acceptance:* route-by-route RTL QA passes with DOM measurements, not screenshots alone.

**US6 — The platform is safe at scale (P1).**
As the operator, no logging endpoint can be abused, and no database function grants more
execution privilege than it needs.
*Acceptance:* §M1 rate limiting exists and §M2's sweep enumerates every SECURITY DEFINER
function with its owner, `search_path` and grants.

---

## 4. Functional requirements

### Area A — Admin operating system

- **FR-001** Reconcile the admin operations registry against the routes actually reachable, and publish the true counts: total entries, entries per `guideStatus`, and the exact list of surfaces still lacking a full guide. This supersedes every count in `progress.txt` §A6 and §B. **A guide is then written only for a surface this reconciliation names.** §B's five batches are not executed as written; producing guides for surfaces that already have one is the documentation filler §N forbids.
- **FR-002** Every reachable admin route resolves to exactly one registry entry. A contextual entry (a sheet or sub-tab) must win over its parent when the URL identifies it.
- **FR-003** A sheet parameter without the identifier it depends on must fall back safely to a valid parent surface rather than resolving to a detail guide.
- **FR-004** Player Command Center filter state lives in validated URL parameters, so refresh, back and share reproduce the view. Named filters: query, signup range, suspended-only, include-internal/test, account kind, page, city.
- **FR-005** Growth Atlas shows a location only where the city value is normalised through a traceable source; anything else reads "Location not available". No inferred pin may be presented as verified.
- **FR-006** A guide is complete only when it carries real source, freshness, action chain, audit trail, empty-state meaning, warning meaning, and next admin action. Metadata alone never marks it complete.
- **FR-007** Re-verify the §C1 items against current code before closing any: server-side authorization on Play-page sponsor/ad writes, Bearer auth on the FCM dispatch cron, authorization on manual campaign send, the legacy notifications route not bypassing the audited campaign system, and VerifiedTick coverage across chat, leaderboards, rosters, search and notifications.
- **FR-008** Orphan profile rows (rows with no matching auth user) are excluded from growth metrics, Player Command Center, Live Pulse, Atlas, showcase and campaigns. They are never silently deleted and never relabelled as Test or Internal.
- **FR-009** Account classification (real / internal / test / needs_classification) stays authorized, audited and reversible, and internal and test accounts stay out of real-player metrics and any showcase evidence.

### Area B — Sessions engine depth

- **FR-010** The host is excluded from their own participant roster and presented as a distinct Host indicator showing whether they are playing.
- **FR-011** A player action sheet offers message, mark attended, mark no-show, remove and view profile, each with an audit record.
- **FR-012** Attendance and payment chips are correct per session type: free (joined / checked-in / no-show), paid (payment plus attendance), pay-at-venue (pending / confirmed plus attendance).
- **FR-013** The host is not counted as a participant whenever the session's include-host setting says otherwise.
- **FR-014** The manage-session editor covers the Format group (sport-aware capacity, play format, game template, minimum games, include host, sport settings) and the Community/Access group (fee mode, currency, payment QR, visibility, access, gender rule, photographer, recurrence), reusing existing wizard components rather than new ones.
- **FR-015** Session detail corrects its language and dead ends: "Join" rather than "Request to Join" for free public sessions, no leftover debug logging, one venue-payment approval path, and a post-session recap surface.
- **FR-016** The smart attendance layer supports In/Late/Out, an arrival-time prompt, a T-60 confirmation, automatic waitlist backfill, a host readiness summary, and escalation only for silent players — respecting quiet hours and notification caps. **Escalation stops at messaging.** Player-facing outbound calling is deferred past launch by owner decision; existing admin-side controls remain, and no player-facing call rollout is in scope.

### Area C — Arena, Deen and location

- **FR-017** The Arena announcer supports welcome, host greeting, goal and MVP callouts, per-sport behaviour, and bounded non-repetitive promotional moments, with full reduced-motion and audio-off respect.
- **FR-018** QR verification remains mandatory before any match writes to a global leaderboard, and all sports resolve to the locked scoring model (clock/goal, target/set, solo/no-match).
- **FR-019** The mosque layer shows only real mosque data with safe directions; no fabricated pins.
- **FR-020** Qibla accuracy is verified against a known reference, and location permission and precision limits are stated plainly to the user.
- **FR-021** Prayer-aware sessions surface venue-based prayer timing in session detail and support planning a prayer break, with worship functionality never gated by tier.
- **FR-022** Golden Session weekly selection is proven to actually run on a schedule before Golden Week is presented to users as a real event.

### Area D — Identity, XP and reputation truth

- **FR-023** Every XP source displayed in the UI corresponds to a real award rule. Fabricated entries are removed, and each leaderboard explains how to climb it.
- **FR-024** Public and self views of a player's overall rating are identical, computed once from a canonical source.
- **FR-025** MVP has exactly one canonical award source; the profile headline count equals the history count and no award is counted more than once across session, game and tournament paths.
- **FR-026** Tier ring and verification indicators appear on every surface that identifies a player: chat, rosters, leaderboards, search and notifications.

### Area E — Growth, SEO, ads and content

- **FR-027** Ad placements render only real, approved units; a placeholder slot identifier must never ship to production. Sponsored content is always labelled, and consent and ad-block fallbacks behave honestly.
- **FR-028** The public play route and guest home remain reachable and crawlable without login.
- **FR-029** Public routes keep valid structured data, sitemap and canonical URLs, and no SEO surface asserts a metric it cannot evidence.

### Area F — Native and deployment

- **FR-030** No install affordance may imply a native application download until a real native binary exists.
- **FR-031** Native packaging is accepted only with verified push delivery, deep linking and camera/QR capture on real devices.

### Area G — Cross-cutting security and quality

- **FR-032** Authentication-event logging is rate limited so it cannot be abused, while remaining fail-safe for genuine users.
- **FR-033** Every SECURITY DEFINER database function is enumerated with owner, `search_path` and grants; PUBLIC execute is revoked where unnecessary and the audit identity remains correct through request-scoped calls.
- **FR-034** Analytics is reconciled, not blindly deleted: the minimal telemetry powering onboarding and funnel diagnostics is preserved, and unapproved or duplicate tracking is removed. Profile and account truth stays on server sources.
- **FR-035** All seven main tabs (Home, Sessions, Chats, Clubs, Deen, Store, Profile) pass a sweep under cold load, signed out, signed in, slow network and mobile width, with no blank screen, wrong redirect or dead control.
- **FR-036** Every user-facing surface is fully translated and correct in right-to-left layout, including accessible names, with route-by-route verification.
- **FR-037** Light mode reaches premium parity on the core journeys first: the seven main tabs, and the customer Store and club journeys. Every state on those surfaces — empty, loading, restricted, failed, success — is designed in light mode, not merely legible. Deep admin surfaces are a later pass and are explicitly out of this programme's light-mode scope.
- **FR-038** A final visual-consistency and accessibility pass covers contrast, focus order, tap-target size, heading hierarchy and empty-state quality on every surface.

---

## 5. Success criteria

- **SC-001** A person unfamiliar with the codebase can open any admin surface and correctly state what it reads, what its actions do and what to do next, without asking an engineer.
- **SC-002** Zero reachable admin routes resolve to the wrong guide, and zero resolve to none.
- **SC-003** A shared or refreshed Player Command Center URL reproduces the same view for a second person, every time.
- **SC-004** A host completes roster management, attendance marking and a no-show for a full session without encountering an unexplained state.
- **SC-005** Across all seven main tabs and all five listed conditions, zero blank screens, zero wrong redirects and zero dead controls.
- **SC-006** An Arabic-reading user completes the primary journeys — find a session, join, view profile, browse the store — with no untranslated string and no broken right-to-left layout.
- **SC-007** No worship feature is unavailable at any membership tier.
- **SC-008** Zero fabricated data reaches a user: no invented mosque pin, no unverifiable location pin, no XP source that does not exist, no placeholder ad slot.
- **SC-009** Every SECURITY DEFINER function has a documented, minimal grant set.
- **SC-010** A first-time visitor rates the product's visual quality as comparable to a leading consumer sports application, and reports no screen that feels unfinished or maze-like.

---

## 6. Key entities

- **Admin registry entry** — one reachable admin surface: identity, route, classification, source category, action trace, guide status, evidence status, batch and scope.
- **Session participant** — a person attached to a session, distinct from the host, carrying attendance state, payment state and reliability consequences.
- **Guide** — the operating description bound to a registry entry: source, freshness, action chain, audit trail, empty meaning, warning meaning, next action.
- **Orphan profile** — a profile row with no corresponding authentication user; a data-integrity condition, never an account kind.
- **Prayer context** — venue, time and derived prayer timing used to make a session prayer-aware.

---

## 7. Assumptions

1. `progress.txt` is a reconciliation source, never an override. Where it disagrees with measured repository state, the measurement wins and the disagreement is recorded.
2. Anything already ledgered in specs 001–006 stays there; 007 never re-opens it.
3. §N locked decisions are constraints, not work items.
4. Sections describing external outcomes — AdSense approval, Google indexing, app store review — are tracked as waiting conditions, not as engineering tasks.
5. Live HitPay stays out of scope; sandbox only, as every other spec assumes.
6. The marketing and content items in §K4 and §K6 are a separate discipline from the application and are tracked here only where they touch the product surface.

---

## 8. Clarifications

### Session 2026-09-03

- Q: How should 007 handle progress.txt §B's five batches of admin guides, given the measured backlog is far smaller? → A: Reconcile first (FR-001), then write guides only for the surfaces it identifies.
- Q: What is the actual light-mode target, now that a theme system is confirmed shipped? → A: Premium parity on core journeys first — the seven main tabs and the customer Store and club journeys; deep admin surfaces are a later pass.
- Q: Where does player-facing outbound AI calling belong? → A: Deferred past launch. Existing admin controls stay; no player-facing rollout in this programme.

These are settled. The requirements below reflect them.

---

## 9. Critical User Journeys and the testing doctrine

Added 2026-09-03 after researching how large consumer engineering organisations actually
test. Sources are named at the end of this section. This section is **normative**: it defines
what ILWIR must name, measure and gate, and it supersedes any earlier assumption that a green
unit suite is evidence a journey works.

### 9.1 Why this section exists

Today ILWIR has roughly **5,083 unit tests and no end-to-end coverage at all**. The published
industry shape is the opposite emphasis: end-to-end should be **5-10% of the suite**, reserved
for journeys whose wiring cannot be proven lower down, sitting on a wide unit base. ILWIR is
not the "ice-cream cone" anti-pattern (a fat manual top over a thin base) — it is the rarer
failure: **a pyramid with no tip.** Every layer is proven except the one a user actually
touches. That is why a fully green gate shipped a literal "STEP NAN OF 11" to every guest,
and why the owner keeps discovering defects by walking the app himself.

The four practices below exist to move that discovery earlier than the owner.

### 9.2 The eight Critical User Journeys (CUJs)

Google SRE's method is to name, with product and UX, the small set of journeys that carry the
product, then attach **one numeric indicator to each journey** and a target. Reliability is
defined per journey, not per service. These are ILWIR's eight. This list is the contract:
nothing may be added to it without the owner, and nothing may be removed because it is hard
to test.

| CUJ | The journey, stated as the user experiences it | Indicator | Owning spec |
|---|---|---|---|
| **CUJ-1 Arrive and belong** | A first-time visitor lands, understands what ILWIR is, signs up, and reaches a personalised home | Sign-up completes and home renders personalised content, no dead end | 007 |
| **CUJ-2 Play** | A member finds a session, RSVPs, and it appears in their upcoming list | RSVP persists across reload and appears in both surfaces | 004 |
| **CUJ-3 Pay to compete** | A member pays a competition entry and is registered | Payment reaches `paid`, registration exists, customer is notified | 003 |
| **CUJ-4 Organise** | An organiser creates a competition, publishes it, and players can see and enter it | Published competition is visible and enterable by a second account | 003 |
| **CUJ-5 Belong to a club** | A member finds a club, joins it, sees what it is doing next, and takes part | Join persists; club home answers "what can I do here" without a settings page | 008 |
| **CUJ-6 Buy** | A guest or member completes a store purchase and receives confirmation | Order reaches `paid`, stock reserved, confirmation delivered | 006 |
| **CUJ-7 Fulfil** | An admin moves an order paid to packed to shipped to delivered and the customer is told | Each transition writes `store_audit_log` and notifies the customer | 006 |
| **CUJ-8 Worship** | A user opens Deen and gets correct prayer times for their location | Times match e-Solat for the resolved zone; never paywalled | 004 |

**Rules binding on every CUJ:**

- A CUJ is proven only by **opening the real product as a real user** — not by a unit test, not
  by a mocked client, and never by `readFileSync` against a source or migration file.
- Each CUJ is proven **signed out and signed in** where both states are reachable.
- Each CUJ is proven at **375px** as well as desktop. Mobile is not a follow-up pass.
- Each CUJ record names the **deployed SHA** it was observed against. A measurement taken
  against a build that lacks the change is not evidence.

### 9.3 The testing doctrine — four layers, each with its job

**Layer 1 — Unit and contract tests (the base, already strong).**
Push every test as far down the pyramid as it will go. Keep the existing 5,083. Their job is
logic, not journeys. A unit test may never be cited as proof that a screen works.

**Layer 2 — End-to-end, capped at 5-10% and limited to the eight CUJs above.**
Short, focused transactions — never one giant test spanning a whole workflow, because a long
test fails for reasons unrelated to what it is meant to prove and becomes flaky. Break each
CUJ into its own transaction so a failure localises. Reserve full-system automation for
journeys whose wiring genuinely cannot be proven at a lower level.

**Layer 3 — Accessibility as a CI gate (axe-core plus Playwright).**
Run on every pull request, not as a periodic audit.

- **Fail the build** on: missing form labels, broken keyboard navigation, inaccessible modals,
  and any text below the app's minimum size.
- **Warn only** on: cosmetic ARIA improvements and borderline contrast.
- **Record the limit honestly.** Automated tooling covers at most about half of WCAG A/AA
  rules. A green axe run is not proof of accessibility, and must never be reported as one.
- **Pin the axe version.** A recent release changed the luminance threshold used for contrast,
  so borderline results shift between versions. An unpinned upgrade will silently change what
  passes.
- Contrast must be measured **against the actual background behind the text** — including the
  specific gradient stop, not an assumed flat ground.

**Layer 4 — Synthetic monitoring against production, continuously.**
Replay each CUJ as a short scripted transaction after every publish and on a schedule
thereafter, so breakage is found before a user reports it. This is the layer that directly
serves the owner's standing bar: *no user should ever be the one to tell him there is an
error.* TestSprite is the tool already owned and funded for this; it dispatches 0 frontend
tests under `--all`, so tests must be dispatched individually.

### 9.4 What must be true before a CUJ may be called proven

Every CUJ evidence record carries, per step: URL, deployed SHA, role, viewport, action,
expected, actual, a DOM assertion, console errors, and failed network requests. And every
record carries a **negative control** — the deliberate break (bad slug, no token, offline,
revoked session) that shows the check can fail. A check never observed failing is not a gate.

### 9.5 Additional functional requirements

- **FR-039** The eight CUJs in §9.2 are recorded in the repository as the named journey list,
  and every CUJ has at least one task in some spec that proves it end to end.
- **FR-040** End-to-end tests exist only for the eight CUJs and stay within 5-10% of total
  suite size. Each CUJ is a separate focused transaction, never one combined test.
- **FR-041** An accessibility gate runs on every pull request with the fail/warn split in
  §9.3, its tool version pinned, and its coverage limit stated wherever its result is reported.
- **FR-042** Every CUJ is replayed against production after each publish, and the result names
  the deployed SHA.
- **FR-043** No CUJ may be reported as proven on the strength of a unit test, a mocked client,
  a source-file read, or a probe that returned an error before reaching the behaviour claimed.

### 9.6 Additional success criteria

- **SC-011** All eight CUJs have a recorded end-to-end proof against a named deployed SHA,
  signed out and signed in where applicable, at 375px and desktop.
- **SC-012** The accessibility gate blocks a pull request that introduces a missing label,
  a keyboard trap, or text below the minimum size — demonstrated by seeing it fail.
- **SC-013** Zero CUJ regressions are first reported by a user rather than by monitoring.

### 9.7 Sources

Google SRE Workbook, *Implementing SLOs* (sre.google/workbook/implementing-slos). Splunk,
*Monitoring Critical User Journeys* and *Synthetic Test Best Practices*. Airbnb Engineering,
*Building an Effective Test Pipeline in a Service Oriented World*. Playwright,
*Accessibility testing*. Checkly, *Add Accessibility Checks to Playwright Tests with Axe*.
