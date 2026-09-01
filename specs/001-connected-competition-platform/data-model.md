# Data Model: Connected Competition Platform

**Created**: 2026-09-01 · Companion to `plan.md` and `research.md`.

Two kinds of entity live here and they must not be confused:

- **Pure model** — a TypeScript shape with no storage. Ships in Phases A–D, needs no
  migration, needs no owner approval.
- **Stored entity** — needs a migration. **Every one is owner-gated** and lives in the
  Phase E batch. None is written by this session.

---

## Part 1 — Pure models (no migration)

### `ClubSection` — the canonical order (FR-016, FR-016a)

One entry per canonical slot, in order. This is the single ordered definition every
branch renders from.

| Field | Type | Meaning |
|---|---|---|
| `id` | `ClubSectionId` | Stable key, e.g. `identity`, `next_session`, `roster` |
| `position` | `1..17` | Canonical position. Immutable across viewers (FR-016c) |
| `titleKey` | `string` | i18n key — never a literal (FR-156) |
| `minAuthority` | `"public" \| "member" \| "admin" \| "owner"` | Who may see the slot at all |
| `source` | `"live" \| "unshipped"` | Whether a data source exists today (FR-017) |

Eight slots are `live`; nine are `unshipped` (research R8). `source` is data, not a
guess made at render time, so the honest state is declared in one place.

### `ClubSectionSlot` — what `visibleSections()` returns

| Field | Type | Meaning |
|---|---|---|
| `section` | `ClubSection` | The definition above |
| `state` | `"loading" \| "ready" \| "empty" \| "unavailable" \| "hidden"` | Composed with `club-sections.ts` |
| `reason` | `"unshipped" \| "failed" \| "restricted" \| null` | Only when `unavailable` |
| `emptyAction` | `{ label, to } \| null` | FR-013 — an existing route, never a dead link |

**Invariant**: `visibleSections()` returns slots in `position` order for every caller
and every one of the eight viewer/data states. A state changes `state` and `reason`; it
never changes `position` and never removes an entry from the sequence (FR-016b,
FR-016c). `hidden` is a state, not an omission — that is what makes the order
un-driftable.

**Relationship to `club-sections.ts`** (already built, 162 lines, correct):
`club-sections.ts` decides *what state a slot is in* from a `{ data, error }` result,
including the `trustEmpty` option that distinguishes a genuine zero from a
silently-RLS-filtered empty. `club-section-order.ts` decides *which slot and where*.
Neither replaces the other.

### `FeeBreakdown` — one number, three surfaces (FR-032, FR-032a, FR-127)

| Field | Type | Notes |
|---|---|---|
| `item` | `string` | What is being paid for |
| `context` | `string` | Season, event, or product |
| `basePriceCents` | `number` | Before any discount |
| `memberDiscountPct` | `0 \| 5 \| 10` | From `memberDiscountPct()` — never a second table (Principle II) |
| `memberDiscountCents` | `number` | |
| `promoDiscountCents` | `number` | |
| `serviceFeeCents` | `number \| null` | **Its own line, never folded into base** (FR-032a). `null` renders nothing |
| `finalCents` | `number` | |
| `currency` | `string` | Explicit, always |
| `recipient` | `"ILWIR" \| "club" \| "organizer"` | FR-023 — a club product says ILWIR is not the recipient |
| `paymentStatus` | `"unpaid" \| "pending" \| "paid" \| "refunded" \| "failed"` | Shared with FR-079s |
| `refundPolicy` | `string` | Requires stored source — blocked on M2 (FR-027) |

**Non-stacking rule**: a promo zeroes `memberDiscountPct`, mirroring
`store-pricing.ts:74-76`. Encoded once, in `competitionFee()`.

### `MotionPreset` (FR-160–167)

| Field | Type | Notes |
|---|---|---|
| `id` | one of the eight named moments | No preset outside the eight |
| `durationMs` | `number` | Asserted ≤ 250 by test (FR-162) |
| `enter` / `exit` | motion definition | |
| `reducedFallback` | **required**, non-nullable | A static presentation that conveys the same information (FR-163) |

