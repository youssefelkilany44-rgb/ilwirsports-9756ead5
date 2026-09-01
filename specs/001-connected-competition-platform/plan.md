# Plan: Connected Competition Platform

Implements `spec.md` (141 functional requirements, roadmap Phases 0–10).
**Constitution**: `.specify/memory/constitution.md` v1.2.0.
**Created**: 2026-09-01 · **Baseline**: `67b6e5aa5` on `main`, 4,672 unit tests passing.

This plan is deliberately ordered so that **every migration is owner-gated and batched
into one phase**, and everything else ships without touching the database. Nothing in
Phases A–D requires a migration, a key change, a deploy, or a push.

---

## 0. The shape of the problem

The spec's 141 requirements are not 141 pieces of work. They collapse into **six
structural moves plus one owner-gated migration batch**. Most of the requirement text
is the *consequence* of getting these six right.

| # | Structural move | Requirements it discharges |
|---|---|---|
| 1 | One ordered section definition, rendered from three sites today | FR-016, 016a–d, 151, 158, 124 |
| 2 | One competition vocabulary — rename and icon set | FR-060, 061, 062, 065 |
| 3 | One pricing formula reused, never forked | FR-030, 031, 032, 032a, 119a, 127 |
| 4 | One motion vocabulary — eight named presets | FR-063, 073, 160–167, 079n |
| 5 | One unit/attribution layer over the existing weather read | FR-074–079a, 079u |
| 6 | One wizard shell, used by club creation and team creation | FR-110–116, 117–119c |
| — | Owner-gated migration batch | FR-011, 027, 051, 117, 131 |

---

## 1. Move 1 — the club section shell

### What is actually there

`src/routes/clubs.$clubId.tsx` is **695 lines** and renders club sections from
**three** places, not two:

```
:419  SocialLinks                                                    (header branch)
:476-522  NextSession → Competitions → Roster → Announcements → Rankings
:606-676  Roster → NextSession → Competitions → Rankings → Announcements → SocialLinks
```

`SocialLinks` renders at both `:419` and `:676`. FR-151 named two divergent orders;
there are three render sites and `SocialLinks` appears in two of them. **Neither
existing order matches the canonical seventeen.** This is a re-order onto FR-016, not a
reconciliation of the two.

### The move

```
src/lib/club-section-order.ts            (NEW — pure data + selector, no I/O)

  CLUB_SECTIONS: readonly ClubSection[]        // the canonical 17, in order
    id · titleKey · component key · required authority · data source or `unshipped`

  visibleSections({ authority, detail, flags }): ClubSectionSlot[]
    - returns the SAME order for every caller                        // FR-016a
    - a slot is never removed from the sequence, only its content    // FR-016b, FR-016c
      changes: ready | empty | unavailable | restricted | unshipped
    - absent-for-this-viewer sections yield a slot marked hidden,
      so relative order between two viewers cannot drift             // FR-016c
```

The route then renders **one** `.map()` over `visibleSections(...)`, and every one of
the eight viewer/data states goes through it. The three render sites become zero.

This reuses `club-sections.ts` (162 lines, already correct — it carries
`UnavailableReason = "unshipped" | "failed" | "restricted"` and the `trustEmpty` option
that fixed the silent-RLS class). **`club-section-order.ts` sits above it and does not
replace it.** One decides *which slot and where*; the other decides *what state the
slot is in*.

### The seven sections that have no component

Of the canonical seventeen, existing components cover: identity, primary action, next
session, competitions, announcements, roster, rankings, social links. The remaining
slots — sport/location/visibility/verification · club summary and key stats · teams
representing the club · tournaments and playoffs · upcoming sessions (plural, distinct
from *next* session) · club chat · crew and leadership · club history and achievements ·
about, rules, privacy, optional membership — have **no verified data source**.

Under FR-017 each renders `unshipped`. That is a correct, honest state — but it means
FR-016 as written puts nine mostly-empty slots on the page. **This is the plan's
largest open risk and it is a product decision, not an engineering one** (see §8, R1).

---

## 2. Move 2 — one competition vocabulary

`Flex Ladder` appears as a **user-visible literal in 12 places** and as an
**identifier (`flex_ladder` / `flexLadder`) in 8**, across `competition-format.ts`,
`i18n.tsx`, `compete.tsx`, `HomeCompeteCard.tsx`, `flex-leagues.functions.ts`,
`leagues.functions.ts`, and three test files.

