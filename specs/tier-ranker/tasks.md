# Tasks: Tier-Ranker Cluster

## Phase 1 — pure helper + tests (SAFE, autonomous, no migration)
- [ ] `src/lib/tier-ranker.ts` — `tierPriorityBoost(...)` (hasPerk-gated, fail-closed, spotlight
      7-day window, elite>pro>plus) + `applyBoostedOrder(items, boostOf, tieBreak, cap)`
- [ ] `src/test/tier-ranker.test.ts` — gated/fail-closed, tier ordering, spotlight edges, cap+fairness
- [ ] `vitest run --project unit` + `tsc --noEmit` green

## Phase 2 — data (OWNER-GATED migration; only if Option B chosen)
- [ ] migration: `sessions.host_tier`, `clubs.owner_tier` + trigger on membership change + backfill

## Phase 3 — wire ordering (behind Phase 1 helper; live-render verified)
- [ ] `discovery-rails.functions.ts` clubs rail (tie-break member_count) + sessions rail (start_at)
- [ ] `sessions.functions.ts` Sessions-tab list
- [ ] live render: Pro/Elite host outranks equal free host — open: not built; Phase 1 helper `src/lib/tier-ranker.ts` was added at `cd3befaed` then removed at `75bc3d9ce`, Phase 2 migration is owner-gated (founder decision A/B unresolved), and live-render proof needs a deploy after Publish (G-01)

## Phase 4 — badge + marketing honesty
- [ ] "Featured" chip on boosted cards (brand-guardian checked)
- [ ] remove the 5 keys from `UNBUILT_PERKS`; confirm `membership.tsx` drops "Coming soon"

## Phase 5 — verify + push
- [ ] full unit suite + tsc; commit + push; update `store-launch-readiness` row 13 note

## Founder decisions needed before Phase 2+
1. Data strategy: **A** (join, no migration) vs **B** (denormalized column + trigger, recommended).
2. Boost constants (elite/pro/plus magnitudes).
3. Featured-slot cap per rail.
