# Plan: Tier-Ranker Cluster

Implements `spec.md`. Ordered so each phase is independently shippable and testable; the risky
ordering change is isolated behind a pure, unit-tested helper.

## Architecture

**One pure helper, applied at three query sites.**

```
tier-ranker.ts (NEW, pure, no I/O)
  tierPriorityBoost({ perk, ownerTier, publishedAt?, now? }): number
    - returns 0 if !hasPerk(ownerTier, perk)         // FR1, FR2 fail-closed
    - host.spotlight7d: boost only if now - publishedAt <= 7d, else 0   // FR3 time-box
    - otherwise a small bounded constant per tier (elite > pro > plus)  // FR3 bounded
  applyBoostedOrder(items, boostOf, tieBreak, cap): T[]
    - stable sort by [boost desc, tieBreak], then cap boosted slots + round-robin  // FR3
```

Sort key everywhere = `[boost desc, existingSignal asc/desc]`. Because free/lapsed → boost 0, the
current behavior is exactly preserved when nobody is boosted (safe rollout).

## Data: how the query knows the owner's tier

The rails/session queries select `sessions`/`clubs` rows but not the owner's live membership tier.
Two options — the plan **recommends B**:

- **A. Join at query time** (`sessions.host_id → memberships`). No migration, but adds a join/N+1 to
  a hot path (discovery-rails already guards a DB timeout — extra latency is a real risk).
- **B. Denormalized column** `sessions.host_tier` / `clubs.owner_tier`, kept fresh by a trigger on
  membership change (and on session/club insert). Fast reads, no join. **Cost: one migration
  (owner-gated, Principle VI) + a backfill.** Recommended — the read path is latency-sensitive.

Either way the boost is still gated by `hasPerk` at compute time, so a stale denormalized tier can
only ever *under*-boost after downgrade if the trigger lags — acceptable, and fail-closed-leaning.

## Phases

- **Phase 1 — pure helper + tests (no I/O, no migration, SAFE to build now).**
  `src/lib/tier-ranker.ts` + `src/test/tier-ranker.test.ts`. Covers: gated boost, fail-closed on
  free/lapsed, elite>pro>plus ordering, spotlight 7-day window edges, cap + round-robin fairness.
  Ships behind nothing (unused until Phase 3 wires it) — zero user-visible risk.
- **Phase 2 — data (migration, OWNER-GATED).** Add `host_tier`/`owner_tier` columns + trigger +
  backfill (Option B). Or skip if Option A is chosen. Applied to prod by the owner.
- **Phase 3 — wire the three sites (the ordering change; behind Phase 1 helper).**
  `discovery-rails.functions.ts` (clubs rail → `member_count` tie-break; sessions rail → `start_at`
  tie-break) and `sessions.functions.ts` (Sessions tab). Guard with a live render (Principle IV).
- **Phase 4 — badge + marketing honesty.** "Featured" chip (brand-guardian checked) on boosted
  cards; remove the five keys from `UNBUILT_PERKS`; drop the "Coming soon" chip. Verify `membership`
  page no longer labels them coming-soon.
- **Phase 5 — verify.** `vitest run --project unit`, `tsc --noEmit`, live render of Sessions/Home
  with a seeded Pro/Elite host outranking an equal free host; confirm cap + no free-host boost.

## Risks / mitigations

- **Latency on a hot path** → Option B denormalization; keep boost pure/O(n); keep the existing
  rails DB-timeout fallback.
- **Perceived unfairness / "pay to win" backlash** → bounded boosts, time-boxed spotlight, genuine
  tie-breaks, visible "Featured" label so boosts are transparent, not covert.
- **Stale tier after downgrade** → trigger on membership change; `hasPerk` recompute leans
  fail-closed.
- **Constitution Principle II analogue** → the boost is not pricing, but keep ONE helper as the
  single source (no inline tier checks in the three sites), mirroring the pricing-formula discipline.

## Rollout

Phase 1 is autonomously buildable and harmless. Phases 2–4 need the owner (migration) + a founder
call on Option A vs B and the boost magnitudes. Recommend founder picks: (a) A vs B, (b) boost
constants, (c) featured-slot cap per rail — three small decisions, everything else is specified.
