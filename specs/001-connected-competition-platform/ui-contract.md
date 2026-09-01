# UI Contract — Connected Club Page and Competition (001)

**Contract**: ILWIR-A3-20260904 · **Author**: Luna (contract, not code)
**Audience**: every implementer of the club page, Compete hub, wizards, directory, and the
session/map surfaces this specification touches. Written so a cheap model cannot invent
anything: every rule cites its source. Where this contract pins a value the spec left
open, it says **[PIN]**. Where a value is owner-gated, it says so.

**Role boundary**: this contract governs presentation only. Server behavior, RLS, and
migrations are owned by `spec.md`, `contracts/module-contracts.md`, and
`contracts/section-contracts.md`. Where a UI rule depends on a stored field that does not
exist yet (M2 disclosure columns, FR-027), the surface renders `unshipped`, never a guess.

---

## 0. Binding design-system sources — cite these, never invent

| Source | What it owns |
|---|---|
| `docs/design.md` | Tokens, typography, surfaces, chip system, motion policy, SessionCard reference, route shapes |
| `docs/ILWIR-SPORTS-DESIGN-RECONSTRUCTION-SYSTEM.md` | Reconstruction fidelity: copy the existing app, no redesign, no new visual systems |
| `src/styles.css` (measured values in `T033-contrast-proposal.md`) | Color tokens and their measured contrast |
| `specs/001-.../contracts/module-contracts.md` C5 | `motion-presets.ts` — the only allowed motion vocabulary |
| `specs/001-.../contracts/module-contracts.md` C1, C2 | Section order source of truth; `club-sections.ts` state model |
| `specs/001-.../section-contracts.md` | The six wired sections' fields, visibility, and `trustEmpty` rule |
| `specs/001-.../spec.md` FR-012–FR-167 | Behavioral requirements this contract renders |

No component library outside shadcn/ui. No raw Tailwind colors (`text-white`, `bg-black`
are defects); only semantic tokens. No new chip styles, no emoji, no gradients on text
(`docs/design.md` §1, §4).

## 1. Breakpoints and layout

### 1.1 Mobile 360 px (FR-064, FR-152 — measured, not assumed)

- Zero horizontal page scroll on every surface. Verified by measurement in
  `tasks-fix-pass.md` Phase 4: at 360×780 the bottom nav sits at y=692 with height 88,
  correctly pinned, zero collisions across all 7 nav items.
- The club page renders the **seventeen canonical sections** (FR-016) as a single column
  in exactly that order. A section absent for the viewer leaves the rest in canonical
  order; relative order never differs between two viewers of the same club (FR-016c).
- All eight viewer/data states (owner, member, non-member, private club, empty, loading,
  failed, unavailable) render through the same section shell. A state changes what a slot
  contains, never where the slot sits (FR-016b).
- Long names wrap responsively; a restrained marquee is permitted only where wrapping
  cannot work. Important names are never clipped (FR-122, FR-153).

### 1.2 Mobile 390 px **[PIN]**

- Identical rules to 360 px: same single-column section order, same pinned bottom nav,
  zero horizontal scroll. No intermediate-breakpoint redesign is permitted; 390 px
  inherits every 360 px rule with the wider gutter only.
- Cards keep the `rounded-3xl border border-border bg-card shadow-elegant` surface
  (`docs/design.md` §2) at full width minus page gutter; the gutter is the existing app
  gutter, not a new value.

### 1.3 Desktop **[PIN]**

- The same seventeen-section order renders; the shell MAY widen to a multi-column grid,
  but section order and relative position are identical to mobile (FR-016a — one ordered
  definition every branch renders from). A desktop layout that reorders sections is the
  FR-151 defect class.
- No new navigation pattern, no new route shape, no redesigned card (`docs/design.md` §1).
  Desktop is the same product wider, not a different product.

## 2. Hierarchy — title, crest, metadata, primary actions

### 2.1 Club identity (canonical slot 1) **[PIN]**

Render order inside the identity area, top to bottom:

1. **Crest** — square, existing upload/replacement control (FR-154: identical control,
   states, and failure handling everywhere a crest appears).
2. **Club name** — `font-display text-[15px] font-bold leading-tight text-pearl` for card
   titles; the page-level title scales up from this token, never a new font (`docs/design.md` §2).