Making `reducedFallback` required is the enforcement mechanism. A preset that omits it
does not compile.

### `SessionViewerState` (FR-079r, FR-079s)

| Field | Type | Notes |
|---|---|---|
| `rsvp` | `"not_attending" \| "attending" \| "waitlisted"` | An **intention** |
| `attendance` | `"not_started" \| "checked_in" \| "missed"` | A **record of what happened** |
| `payment` | same enum as `FeeBreakdown.paymentStatus` \| `null` | `null` when the session is free |
| `receiptUrl` | `string \| null` | |

**These are three independent axes and MUST NOT collapse into one badge** (FR-079r).
An attending player who never checked in is a different fact from one who cancelled.

### `WeatherUnits` (FR-074–079a)

`formatTemp(celsius, unit) → "29°C" | "84°F"` · `formatWind(kmh, unit) → "5 km/h" |
"3 mph"` · `defaultUnitForLocale(locale)`. Pure conversion over the existing
`VenueForecast.tempC`. **No bare numbers and no bare degree symbols are representable
in the return type** — that is the point.

---

## Part 2 — Stored entities (migration required, owner-gated)

**None of these is written by this session.** Each is listed so the owner knows exactly
what approval covers.

### M1 — declared foreign keys

| Table | Column | References | Why |
|---|---|---|---|
| `club_rankings` | `user_id` | `profiles` | **Confirmed absent** (`20260510145948`:158-167). This is the live "Couldn't load" on Rankings |
| `club_members` | `user_id` | `profiles` | **UNVERIFIED** — inferred from identical symptom. U1 decides whether this half is needed |

No data change; a constraint only. PostgREST needs a *declared* FK to resolve
`profiles:profiles(...)` embeds; without one it returns `PGRST200`.

### M2 — `club_membership_plans` disclosure columns

`recipient` · `refund_policy` · `cancellation_policy` · `expiry_rule`. Currently absent
(spec P7). FR-027 forbids displaying any such claim without a stored source, so **every
club paid-product disclosure is blocked behind this**, and by Principle X no paid club
door may render before it.

### M3 — `league_teams.club_id`

Migration `20260903010000_league_teams_club_id.sql` is **written and not applied**.
Backfills from `leagues.club_id` **only where the league is club-run**, leaving the rest
unclaimed — Principle XII forbids inferring affiliation from an adjacent relationship.
"The club that organises a league is not the club a team represents."

### M4 — wizard draft storage

Per-user, per-wizard draft state, so a draft survives a browser close (FR-112,
FR-119b). Deliberately **not** localStorage — see research R5.

### M5 — playbook completion on the account

Moves completion off `playbook-store.ts`'s zustand/localStorage so it follows the user
across devices (FR-131, US10).

---

## Part 3 — Relationships this model deliberately does not create

- **A team's club is not its league's club.** M3 backfills only club-run leagues; the
  rest stay unclaimed and must be claimed and approved (FR-040, Principle XII).
- **A club membership is not an ILWIR tier.** They are separate entitlements that never
  substitute for one another (D3, FR-020, FR-021). Joining a club never requires Pro or
  Elite.
- **Club chat is not session chat.** Different surfaces, different permissions,
  different participants (FR-079t, `specs/002-club-chat/`).
- **An RSVP is not attendance.** Two axes, never one field (FR-079r).

---

## NOT DONE

- No migration written or applied. M1, M2, M4, M5 do not exist as files; M3 exists and
  is **unapplied**.
- **M1's `club_members` half is unproven** — the §12 diagnostic has not been run and
  cannot be run from this workspace.
- **M4's schema is not designed** — Part 2 states its purpose, not its columns.
- No RLS policy is designed for any new table. Every stored entity above needs one
  before it can be planned in detail (Principle III).
- `refundPolicy` on `FeeBreakdown` is typed but unrenderable until M2 lands.