The database discriminator is `leagues.format ∈ {team, flex_singles, flex_doubles}` —
**no database value contains the string "ladder"**. The rename is therefore
presentation-layer only and needs no migration. That is a load-bearing fact: it is why
Move 2 is cheap.

Order of work: `competition-format.ts` first (it is the single vocabulary module and
already exists for exactly this reason), then the seven dictionaries, then the three
surfaces, then the assertions in the three tests. Icons (FR-062) land in the same pass
because they are the same six call sites.

---

## 3. Move 3 — pricing, reused not forked

`src/lib/store-pricing.ts` already exports `memberDiscountPct(tier)` (elite 10 / pro 5 /
plus 0 / free 0) and `applyMemberPrice`. Constitution Principle II makes forking it a
violation, and D2 says competition fees use the same table.

```
src/lib/competition-pricing.ts           (NEW — pure, imports store-pricing)

  competitionFee({ basePriceCents, tier, promo }): FeeBreakdown
    - member pct comes from memberDiscountPct(), never a second table   // Principle II
    - a promo zeroes the member pct, mirroring store-pricing.ts:74-76   // FR-031
    - returns every field FR-032/FR-032a require, including a
      serviceFeeCents line that is null when there is none — never
      folded into base price
```

`FeeBreakdown` is then rendered by **one** component used on the card (FR-127), the
detail screen, the wizard's step 7 (FR-119a), and the payment summary. Three surfaces,
one number, one formatter.

**`eliteGetsFreeShipping` does not port.** Shipping is a store concept; a competition
entry has no shipment. Naming this here so nobody "completes the parity" later.

---

## 4. Move 4 — eight motion presets

`prefers-reduced-motion` is already honoured in at least ten components
(`PremiumSessionCard`, `ChampionCelebration`, `QiblaCompass`, `EliteIdentityCard`, …),
each with its own inline handling. FR-160 names exactly eight moments and FR-163
requires a *static fallback that still conveys the information* — not the animation
deleted.

```
src/lib/motion-presets.ts                (NEW — tokens + one hook)

  MOTION = { flexSelect, teamSelect, tournamentSelect, mapOpen,
             sessionOpen, goldenActivate, paymentSuccess, playoffQualify }

  each preset carries: enter · exit · durationMs (≤250, FR-062) ·
                       reducedFallback  ← a REQUIRED static presentation,
                                          not `undefined`
```

Making `reducedFallback` a required field is the whole mechanism. A preset cannot be
declared without answering "what does a reduced-motion user see instead?", which is how
FR-163 stops being a promise and becomes a type error.

FR-167 (the celebration must not be the only signal) is enforced by test, not by type:
each of the four celebratory presets gets a test asserting the state is still legible
after unmount and on reload.

---

## 5. Move 5 — weather units and attribution

### What is actually there

`src/lib/weather.ts` (351 lines) fetches Open-Meteo with `timezone=auto` and returns
`tempC`. `WeatherCompanion.tsx` (369 lines) already handles indoor venues correctly
(FR-079 — indoor gets a sheltered informational chip, not an outdoor advisory) and
already ships an EU/US **AQI** scale toggle.

The gap is precise and code-grounded:

```
WeatherCompanion.tsx:168   `${Math.round(data.tempC)}°`
WeatherCompanion.tsx:219   `—°`
```

**A bare `°` with no unit letter is exactly the FR-075 defect.** There is no °F path,
no temperature unit toggle, no wind unit label, no visible source attribution, and no
displayed update time.

### The move

A pure formatting layer over the existing read. **Do not re-fetch in imperial** —
Open-Meteo's `temperature_unit` parameter would double the cache keys and desync the
two variants. Convert client-side.

```
src/lib/weather-units.ts                 (NEW — pure)
  formatTemp(c, unit): "29°C" | "84°F"        // never a bare degree   // FR-075
  formatWind(kmh, unit): "5 km/h" | "3 mph"
  defaultUnitForLocale(locale): "metric" | "imperial"                  // FR-076
```

Unit preference persists per user. The existing AQI toggle is the precedent for the
control's placement, so this is a second toggle in a pattern the component already has.

Source and update time (FR-077) come from the existing fetch — Open-Meteo is already
the source; it simply is not displayed. Stale/unavailable (FR-079a) routes through the
same `club-sections.ts` state model rather than a second taxonomy.

---

## 6. Move 6 — one wizard shell

`src/routes/clubs.new.tsx` is **287 lines with zero steps** — a single form. FR-110
requires eleven steps; FR-117 requires an eight-step team wizard. Both need back
navigation without data loss (FR-111, FR-119b) and draft recovery across a browser
close (FR-112, FR-119b).