3. **Metadata line(s)** — sport · location **with its area** (venue semantics of FR-126:
   "venue plus area, always") · member count · free/paid state (FR-125 decision data).
4. **Verification is NOT displayed.** No `verified` column exists; `featured` is not
   verification; canonical section 3 omits the claim until FR-E40 is unblocked (004).
   Displaying it would be fabricated status — Principle V.

### 2.2 Primary actions — the ladder that must never blur

- The five actions of §3.4 (join free · request to join private · buy club membership ·
  subscribe to ILWIR · manage using subscription features) are visually and verbally
  distinct — one primary button per surface, different labels, different destinations
  (FR-025). A paid door renders only where that club enabled a paid product (FR-024).
- The owner NEVER sees `Join Free`. Owner action set: Enter Club Room · Manage Club ·
  Invite Members · Create Session · Create Team · Create Announcement (FR-018). `Create
  Team` routes to `/clubs/:id/teams/new` (FR-117).
- Organizer/staff actions appear only to authorised viewers (FR-066).
- Session surfaces use `SessionCard.tsx` pixel-for-pixel (`docs/design.md` §3): sport chip
  top-left, price chip top-right, 2×2 metadata grid (venue · time · joined ratio · skill),
  capacity bar, `Quick join →`.

## 3. Tabs and overflow

- Mine / Explore / Hubs is **kept as built** (FR-120). No third navigation idiom for
  competitions; Compete reuses the existing tab pattern.
- **Tab overflow at 360 px [PIN]**: a tab row that exceeds the viewport scrolls
  horizontally (`overflow-x-auto`), never wraps to two lines, never shrinks labels below
  the 10px chip standard, and keeps the active tab visible at all times. Edge fade or
  scroll affordance comes from the existing horizontal-drag-scroll hook family
  (`docs/design.md` §6 lists `use-horizontal-drag-scroll`) — no new component.
- **Filters are progressively disclosed** (FR-128): a small primary set with an explicit
  Apply; FR-121's ten directory filters MUST NOT render as ten simultaneous controls.
  OLOK's three-filter restraint (DATE/TEAM/TYPE + Apply) is the recorded organisational
  pattern (spec §14); the ILWIR primary set is pinned per surface in §6.

## 4. Spacing, typography, contrast, icons

### 4.1 Tokens (measured — `T033-contrast-proposal.md` against `src/styles.css:114-127`)

| Token | Hex | on onyx #0A0A0A | on obsidian #141414 |
|---|---|---|---|
| pearl #F5F5F2 | full | 18.13:1 | 16.87:1 |
| emerald-glow #36D399 | full | 10.31:1 | 9.59:1 |
| gold #D4A857 | full | 8.99:1 | 8.37:1 |
| mist #A3A3A3 | full | 7.85:1 | 7.30:1 |
| mist @ 60% | #666666 | 3.45:1 | 3.41:1 |
| mist @ 50% | #565656 | 2.70:1 | — |

### 4.2 Spacing **[PIN]**

- Card radius `rounded-3xl`; chips `rounded-full px-2.5 py-1`; chip type
  `text-[10px] font-semibold uppercase tracking-[0.2em]` (10–11px chips) or
  `text-[11px] font-medium` (`docs/design.md` §4). These are the only chip paddings.
- Backdrop blur `backdrop-blur-md` only; never 2xl/3xl. Image overlays
  `bg-gradient-to-t from-card via-card/40 to-transparent`.

### 4.3 Typography

- Display: `font-display` (as defined in `styles.css`). Body: default sans.
- Card titles: `font-display text-[15px] font-bold leading-tight text-pearl`.
- Eyebrow/chip text: `text-[10px] uppercase tracking-[0.2em]`.
- Every user-visible string resolves through `t()` and exists in all seven dictionaries —
  en, ms, ar, id, tr, ur, fr; 995 keys each, zero drift measured (T151) — including state
  copy (FR-156) and religious labels (FR-079k).

### 4.4 Contrast (FR-155) — the one brand decision still open

- WCAG AA on the obsidian ground is binding, including premium treatments.
- **Rule A (proposed, awaiting owner)**: no text below 12px may use an opacity modifier
  below 75% on any carrier. The 15 observed failures (worst 2.13:1) are all alpha-faded
  text (`text-mist/60`, `text-gold/60` patterns). The tokens themselves are fine; do not
  restyle tokens — the proposal in `T033-contrast-proposal.md` is PROPOSAL ONLY until the
  owner approves. Until then, implementers use mist/gold at full opacity for sub-12px text.

