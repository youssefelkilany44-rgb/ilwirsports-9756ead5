---
name: ilwir-xp-and-reputation-facts
description: "Reference: the real XP source list, level curve, leaderboard board computations, and the 6-axis OVR formula (audited 2026-06-27) — for accurate guidance copy"
metadata:
  node_type: memory
  type: reference
  originSessionId: 81301192-50ae-4260-b4b1-f8c154933d31
---

# ILWIR XP + Reputation reference (audited 2026-06-27)

## XP sources (all via RPC award_xp, idempotent). The Loop UI (XpGuidanceCard.tsx EARN_ROWS 24-31) shows only 6 + has a FAKE "+26 weekly plan".
Join +20 (session_joined) · Attend/QR +40 (session_attended) · Host +80 (session_hosted) · MVP +120 (mvp_award) · Leadership +80 · Workrate +80 · Respect +60 · Most Improved +50 · Brotherhood +40 · Tournament MVP +120 (mvp) · Prayer +15 (prayer, Barakah NEVER ranked) · Weekly mission +15–25 (NOT +26) · Weekly milestone(6 items) +150 · Golden Session +60 · Streak 3d/7d/14d/30d/60d/100d = +50/+100/+200/+500/+1000/+2000 · Card referral join +50 · Session-share referral +5 · Community Builder (every 3rd) +10 · Share card +1/+5(daily cap).
Level curve (xp-utils.ts levelFromXp): Lv3≈450, Lv6≈1200, Lv12≈6300, Lv20≈18900, Lv30≈40900. Rewards: Lv3 ILWIR5(5%), Lv6 ILWIR10(10%), Lv12 VANG15(15%), Lv20 CHAMP20(20%), Lv30 LGND25(25%). REWARDS in profile.functions.ts:12 (mirror rewards-catalog.ts).

## Leaderboard boards (leaderboard_entries, refresh_leaderboards() RPC; ONLY is_public=true rank; score=0 excluded). leaderboards.tsx BOARDS:36; hints defined :37-42 but NEVER RENDERED.
XP=Σ xp_events.amount · Hosted=count sessions hosted · Attended=count attended · MVPs=COUNT session_mvp_awards (all 6 categories, count NOT xp) · Streak=user_streaks.current_days (forced all-time/global) · Club=club_rankings.points (forced all-time, per first club). Cloud also has Top Scorers/Assists/Runs/Wickets (C3.5). The Loop = XpGuidanceCard.tsx, already at leaderboards.tsx:206 (page-global top) + ProfileRanks.tsx:141.

## OVR / 6-axis reputation (athlete-stats.functions.ts 182-187 self; reputation-public.functions.ts 104-109 others; clamp 0-99)
ATT=40+mvp×5+hosted×2+ratings×1.5 · PAC=35+sessions30×6 · STA=20+consistency×0.7+min(joined60,20)×1.5 · ENG=30+prayers×2+planDone×3+shares×2+(level−1)×2 · DIS=45+punctuality×3+noShowAvoided×3+streak×2 −(joined60−attended60)×4 [ONLY negative term] · IMM=40+mvp×4+hosted×3+referrals×3+(level−1)×1.5.
OVR (stat-meta.ts computeOVR 81-91) = weighted avg, weights ATT 1.1 / ENG 0.9 / others 1.0, ÷6.0. Tiers: <55 Developing, 55-69 Rising, 70-84 Strong, ≥85 Elite. STAT_META (stat-meta.ts 14-45) has per-axis raise copy.

## Known bugs to fix (F2)
- OVERLAP: ReputationRadarHero.tsx 99-132 draws labels TWICE (AthleteRadar SVG text 75-92 + floating pills, pill math ≠ SVG geom) + EliteIdentityCard.tsx:520 `-mt-9` pulls radar under close button. Fix: one label system + remove -mt-9 + radar min-height.
- SAME PERSON, DIFFERENT OVR: self level=all-time levelFromXp (athlete-stats:150); public level=floor(sqrt(90dayXP/100))+1 (reputation-public:88). ENG+IMM depend on level → divergent OVR. UNIFY level source.
- AI INSIGHT SOLD-BUT-FREE: ai.advancedInsights="pro" (membership-perks:81) but hasPerk NEVER called. AI Insights section u.$handle.tsx 733-765 (rule-based, self-only) + InlineStatExplainer (ungated). Gate the coaching section behind PerkGate(ai.advancedInsights) + Pro upsell; keep basic "how to raise" free.
- MVP triple-count (see [[ilwir-sessions-wiring-fixes]] D2 MVP unification).
- ILWIR quotes constant: src/lib/ilwir-arena-quotes.ts (C3.7) — reuse for leaderboards, don't duplicate.

## G1 LAUNCH-CRITICAL leaks (confirmed in `last but not least` dump 2026-06-27)
- **AI INSIGHTS LEAK (2 paths):** getPlayerInsights (player-insights.functions.ts) has NO server-side tier gate; PlayerCard.tsx:320-344 renders AI Insights with NO PerkGate. Free users get insights served + shown. (/u/$handle was gated earlier; PlayerCard + server were NOT.) Fix = gate server (return locked for non-Pro) + gate PlayerCard client. ai.advancedInsights = pro.
- **REPUTATION DIVERGENCE (deeper than level):** athlete-stats.functions.ts (self) vs reputation-public.functions.ts (public) = TWO computes, SAME formulas, DIFFERENT inputs. Public reads INCOMPLETE attendance for other users → attended60≈0 → DIS penalty −(joined60−attended60)×4 explodes → DIS=0; PAC/STA also drift. ATT/ENG/IMM matched (level was already unified) but PAC/STA/DIS did NOT. Fix = ONE server-side compute w/ full data access (SECURITY DEFINER/service-role), self+public delegate to it, identical axes+OVR everywhere, no mock data. Public reputation-public.functions.ts axis formulas at lines 110-115.
- **"you/your" copy** must become viewed-user's name when isSelf=false (ReputationRadarHero/InlineStatExplainer tips).
- Fix prompt = G1 (delivered 2026-06-27). Future-proof: PerkGate (src/components/feature/PerkGate.tsx) must FAIL CLOSED.
- **G1 SHIPPED 2026-06-27:** canonical reputation-compute.server.ts (computeCanonicalReputation, LRU+15s TTL); getAthleteStats + getPublicReputation both delegate → identical axes/OVR everywhere. AI insights gated server (getPlayerInsights) + client (PlayerCard). PerkGate fails closed. Self-aware "you/name" copy. OVR breakdown panel. Admin parity verifier at /admin/reputation-verify (verifyReputationParity fn). Verify live: same user identical across profile/sheet/card/u-handle; free user sees locked AI insights.
