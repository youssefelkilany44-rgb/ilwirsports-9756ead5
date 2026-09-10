---
name: ilwir-tier-enforcement-gap
description: "Launch-integrity finding (2026-07-05): ~18 membership perks are advertised on the pricing page but have ZERO real code enforcement — build-vs-delist triage needed before honest launch"
metadata:
  node_type: project
  type: project
  originSessionId: 81301192-50ae-4260-b4b1-f8c154933d31
---

# Tier enforcement gap — advertised perks not enforced (2026-07-05)

Web-search-validated audit (entitlements must be server-side per Schematic/Statsig) + cheap grep of membership-perks.ts vs hasPerk/PerkGate call sites found the pricing page sells ~26 perks but a large chunk are enforced NOWHERE in code — the "sold but not delivered" bug class (same as the AI-Insights leak).

## ✅ FIXED this pass (2026-07-05)
- **entry.prioritySlot** + **fees.prioritySlot** — now gated server-side in `leagues.functions.ts:156` (registerForLeagueSeason), fail-closed, replaced a loose `tier==="elite"` string check with canonical `hasPerk`. Mirrors the correct `arena.proMode` pattern (session-arena.functions.ts).
- **team.featuredBadge** — built END-TO-END: migration `league_teams.featured bool` + index, server gate `featured = hasPerk(tier,'team.featuredBadge')` fail-closed at insert, UI renders the crest from the real column (was a fake `discount_source_tier==="elite"` proxy).
- **arena.proMode** — confirmed already correctly gated (the reference pattern).
- Added `UNBUILT_PERKS`/`isPerkUnbuilt` + "Coming soon" chips on membership.tsx for the genuinely-unbuilt ones so the pricing page stops lying.

## ⚠️ STILL ADVERTISED-BUT-UNBUILT / UNENFORCED (Lovable's honest sweep — ~18 perks)
Each needs a build-vs-delist decision (NOT a fake gate):
- **leagues.advancedStandings** — no advanced analytics panel exists; standings show P/W/D/L/GD/Pts to everyone. Currently "Coming soon" chipped.
- **leagues.coachTools** — no roster/attendance/training tooling in league console. "Coming soon" chipped.
- **host.spotlight7d / host.topOfSessions / host.topOfHome** — no ranking/spotlight boost applied in session lists.
- **store.earlyAccess48h / store.earlyAccess72h / store.freeShipping** — no store-side gate (store is only ~20% built anyway).
- **missions.membersOnly, streak.freezes2, voices.all, themes.custom, support.priority** — no enforcement site (NOTE: streak.freezes2 and voices.all and calls.aiConfirm may be REAL-BUT-UNGATED — the underlying features exist per prior memory (streak freezes in user-streaks, AI voice calls fully built in admin.ai-calls, C4 announcer voices) — these likely just need a gate added, NOT a build. Verify per-perk.)
- **boost.24hMonthly / boost.7dMonthly** — XP boost store products (Store Steps 10-12b, unbuilt).
- **barakahFund** — 10%-of-Elite-funds-newcomer-sessions (a fund mechanic, likely unbuilt).
- **vip** — unclear scope.
- **fixtures.balanced / fixtures.ai_balance / fixtures.elite_team_names** — no fixture-generator gate (fixtures partly exist — may be real-but-ungated).
- **calls.aiConfirm** — AI call flow IS built (admin.ai-calls) but the per-host Pro+ gate on triggering a real call may not be wired — likely real-but-ungated.

## ✅ FULL TRIAGE COMPLETE 2026-07-05 — much better than feared
Final counts across all ~42 perk keys: **A (real-but-ungated) = 0** · **B (built-and-properly-gated) = 22** · **C (cosmetic display_tier, correctly visual-only) = 2** · **D (advertised-but-unbuilt, now all in UNBUILT_PERKS → "Coming soon" on /membership) = 16**.
**KEY OUTCOME: the tier system is NOT lying to customers.** Every perk whose feature actually EXISTS is properly enforced server-side (0 real-but-ungated found — arena/calls/streaks/history/fixtures/weather/clubs/insights/fees/early-access/team-featured/store-discounts/free-shipping all gated, file:line cited in chat). The gap is purely 16 perks where the FEATURE doesn't exist yet — now honestly labeled "Coming soon" so the pricing page is truthful for launch. **This is no longer a launch-blocker — it's roadmap prioritization (build vs permanently-delist per perk).**