### 4.5 Icons

- Sport icons come from `sportIcon()` (existing `sport-icons.ts`): padel exists (T020);
  each Compete gateway carries its sport's icon — Flex League, Team League football/futsal,
  Tournaments trophy/bracket (FR-062). The recorded semantics: Flex League `Swords`,
  Team League `Goal`, Tournaments `Trophy` (AGENT_RESUME_GUIDE ledger, 2026-09-01).
- No emoji in chips or badges (`docs/design.md` §4). No abstract substitutes for literal
  competition cues.

### 4.6 Motion — the eight presets, exactly (FR-160–167, C5)

| # | Moment | Budget | Reduced-motion fallback |
|---|---|---|---|
| 1 | Flex League selection | ≤ 250 ms | static `reducedFallback` conveying the same state |
| 2 | Team League selection | ≤ 250 ms | same |
| 3 | Tournament selection | ≤ 250 ms | same |
| 4 | Map opening | `dur.base` ~220 ms — the 700 ms cinematic open was removed (T094 addendum) | map renders instantly |
| 5 | Session opening | ≤ 250 ms | same |
| 6 | Make Golden activation | ≤ 250 ms; celebration not sole signal (FR-167) | same |
| 7 | Successful RSVP or payment | ≤ 250 ms | same |
| 8 | Playoff qualification | ≤ 250 ms | same |

All eight: `overlay=false` (never block input), never slow navigation (FR-162), never
hide price/capacity/permission/failure (FR-165), low-power-mobile-safe (FR-164 — measured
budget still UNVERIFIED, owner question R6 open). Loading is the static `<Shimmer/>`
skeleton matching final layout — never per-row Framer animation, no ambient/infinite
animation (`docs/design.md` §2, §6; motion-policy).

## 5. States — the vocabulary that may never merge

The state model is `club-sections.ts` (C2): `ready / empty / unavailable(unshipped |
failed | restricted)`, rendered through `SectionStateView` with the `section.state.*` keys
in all seven locales (T152).

| State | Renders when | Rule |
|---|---|---|
| `ready` | data present | — |
| `empty` | genuine zero from a read the viewer was permitted to make | MUST name the next action and link to an existing route (FR-013); never "nothing here" bare |
| `failed` | the read errored | "couldn't load" + FR-014 fields: what failed, scope (section or page), when to retry, whether existing data is safe. Retry re-runs ONLY the failed read (FR-015) |
| `restricted` | authority/RLS filtered the result | says access, not absence. Any adapter that can be silently RLS-filtered uses `trustEmpty: false` (C2, `club-sections.ts:63-91`) |
| `unshipped` | no data source exists yet | NEVER a fabricated placeholder (FR-017). Current unshipped slots: history/achievements, sponsors storage, about/rules/privacy, verification |
| `loading` | read in flight | `<Shimmer/>` matching final layout |
| stale weather | forecast unavailable or old | its own state saying so — never blank, zero, or silently old (FR-079a) |

Three treatments — rejected read, authority-filtered read, genuine zero — are never
merged (FR-012). A `Retry` button MUST NOT appear where retrying cannot help (FR-157).
No failed read renders as an empty state anywhere (003 R-003-003).

## 6. Inputs — validation rule, server mutation, output

Legend: **VR** validation rule · **SM** server mutation boundary · **OUT** what comes back.
"exists" = already implemented per the cited evidence; "contract" = behavior this contract
pins for the implementer, traceable to a spec FR.

### 6.1 Directory and discovery

| Input | VR | SM | OUT |
|---|---|---|---|
| Name search (directory) | free text; debounced via existing hooks (`docs/design.md` §6) | read-only query on the sanctioned public projection | directory cards (FR-125): crest, name, verification *omitted* (§2.1), location, sport, member/player count, activity indicator, free/paid state |
| Primary filters **[PIN]** | — | read-only | first set = name · sport · city, then explicit Apply reveals: skill level · recruiting status · free/paid · upcoming-session · member count · verified-omitted · public/private (FR-121 × FR-128) |
| Location permission prompt | none | none | denied → manual city selection fallback with permission state visible and explained (FR-079b); map fully usable without permission (FR-072) |
| Map/list toggle | none | none | active filters AND scroll/viewport position preserved across the switch (FR-079v) |

