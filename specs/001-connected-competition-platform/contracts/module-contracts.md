# Interface Contracts: Connected Competition Platform

**Created**: 2026-09-01 · Companion to `plan.md` and `data-model.md`.

This project exposes no public API. Its interfaces are **module boundaries** (pure
TypeScript modules consumed across the app) and **server functions** (TanStack Start
server boundaries). Those are the contracts worth pinning, because every one of them is
a place a second, drifting copy has historically appeared.

Nothing here is implemented. These are the signatures the plan commits to.

---

## C1 — `club-section-order.ts` (NEW, pure, no I/O)

```ts
export type ClubSectionId =
  | "identity" | "primary_action" | "context" | "summary_stats"
  | "next_session" | "teams" | "league_connections" | "tournaments"
  | "upcoming_sessions" | "announcements" | "chat" | "crew"
  | "roster" | "rankings" | "history" | "social" | "about";

export const CLUB_SECTIONS: readonly ClubSection[];   // exactly 17, position 1..17

export function visibleSections(input: {
  authority: Authority;                                // from club-authority.ts
  detail: ClubDetailEnvelopes;                         // from getClubDetail
  flags: FeatureFlags;
}): ClubSectionSlot[];
```

### Contract

| # | Guarantee | Requirement |
|---|---|---|
| 1 | Returns exactly `CLUB_SECTIONS.length` slots. **Always.** | FR-016b |
| 2 | Slots are returned in `position` order for every input | FR-016a |
| 3 | A section unavailable to this viewer yields `state: "hidden"` — it is **never omitted** | FR-016c |
| 4 | The function is pure: same input, same output, no I/O, no clock, no randomness | testability |
| 5 | It never decides *what state* a slot is in — it delegates to `club-sections.ts` | single taxonomy |

**Violation to test for**: any caller that renders sections without going through
`visibleSections()`. Today there are three such sites
(`clubs.$clubId.tsx:419`, `:476-522`, `:606-676`). After Phase B there must be zero.

---

## C2 — `club-sections.ts` (EXISTS, 162 lines — unchanged, documented here)

```ts
export type UnavailableReason = "unshipped" | "failed" | "restricted";
export type SectionOptions = { trustEmpty?: boolean };
```

### Contract

| # | Guarantee | Requirement |
|---|---|---|
| 1 | `{ data: [], error: null }` with `trustEmpty: false` → `unavailable / restricted`, **not** empty | FR-012, Principle III |
| 2 | `42P01` / `42703` → `unavailable / unshipped` | FR-017 |
| 3 | Any other error → `unavailable / failed` | FR-014 |
| 4 | **`PGRST200` is currently classified `failed`.** For a read blocked on a pending FK, `unshipped` is the correct state. Phase E must add this classification explicitly | FR-011, plan §7 |

Item 4 is the one change this plan makes to an otherwise-correct module. Row 4 is not
a bug in the module — it is a case the module was never told about.

---

## C3 — `competition-pricing.ts` (NEW, pure)

```ts
import { memberDiscountPct } from "./store-pricing";     // NEVER re-declared

export function competitionFee(input: {
  basePriceCents: number;
  tier: MembershipTier;
  promo?: { kind: "percent" | "amount" | "free_shipping"; valueCents?: number; pct?: number } | null;
  serviceFeeCents?: number | null;
  recipient: "ILWIR" | "club" | "organizer";
}): FeeBreakdown;
```

### Contract

| # | Guarantee | Requirement |
|---|---|---|
| 1 | `memberDiscountPct` is **imported**, never re-tabled | Principle II, D2 |
| 2 | A promo of any kind zeroes the member percentage — they never stack | FR-031 |
| 3 | `serviceFeeCents` is its own field and is **never** folded into `basePriceCents` | FR-032a |
| 4 | `currency` is always present; a bare number is not representable | FR-032 |
| 5 | When `recipient !== "ILWIR"`, the rendering contract requires an explicit "ILWIR is not the recipient" disclosure | FR-023, D3 |
| 6 | `eliteGetsFreeShipping` is **not** imported. Competition entries have no shipment | plan §3 |

**Rendering contract**: one component consumes `FeeBreakdown` and is used on the card
(FR-127), the detail screen, wizard step 7 (FR-119a), and the payment summary. Four
call sites, one formatter, one number.

---

## C4 — `weather-units.ts` (NEW, pure)

```ts
export type UnitSystem = "metric" | "imperial";

export function formatTemp(celsius: number | null, unit: UnitSystem): string;
export function formatWind(kmh: number | null, unit: UnitSystem): string;
export function defaultUnitForLocale(locale: Locale): UnitSystem;
```

