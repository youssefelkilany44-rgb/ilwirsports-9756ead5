# Entitlements / Tier Gate Inventory

Source-of-truth pass produced in **Batch 1C — Slice 1C-B**. Read-only:
no gate is added, removed, or renamed by this document.

## Canonical source

- **Tiers**: `MembershipTier = "free" | "plus" | "pro" | "elite"`
  → `src/lib/membership-perks.ts`
- **Perk → min tier map**: `PERK_MIN_TIER` in `src/lib/membership-perks.ts`
- **Pure client check**: `hasPerk(tier, perk)` — no I/O
- **Server-side re-check (fail-closed)**: `requireTier(context, perk)`
  → `src/lib/membership.functions.ts` L92, uses RPC
  `get_active_membership_tier(_user_id)`
- **Active tier resolver**: `getMyMembership` server fn L35 → same RPC
- **Client cache**: `_setCachedTier` / `getMembershipTier` (memory only)
- **UI wrapper**: `<PerkGate perk="...">` at `src/components/feature/PerkGate.tsx`
- **Hook**: `useMembership()` at `src/hooks/use-membership.ts` exposing
  `has(perk)` = `hasPerk(tier, perk)`

Underlying tables (per project schema):
- `memberships` (14 cols, 2 policies) — active row per user
- `membership_tiers` (11 cols, 2 policies) — tier definitions
- `membership_billing_events`, `membership_billing_intents` — write audit

## Full perk table (source: `PERK_MIN_TIER` L76-96)

| PerkKey | Min tier | Backing UI/server call | Verdict |
| --- | --- | --- | --- |
| host.unlimited | plus | `src/lib/sessions.functions.ts:144` (server) | source-backed |
| host.featured | plus | membership catalog | catalog-only surface |
| host.spotlight7d | plus | membership catalog | catalog-only surface |
| host.proTools | plus | membership catalog | catalog-only surface |
| host.topOfSessions | pro | membership catalog | catalog-only surface |
| host.topOfHome | elite | membership catalog | catalog-only surface |
| history.full | plus | `src/lib/sessions-mine.functions.ts:129` (server) + `FREE_LIMITS.historyDays=30` | source-backed |
| weather.advanced | plus | `src/components/sessions/WeatherCompanion.tsx:291` `<PerkGate>` | UI-gated only |
| missions.membersOnly | plus | membership catalog | catalog-only surface |
| streak.freezes2 | plus | `src/lib/user-streaks.functions.ts:28` (server cap) | source-backed |
| voices.all | plus | catalog | catalog-only surface |
| store.earlyAccess48h | plus | `membership.success.tsx:341`, `membership.playbook.tsx:235` (UI copy) | UI-only, needs server proof on store reads |
| store.earlyAccess72h | elite | `membership.success.tsx:342` | UI-only, same caveat |
| store.discount5 | pro | catalog | **not enforced in cart** (grep) |
| store.discount10 | elite | catalog | **not enforced in cart** (grep) |
| store.freeShipping | elite | catalog | **not enforced in cart** (grep) |
| badge.gold | plus | `PlayerCard`/badge components | cosmetic |
| badge.eliteRing | elite | badge components | cosmetic |
| ai.advancedInsights | pro | `src/components/profile/PlayerCard.tsx:79` (UI show/hide) | UI-gated only |
| clubs.three | pro | `src/routes/clubs.new.tsx:59` (server-verified via `FREE_LIMITS.clubsMax=1` fallback) | mixed — needs `requireTier` on server insert |
| clubs.unlimited | elite | `src/routes/clubs.new.tsx:57` | same as above |
| clubs.featured | pro | catalog | catalog-only surface |
| fees.discount10 | pro | catalog | **not enforced in payments** (grep) |
| fees.discount25 | elite | catalog | **not enforced in payments** (grep) |
| fees.prioritySlot | elite | catalog | catalog-only surface |
| fees.leagueDiscount10 | pro | catalog | **not enforced in leagues** (grep) |
| fees.leagueDiscount25 | elite | catalog | **not enforced in leagues** (grep) |
| entry.prioritySlot | elite | catalog | catalog-only surface |
| team.featuredBadge | elite | catalog | cosmetic |
| leagues.advancedStandings | pro | catalog | UI-only |
| leagues.coachTools | pro | catalog | UI-only |
| support.priority | pro | catalog | UI-only |
| themes.custom | pro | `tier-theme.ts` | cosmetic |
| boost.24hMonthly | pro | catalog | **not enforced** — no monthly ledger found |
| boost.7dMonthly | elite | catalog | **not enforced** — no monthly ledger found |
| barakahFund | elite | catalog | UI-only |
| vip | elite | catalog | UI-only |
| fixtures.balanced | plus | `src/lib/session-fixtures.functions.ts:171` (server) + `FixturesBody.tsx:51` UI | source-backed |
| fixtures.ai_balance | pro | `session-fixtures.functions.ts:177` + `FixturesBody.tsx:52` | source-backed |
| fixtures.elite_team_names | elite | `session-fixtures.functions.ts:222` | source-backed |
| arena.proMode | pro | `src/lib/session-arena.functions.ts:106,633,640,680` (server) | source-backed (also trial support) |
| calls.aiConfirm | pro | `src/lib/bland-calls.functions.ts:176,464,533` (server) | source-backed |
| host.topOfSessions / host.topOfHome | pro/elite | catalog | ordering not proven in feed query — needs source check |

`FREE_LIMITS` constants (L99): `hostActiveMax: 2, historyDays: 30, clubsMax: 1`.

## Verdict summary

- **Server-enforced (safe)**: host.unlimited, history.full, streak.freezes2,
  fixtures.*, arena.proMode, calls.aiConfirm, clubs.three/unlimited (via
  `clubs.new` path).
- **UI-gated only** — client toggle without server re-check:
  weather.advanced, ai.advancedInsights, leagues.*, support.priority,
  themes.custom, missions.membersOnly, voices.all, and every "catalog-only"
  perk marketed on `/membership` without a matching runtime enforcement.
- **Marketed but unenforced (highest risk)**: store.discount5/10,
  store.freeShipping, fees.discount10/25, fees.leagueDiscount10/25,
  boost.24hMonthly, boost.7dMonthly. Grep for their PerkKey strings in
  cart/payments/leagues code returns zero hits.

## Follow-up (out of scope for 1C-B)

Enforce or de-market the "marketed but unenforced" perks — do not silently
grant them, and do not silently drop them from the catalog either. That work
must land in a dedicated tier-enforcement batch with a migration audit and
a payments regression pass; it is intentionally excluded from Batch 1C.

## Regressions to preserve

- Every existing `hasPerk` / `requireTier` call site remains untouched.
- `PERK_MIN_TIER` values are the ground truth — do not duplicate elsewhere.
- Free-tier limits stay at `FREE_LIMITS`.