### 6.2 Joining (the five actions, §3.4)

| Input | VR | SM | OUT |
|---|---|---|---|
| **Join free club** | viewer is not already a member/owner (owner never sees the control, FR-018) | membership row creation for free club; exists per club join path | immediate member state; slot 2 (owner/member action) re-renders in place (FR-016b) |
| **Request to join private club** | same viewer check | join-request row, pending approval; approval chain exists (Agent 2 lane, HANDOFF 2026-09-01) | pending state naming that approval is owed; never silent |
| **Buy optional club membership** | club has explicitly enabled a paid product (FR-024); disclosure storage exists (M2) or the door does not render (FR-027) | payment path per FR-022/023 — recipient is the club; ILWIR is not the recipient and states so | FR-032 summary before charge; sandbox only (FR-037) |
| **Subscribe to ILWIR** | tier selection | existing membership/billing path | entitlement state distinct from any club membership (FR-020) |
| **Manage a club** | owner or authorised admin — server-verified | management mutations | management surfaces only for authorised viewers (FR-066) |

### 6.3 Club creation wizard (FR-110, eleven steps; drafts stored — M4 is applied, per 9371666c3)

| Step | Fields | VR | SM / OUT |
|---|---|---|---|
| 1 Purpose | community · competitive · training · team club | exactly one choice | drives later step visibility |
| 2 Identity | name, auto slug, crest/logo upload, cover, colours, short description | duplicate name caught BEFORE final step (FR-113); slug unique | upload failure MUST NOT discard the rest of the form (FR-114); draft survives browser close (FR-112); back preserves data (FR-111) |
| 3 Sport | sport, discipline, format, age group, skill, gender options | from the 26-sport vocabulary | — |
| 4 Location | country, city, area, venue, map location, radius | venue with area | — |
| 5 Visibility & joining | public/private/invite-only/approval; member privacy; roster visibility | — | permission change mid-flow surfaced before publish (FR-115) |
| 6 Leadership | owner, captain, coaches, moderators, transfer | — | — |
| 7 Activities | recurring sessions, open play, training, events, announcements, RSVP limits | — | — |
| 8 Community | chat settings (chat itself is 002 — renders `unshipped`, FR-019), WhatsApp, social, rules, reporting | no control accepts input it cannot persist (FR-E02) | — |
| 9 Competition connections | Flex representation, Team League teams, tournament participation, affiliation approval | affiliation claimed and approved, never inferred (FR-040) | — |
| 10 Optional paid products | free or paid; price, billing period, benefits, recipient, refund/cancellation policy | disclosure fields exist only after M2 (FR-027) else unshipped | — |
| 11 Review & publish | preview, missing-info checklist, privacy summary, draft, publish, invite | — | failed publish leaves a recoverable draft, never a half-created club (FR-116) |

Wizard header renders `STEP {n} OF 11` with n coerced finite — `Number.isFinite(step) ?
step : 0` — so `STEP NAN` is structurally impossible (T203, browser-verified fix).
Draft load returning null is a normal first visit: no state is set from a missing draft,
and resume failures surface rather than `catch(() => {})` (T202/T204).

### 6.4 Club-scoped team wizard (FR-117, eight steps)

| Input | VR | SM | OUT |
|---|---|---|---|
| Season selection (step 0/1) | an eligible open season must exist | read | no eligible season → plain statement + next real action, never an empty selector (FR-119c) |
| Roster size (step 6) | per-sport limits: football 11v11, futsal 5v5 (FR-050) — **enforced server-side** in the registration path, reusing `validateRosterSize`; client check alone is the T208 defect class | team created THROUGH season registration (FR-118); orphan, season-less teams are forbidden on this or any path | team pending season approval |
| Fee review (step 7) | fee breakdown per FR-032 incl. FR-030 discount and the tier that earned it (FR-119a) | — | one number on card, detail, and summary (FR-127) |

### 6.5 Competition fees and payment