### Contract

| # | Guarantee | Requirement |
|---|---|---|
| 1 | Every non-null return carries a unit token: `29°C`, `84°F`, `5 km/h`, `3 mph` | FR-075 |
| 2 | **A bare degree symbol is not a representable return value.** `WeatherCompanion.tsx:168` renders `` `${Math.round(data.tempC)}°` `` today; that is the defect this type removes | FR-075 |
| 3 | `null` returns the em-dash placeholder **with** the unit, never a naked `—°` (`:219` today) | FR-075, FR-079a |
| 4 | Conversion is client-side over one cached metric read. The Open-Meteo `temperature_unit` parameter is **not** used | research R4 |
| 5 | Pure — no fetch, no storage, no locale side effects | testability |

**Not in this contract, because it already works**: indoor venue messaging
(`WeatherCompanion.tsx:57`) satisfies FR-079 and is not rebuilt.

---

## C5 — `motion-presets.ts` (NEW)

```ts
export type MotionPresetId =
  | "flexSelect" | "teamSelect" | "tournamentSelect" | "mapOpen"
  | "sessionOpen" | "goldenActivate" | "paymentSuccess" | "playoffQualify";

export type MotionPreset = {
  id: MotionPresetId;
  durationMs: number;
  enter: MotionDefinition;
  exit: MotionDefinition;
  reducedFallback: StaticPresentation;   // REQUIRED — not optional, not nullable
};
```

### Contract

| # | Guarantee | Requirement |
|---|---|---|
| 1 | Exactly eight presets exist. A ninth needs a spec amendment | FR-160 |
| 2 | `reducedFallback` is required — a preset without one **does not compile** | FR-163 |
| 3 | `durationMs ≤ 250` for all eight, asserted by test | FR-062, FR-162 |
| 4 | No preset may render over price, capacity, permission state, or a failure message — asserted by test, not by convention | FR-165 |
| 5 | The four celebratory presets must leave the state legible after unmount and after reload | FR-167 |

Row 2 is the whole mechanism. It converts "remember the reduced-motion fallback" from
a review comment into a type error.

---

## C6 — `wizard/` (NEW)

```ts
export function useWizardDraft<T>(key: string, schema: ZodSchema<T>): {
  step: number; data: Partial<T>;
  back(): void; next(): void;                 // next() is gated on schema validity
  resume(): Promise<Partial<T> | null>;       // server-backed — survives browser close
};
```

### Contract

| # | Guarantee | Requirement |
|---|---|---|
| 1 | `back()` never discards entered data | FR-111, FR-119b |
| 2 | `resume()` reads server-side state, **not** `localStorage` | FR-112, research R5 |
| 3 | A failed final submit leaves a recoverable draft, never a half-created record | FR-116 |
| 4 | One shell serves both wizards: club creation (11 steps) and team creation (8) | FR-110, FR-117 |
| 5 | Team wizard step 1 with no eligible open season renders an honest state and a real next action — never an empty selector | FR-119c, Principle IX |

Row 2 is the reason C6 depends on migration M4 and therefore on Phase E. Using
`localStorage` here would reproduce the exact defect FR-131 exists to fix.

---

## C7 — Server function boundaries touched

None of these is written by this session. Listed so the boundary is explicit.

| Function | Change | Gate |
|---|---|---|
| `getClubDetail` | Classify `PGRST200` as `unshipped` for FK-pending embeds | Phase E |
| `createLeagueTeam` (or equivalent) | Accept and validate `club_id`; refuse an inferred affiliation | Phase E, M3, Principle XII |
| `list_public_league_teams` (RPC) | Unchanged — already the sanctioned public projection for `league_teams` | — |
| Wizard draft read/write | New, server-side | Phase E, M4 |
| Playbook completion read/write | Move off browser storage onto the account | Phase E, M5 |

---

## NOT DONE

- **No module in this document exists.** Every signature is a commitment, not code.
- C7's server functions are named by role; exact names were not verified beyond
  `getClubDetail` and `list_public_league_teams`.
- No RLS policy is designed for any new stored entity (M2, M4, M5). Principle III
  requires one before detailed planning.
- `MotionDefinition` and `StaticPresentation` are placeholders — their shapes depend on
  whether the eight presets are expressed in framer-motion or CSS, which is undecided.
- No frame budget was measured, so C5 row 3's `≤ 250` is a spec figure, not an
  observed one.
