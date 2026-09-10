---
name: ilwir-sessions-core
description: "Sessions are the CORE of ILWIR — every other surface (XP, leaderboards, clubs, MVP, sharing, golden, tiers) is downstream of a session"
metadata:
  node_type: memory
  type: project
  originSessionId: 81301192-50ae-4260-b4b1-f8c154933d31
---

# Sessions = the main core of ILWIR Sports

The user explicitly said (2026-06-26): "the sessions is main core of the app." Every other system in ILWIR fans out from a session:

- XP awards (attendance, host, golden +60, MVP +40–120)
- Leaderboards (xp / mvp / sessions_hosted / attendance / streak)
- Clubs (host count, club venue, club-only visibility)
- Tournaments + Flex matches (matches stored AS sessions)
- Friends / activity feed
- Notifications (join requests, edits, MVP, golden)
- Sharing system (poster + OG + WhatsApp/IG captions)
- Tier perks (host limit, member discounts, golden week)
- Weather / Qibla / mosque widgets
- Streak maintenance (cron)

## What's already mature (verified 2026-06-26 via parallel Explore agents on the latest source)

- 5-step creation wizard with per-sport configs for all 17 allowed sports (sport-settings.ts registry)
- Draft persistence in localStorage (`ilwir:session-wizard-draft:v1`)
- HostLimitNudge + server-side fail-CLOSED tier check (free = 2 active hosted sessions cap)
- User detail page: card → detail → join (free or paid with HitPay) → check-in (QR pass + scan) → live (realtime participant sync) → recap (MVP awards in 6 categories)
- Host console (host.tsx, 5 tabs): overview / people / mvp / xp / polls. PLUS 7 sub-routes: info/settings/payments/requests/scan/recap/chat
- Payment console with AI receipt OCR + approve/reject/reupload
- Live polls (launch/vote/close/export CSV)
- MVP system: 6 categories, AI suggestions, host appoints, XP wired to recap
- Staff lens: StaffSessionChip (cancel + kick with permissions)
- Golden session cron auto-pick + auto-award +60 XP (weekly per city)
- Premium OG image generator (1200×630 emerald/gold)
- Premium ShareSheet + PlayerShareSheet (1080×1920 poster with 5 pillars ☾✦⚡◇⛨)
- WeatherCompanion on detail (Open-Meteo, no key, EU/US AQI toggle)
- Qibla bearing in PremiumSessionMap (Mecca hardcoded, divIcon ☾)
- Nearest masjid via Overpass query (chip with Google Maps link)
- Notification on field edits (priority-tiered: low/medium/high)

## SHIPPED 2026-06-26 (Phase A+B — was previously a gap)
- **Fixtures / team assignment** — ✅ BUILT. `session-fixtures.functions.ts` (generateSessionFixtures manual/balanced_shuffle/ai_smart_balance), 4 tables (session_fixtures, session_teams, session_team_members, session_team_switch_requests), FixturesBody.tsx host tab, YourTeamCallout.tsx on session detail. Solo sports (running/cycling/hiking/gym/fitness) hide the tab. Conflict-safe captain-decision compare-and-swap. Tier perks: free=manual, plus=balanced, pro=AI, elite=Team Iman/Workrate names + crown.
- **Captain assignment** — ✅ BUILT (appointTeamCaptain + notifications to captain & members)
- **Team-switch request flow** — ✅ BUILT (requestTeamSwitch / decideTeamSwitch / withdraw, captain-or-host approves with reason)
- NOTE: column is `sessions.host_id` (NOT host_user_id) — verify the is_session_host RLS helper uses host_id.

## What's STILL MISSING (as of 2026-06-26)

- **Live match timer / clock + Arena Mode** — Phase C prompt DELIVERED 2026-06-26 (see [[ilwir-arena-mode-timer]]), awaiting Lovable. session_match_state + session_game_log + session_scorekeepers tables, full-screen /sessions/$id/arena route.
- **Live scoring** — no session_scores / session_goals tables; no in-app scoreboard
- **Goal/assist/event logging** — none
- **Per-sport live-scoring differentiation** — flex_matches has results schema but no live UI
- **Host appoints scorekeepers** — none
- **Live MVP voting (player-side)** — host appoints only; no plurality vote
- **Clone / duplicate / rebook session** — host must rebuild from scratch
- **AI calling agent for player confirmation** — zero
- **Golden WEEK auto-system** (one week per month) — golden SESSION exists, not week
- **Prayer times / Adhan integration on session detail** — only `prayer_break` boolean banner
- **Interactive mosque map layer** — chip only, not clickable map layer
- **Post-session attendance auto-XP** — currently only QR-scan triggered (engagement leakage)
- **Session recap card on home feed** after end — users must navigate to /sessions/$id/recap

## Tier-perk surfacing gaps in sessions

Only host-limit tier gate exists. Missing:
- ILWIR+: priority join when full
- Pro+: AI calling agent, AI MVP scout, prayer compass, live-recap digest, golden WEEK
- Elite: gold visual treatment when Elite is host, Elite scoring poster

**How to apply:** before suggesting any session-related change, verify against this list. If user says "is X built?" — answer from this memory + a fresh code read; don't assume from older context.