Building two wizards is the mistake available here.

```
src/lib/wizard/                          (NEW)
  useWizardDraft(key, schema)  — step state + persistence + recovery
  <WizardShell steps={…} />    — progress, back, validation gate, resume

  club creation  = WizardShell with 11 step components   // FR-110
  team creation  = WizardShell with 8 step components    // FR-117
```

Draft persistence must survive a browser close (FR-112). `playbook-store.ts` uses
zustand + localStorage — but FR-131 explicitly requires the *playbook* to move off the
browser and onto the account. Copying the localStorage pattern into wizards would
create a second instance of the exact defect FR-131 exists to fix. **Wizard drafts
persist server-side**, which puts them in the migration batch (§7).

Team wizard step 1 is season selection, and FR-119c requires an honest "no eligible
open season" state rather than an empty selector. That state is the first thing to
build, because it is the state a brand-new club will actually hit.

---

## 7. The owner-gated migration batch

**One phase. Nothing else in this plan depends on it, and it depends on nothing else.**
The owner applies it; this session does not.

| # | Migration | Unblocks | Blocked on |
|---|---|---|---|
| M1 | FK `club_members.user_id → profiles` and `club_rankings.user_id → profiles` | FR-010, FR-011 — the live "Couldn't load" on Crew and Rankings | **U1 diagnostic** (§12) — M1's `club_members` half is not yet proven necessary |
| M2 | `club_membership_plans`: recipient, refund, cancellation, expiry columns | FR-027 → FR-022, FR-023, FR-024, D3 | Nothing |
| M3 | `league_teams.club_id` (`20260903010000`, **written, not applied**) | FR-051, FR-117, FR-118, US13 | Nothing |
| M4 | Wizard draft storage | FR-112, FR-116, FR-119b | Schema decision |
| M5 | Playbook completion on the account | FR-131, B5, US10 | Nothing |

**M1 is the one that fixes a bug the owner can see in a screenshot today.** The other
four unblock requirements. Ordering by user pain, M1 goes first.

**Every surface these unblock must render `unshipped` — never empty — before the
migration lands.** `isMissingRelation()` (42P01/42703) already draws that line and is
tested by `club-unshipped-migration-reads.test.ts`. Note the trap this spec found:
`PGRST200` (missing FK for an embed) is **not** 42P01/42703, so `isMissingRelation`
returns false and the section renders `failed`. Any read added here that depends on a
pending FK must classify PGRST200 explicitly, or it will show a red error instead of an
honest "not yet available".

---

## 8. Phase order

Each phase is independently shippable and independently testable. Verification gate for
every phase: `npx vitest run --project unit` · `./node_modules/.bin/tsc --noEmit
--pretty false` · `npm run build`.

| Phase | Contents | Migration? | Ships alone? |
|---|---|---|---|
| **A** | Move 2 (rename + icons) · Move 3 (pricing module) · FR-157 retry correctness · FR-152/153/155/156 | No | Yes |
| **B** | Move 1 (section shell) · FR-124 team profile on the shared shell · FR-125/126/127/128 cards and filters | No | Yes |
| **C** | Move 5 (weather units) · FR-079b–f navigation · FR-079r–v session state · FR-079g–l prayer/qibla | No | Yes |
| **D** | Move 4 (motion presets) applied to the eight moments | No | Yes |
| **E** | **Owner applies M1–M5.** Then: FR-010/011 crew and rankings · FR-027 disclosures · FR-051/117/118 team wizard · FR-131 playbook | **Yes — owner-gated** | No |
| **F** | Move 6 club creation wizard (needs M4 from Phase E) | Depends on E | No |
| **G** | Phases 6–9 of the spec — seasons, tournaments, staff, notifications | Likely | No |
| **H** | Phase 10 — live browser, database, payment, and notification evidence | No | No |

**A before B** because the rename touches `competition-format.ts`, which the section
shell reads for the Competitions slot. Doing B first means doing that call site twice.

**C and D are independent of A/B/E** and can run in parallel by a second agent.

**Phase G is scoped-but-unaudited** (spec §11.3). Its requirements come from the
roadmap and constitution, not from reading each flow end to end. **It must not be
planned in detail until it is audited** — planning against an unread flow is how the
club-rankings FK went unnoticed for months.

---

## 9. Constitution check