| Input | VR | SM | OUT |
|---|---|---|---|
| Tier discount | Elite 10% / Pro 5% / ILWIR+ 0% / Free 0% (FR-030); sourced from `memberDiscountPct` — no percentage literals in surfaces (module contract C3) | — | — |
| Promo code entry | a promo zeroes the member percentage; never stacks (FR-031, mirrors `store-pricing.ts:74-76`) | pricing computed in the shared competition-pricing boundary | FeeBreakdown renders: item · season/event · base price · member discount · promo discount · final amount · currency · recipient · status · refund policy (FR-032) |
| Service fee line | own line, never folded into base (FR-032a) | no surface passes a fee today — owner decision R2 UNVERIFIED; `null` renders nothing | promo entry point, payment method, terms/cancellation before redirect; redirect visibly secure and returns to a stated payment-status surface |
| Duplicate submission | idempotent — no second charge (FR-036); webhooks idempotent, replays rejected (FR-034) | HitPay sandbox only (FR-037) | failed webhook visible to staff and retryable (FR-035) |

### 6.6 Session/map inputs this spec owns

| Input | VR | SM | OUT |
|---|---|---|---|
| Weather unit toggle | none | persisted per user | visible °C/°F toggle beside AQI toggle; locale default (FR-076); every value carries an explicit unit (FR-075); source + update time shown (FR-077); labelled forecast (FR-078); indoor messaging for indoor sessions (FR-079) |
| Copy address | none | none | address copied; success visible (FR-079d) |
| Report incorrect location | reason text | `session_change_log` row (T073, test-pinned) | confirmation the report was recorded |
| Navigate | pre-check for installed maps (FR-079e) | none | handoff to Google Maps/installed app; on failure: visible alert + full address + copy — never silent (FR-079f) |
| RSVP | in/late/out; capacity rules server-side | RSVP mutation | viewer RSVP state AND attendance state as separate facts (FR-079r); where a fee exists, payment state (unpaid/pending/paid/refunded/failed) and receipt link (FR-079s) |
| Session time display | none | read | every time renders with a stated timezone; distances state their origin (FR-079u) |

## 7. Accessibility acceptance criteria

Every criterion is testable; "pass" means evidence, per Constitution Principle 6 and FR-140.

1. **Contrast** — WCAG AA on obsidian for all text, measured, not eyeballed (FR-155).
   Sub-12px text uses full-opacity tokens until the owner rules on T033 Rule A.
2. **Reduced motion** — with `prefers-reduced-motion`, all eight presets show a static
   fallback conveying the same information (FR-163); the destination is interactive within
   250 ms with motion ON (FR-162/FR-063). Browser verification of rendered behavior is
   still owed (T097) — tests alone do not close it.
3. **Keyboard and focus** — every interactive element is reachable and operable by
   keyboard with a visible focus state (Constitution Principle 6).
4. **RTL** — Arabic and Urdu render RTL on Compete and the club page with no untranslated
   string; a Latin proper noun keeps `dir="ltr"` (FR-141, T212).
5. **Locale parity** — all seven dictionaries 995 keys, zero drift; state copy
   (empty/loading/failed/unavailable) translated (FR-156, T151, T152).
6. **Screen-reader semantics** — chips and badges expose their state
   (`aria-pressed`/`aria-label` where stateful); sections are landmarked; no
   hover-only information (Constitution Principle 6).
7. **Input honesty** — no control accepts input it cannot persist; a submit-style control
   without a bound handler is a defect (FR-E02).
8. **Motion never gates information** — price, capacity, permission state, and failure
   messages are legible with motion disabled and after reload (FR-165, FR-167).
9. **Tap targets and overflow** — 360 px: no horizontal scroll, pinned bottom nav, zero
   nav collisions (FR-064/FR-152, measurement standard of tasks-fix-pass T211:
   `getBoundingClientRect()`, not screenshots).
10. **Religious content** — prayer/qibla optional and hideable (FR-079g), calculated
    values labelled approximate (FR-079h/079l), labels translated (FR-079k).

## 8. Out of scope here

Club chat surfaces (`specs/002-club-chat/`), competition operations consoles
(`specs/003-competition-operations/`), the 004 experience journeys and owner console,
MCP/staff surfaces (`specs/005-mcp-staff-operations/`). Reviews and community trust
indicators are deferred with no home (FR-016d). Make Golden (Phase 5c) is specified but
outside delivery scope.