### The 16 UNBUILT (Bucket D) grouped for the build-vs-delist decision:
- **RANKER CLUSTER (5 perks, ONE underlying system unlocks all)**: host.featured, host.spotlight7d, host.topOfSessions, host.topOfHome, clubs.featured — all need a tier-priority ranker weighting Discover/Home/Sessions lists. HIGHEST LEVERAGE build ("get seen more" = core paid value prop, one system = 5 perks).
- **DELIST candidates (drop from marketing, zero build)**: host.proTools (roster/attendance/templates already ship to ALL hosts — gating would REMOVE features from free hosts = bad; drop the perk), vip (undefined scope).
- **SMALL cheap builds**: support.priority (support_threads priority col + queue sort), missions.membersOnly (missions catalog members_only flag + filter).
- **DEFER to parent module**: boost.24hMonthly/boost.7dMonthly → Store Power-Ups (playbook Step 12b), barakahFund → membership growth layer (I2), voices.all → C4 Announcer (unbuilt anyway), leagues.coachTools → competition build, themes.custom → low-urgency polish.

## 2026-07-05 — leagues.advancedStandings BUILT (per Lovable, pending re-verify)
User chose "build one fully, keep others Coming soon." Built leagues.advancedStandings: new server fn getAdvancedStandings in src/lib/league-analytics.functions.ts (fail-CLOSED via requireTier), AdvancedStandingsPanel in the league Honours tab wrapped in PerkGate (free users see blurred upsell), metrics = PPG/GD/clean sheets/longest win streak/W-D-L form. Removed from UNBUILT_PERKS so marketing drops "Coming soon". NOT yet independently verified — the `Downloads\the end` dump predates this change (advancedStandings only appears in membership.tsx + membership-perks.ts there, no league-analytics.functions.ts file yet). Re-verify on next export. Remaining Bucket-D unbuilt after this: coachTools, support.priority, host.featured, host.spotlight7d, host.topOfSessions, host.topOfHome, clubs.featured, missions.membersOnly, voices.all, themes.custom, boost.24hMonthly, boost.7dMonthly, barakahFund, vip (all "Coming soon").

## Triage buckets (the decision framework)
1. **REAL-BUT-UNGATED** (feature exists, just add hasPerk gate — CHEAP): likely streak.freezes2, calls.aiConfirm, voices.all, fixtures.* — verify each, then one batch gate-fix.
2. **UNBUILT** (feature doesn't exist — decide BUILD vs DELIST): leagues.advancedStandings, leagues.coachTools, store.*, boost.*, barakahFund, host.spotlight/topOf*, missions.membersOnly, vip.
3. **COSMETIC display_tier** (badge.gold/eliteRing rings — correctly visual-only, NO gate needed, leave alone).

## RECOMMENDATION (senior call, told user)
For an honest launch: (a) batch-gate the REAL-BUT-UNGATED ones (cheap, high integrity), (b) DELIST or "Coming soon"-chip the truly UNBUILT ones so the pricing page is honest on day 1, (c) BUILD only the 2-3 highest-value unbuilt perks over time — do NOT block launch building all ~15. Next concrete step = get Lovable (warm context) to produce a full triage TABLE categorizing every perk into the 3 buckets, do the trivial gate-fixes in the same pass, and leave build-vs-delist calls to the founder.

**How to apply:** this is a real launch-integrity issue — a pricing page selling features that don't exist is a refund/trust risk. Reconcile against the pricing surface (membership.tsx / membership.overview.tsx). See [[ilwir-tier-forged-ascension]] (display_tier is visual-only, never a gate) and [[feedback-tier-perk-proactive]].