| Principle | Gate | Verdict |
|---|---|---|
| I — Git ≠ Live | Every phase distinguishes "in main" from "live" | **PASS** — Phase H is a separate phase precisely for this |
| II — One Pricing Formula | Competition fees reuse `memberDiscountPct` | **PASS** — Move 3 imports, never re-tables |
| III — RLS + Column Grants | No plan step reads a table whose policy filters silently without saying so | **PASS with a named risk** — M1's reads must classify `PGRST200`, or they render `failed` where `unshipped` is correct (§7) |
| IV — Live Evidence | Green tests are not proof | **PASS** — Phase H exists and is not merged into any build phase |
| V — Fail Closed, No Fabrication | Nine canonical slots have no data source | **PASS mechanically, RISK product-wise** — each renders `unshipped`, honestly; whether nine such slots should ship is R1 |
| VI — Owner-Gated Actions | All five migrations in one owner phase | **PASS** |
| VII — Modesty + Brand Lock | No generative visuals in this plan | **N/A** |
| VIII — Authority From the Owning Record | `clubAuthority()` already derives from `owner_id`, not a directory row | **PASS** — unchanged by this plan |
| IX — Shipped Means Reachable | FR-119c, FR-093, FR-013 | **PASS** — the no-eligible-season state is built first, not last |
| X — No Paid Door Without a Rail | FR-024, FR-027, M2 | **PASS** — no paid club surface renders before M2 |
| XI — Spec Kit Phase Discipline | Phases are independently shippable | **PASS** — A–D each ship alone |
| XII — One Connected Sports Identity | Affiliation claimed and approved, never inferred | **PASS** — M3 backfills only from `leagues.club_id` where the league is club-run, leaving the rest unclaimed |
| XIII — Staff Owns Official Competition | Phase G | **DEFERRED** — cannot be gated against an unaudited flow |
| XIV — Mobile-First Luxury | 360 px, WCAG AA, reduced motion | **PASS** — FR-152/155 in Phase A, FR-163 typed into the presets |
| XV — Honest Completion Reporting | `NOT DONE:` mandatory | **PASS** — §11 below |

**No unjustified violations. Two named risks, no gate failures.**

---

## 10. Open risks

**R1 — Nine of the seventeen canonical sections have no data source.** They will render
`unshipped`. That is honest per FR-017, and it is also a club page that is more empty
slots than content. Either the order ships progressively (only slots with a source
render, order preserved for those that do — which FR-016c already permits) or five
data models get built first. **This is the owner's call and Phase B should not start
without it.**

**R2 — M1's `club_members` half is unproven.** The §12 diagnostic has not been run.
`club_rankings.user_id` is confirmed to have no FK (migration
`20260510145948`:158-167). `club_members` is inferred from the identical failure
symptom, not verified. If `club_members` *does* have the FK, M1 is half the size and
FR-011 covers one section.

**R3 — Phase G is unaudited.** Detailed planning for Phases 6–9 of the spec is
deliberately deferred, not forgotten.

---

## 11. NOT DONE

- **No code was written, no test run, no migration applied, no commit, no push, no
  deploy. HitPay untouched, sandbox unchanged, no key read or written.**
- The §12 diagnostic (U1) is still **NOT RUN** — it cannot be run from this workspace
  (no `psql`, no linked database session, `information_schema` unreachable through
  PostgREST). R2 stands.
- U2 (live feature-flag state), U3 (is `67b6e5aa5` the published build), U4 (locale key
  drift), U5 (HitPay sandbox end-to-end) are all still open. Four statements in the
  spec depend on them.
- **No `tasks.md`.** `/speckit.tasks` has not run. This plan states phases and moves,
  not numbered tasks.
- **R1 is unresolved and blocks Phase B.**
- `specs/club-page-rebuild/spec.md` FR-017a is superseded by FR-117 but **still not
  annotated**. An agent reading that file alone will route `Create Team` to `/leagues`.
- **Phase G (spec Phases 6–9) is not planned** — deliberately, because it is not
  audited.
- **No frame budget was measured** for any of the eight motion presets. FR-162's 250 ms
  and FR-164's low-power-mobile requirement have no named device, baseline, or
  measurement method. `research.md` records this as an open decision, not a resolved
  one.
- The `unshipped` classification for reads blocked on a pending FK (`PGRST200`) is
  described here but **not implemented or tested**. It is the single most likely way
  Phase E ships a red error where an honest empty belongs.
- No browser verification. No live evidence of any kind was gathered for this plan
  beyond reading source at `67b6e5aa5`.
