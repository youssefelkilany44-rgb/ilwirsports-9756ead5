---
name: ilwir-arena-mode-timer
description: "The ILWIR Arena Mode — full-screen iPad timer + scoreboard for live sessions, replacing the third-party app the user currently uses for futsal"
metadata:
  node_type: memory
  type: project
  originSessionId: 81301192-50ae-4260-b4b1-f8c154933d31
---

# ILWIR Arena Mode (live timer + scoreboard) — Phase C

## 🔴 ARENA LAG + VENUE-FREEZE ROOT CAUSES CONFIRMED (subagent ab5248 2026-07-06) — fixes A/B sent
**ARENA LAG (Bug1, CONFIRMED)**: timer IS local-first (fine); but (a) score mutations invalidateQueries on own success → refetch, AND realtime postgres_changes subscription invalidates on EVERY echo incl host's OWN write → optimistic score briefly flips to stale server value = "resync flash"; eager `useEffect(setOptimisticScore(null),[state.left/right_score])` clears optimistic mid-flight; (b) duration steppers NOT optimistic (round-trip+refetch = laggy time); (c) "SYNCING" pill keyed off optimisticScore (pendingCount incl optimisticScore?1:0) → flickers every tap; 30s poll + focus/visibility resync re-render whole tree. FIX A (sent): setQueryData not invalidate on own mutation; clear optimistic only when server==optimistic/settle; debounce realtime invalidate ~500ms + skip if lastLocalWriteAt<1200ms (ignore own echoes); add optimisticDuration; remove optimisticScore from pendingCount + gate resync indicators to user-initiated+min-visible; drop/raise 30s poll; MOBILE-PORTRAIT: collapse top-bar secondary controls to ⋯ overflow, stepper row wrap/scroll, add big bottom-left Back/Exit (portrait only landscape fixed in Pass1).
**VENUE OPENS-BEHIND+FREEZE (Bug2, CONFIRMED)**: Manage PremiumSheet z-[100], venue VenuePickerSheet (Radix sheet.tsx) z-[60] → picker mounts UNDER manage overlay ("opens behind"). PremiumSheet sets body.modal-open → styles.css:519-528 `body.modal-open .leaflet-container * {pointer-events:none!important}` (meant for bg maps) KILLS the picker's OWN map → freeze. Creation works bc picker is top-most there. FIX B (sent): z-scale (sheet60/PremiumSheet100/nested120) — venue SheetContent+overlay+DropPin to z-[120]; scope leaflet freeze `:not(.leaflet-active)` + mark picker map .leaflet-active. Save logic fine.


## ✅ ARENA PREMIUM REDESIGN SPEC (subagent 2026-07-06, broadcast-source-cited) — 2 passes
BUG CAUSES (real code): team name `truncate`→"TE…" cutoff (~arena.tsx:1079); score `clamp(56px,14vw,220px)` in fixed side col w/ NO minmax(0,…) → overflows + collides w/ center clock (~1087); uncomputed gap. Final-10 countdown DOESN'T EXIST (only timerColor rose@≤10s:692 + coarse SR msg). Announcer = ArenaLiveAnnouncer + speakPrestige (NO useArenaAnnouncer here); add fireCountdownBeep sibling to fireBuzzer. reducedMotion+soundOn/volume gates exist; lastBuzzedGame idempotency pattern.
**✅ PASS 1 DONE 2026-07-06**: layout (minmax(0,…) 3-col + column-gap moat clamp(16,3vw,64), ArenaScoreNumber 42cqw container-query, ArenaDigits clamp(64,min(20vw,34vh),440), ArenaTeamName no-truncate 3-tier degrade + deriveShortName>20ch + full-name caption + a11y role=group, safe-area, both arenas share arena-engine primitives) + final-10 countdown (ArenaCountdown single numeral clamp(120,40vh,560), color ramp amber→orange→red, one pulse/sec keyed-remount, fireCountdownBeep rising 880→1320Hz once/sec via lastBeepSecond+lastCountdownGame refs, announcer speak 10..1 high-priority dedupeKey, buzzer@0, status==="running" gating + game-change reset + idempotent re-anchor, reducedMotion=color+audio, muted=silent, aria-hidden numeral + one SR msg). Also: prayer venue fallback fixed (getVenuePrayerContext venues.name→sessions.venue_name→venues.city→venue_address) + KickoffHero (prominent 12h time + live "Starts in Xd Yh / Live now / Ended" countdown, 60s tick→1s final min, viewer-TZ parity, a11y). Test file #4 deleted.
**PASS 1 (was) layout+countdown**: (A) 5-region grid, landscape cols `minmax(0,1fr) minmax(0,1.15fr) minmax(0,1fr)` + `column-gap:clamp(16px,3vw,64px)` COLLISION MOAT; score `container-type:inline-size`+`clamp(48px,42cqw,260px)` (42% of own col, can't reach clock); clock `clamp(64px,min(20vw,34vh),440px)`; REMOVE truncate → 3-tier name degrade (auto-shrink→2-line balance-wrap→auto-abbrev+full-name caption, never ellipsis); env(safe-area-inset); score stays #fff, color only in name/bar. (B) countdown `status==="running"&&remaining 1..10`: single numeral `clamp(120px,40vh,560px)`, ramp amber→orange→red, ONE pulse/sec (transform, under WCAG 3-flash), fireCountdownBeep rising 880→1320Hz once/sec via lastBeepSecond ref, voice "10..1"+buzzer@0, guards (only running; reset on game_number change/status leave; idempotent re-anchor); reducedMotion=color+audio, muted=visuals-only.
**PASS 2 (queued) premium+pillars+$10k wow**: score-pop, ambient bar-glow+gradient-mesh, team-entrance choreography, between-games 5-pillar rotator (extend ilwir-quotes, pillar-tagged Iman/Leadership/Workrate/Ikhlas/Respect, ≤7-word hype-not-preachy, never scripture, game-transitions only), ghosted ILWIR monogram, golden-session upgrade, "match on" ignition, engraved final-time plate. HARD RULE: during running ONLY score-pop+countdown animate. EXTRACT shared scoreboard component for session Arena + /staff/arena.

# ILWIR Arena Mode ORIGINAL SPEC (Phase C) below

The user described their REAL-WORLD futsal workflow (2026-06-26) and wants ILWIR to replace the clunky third-party iPad timer app they currently use:

## Their actual setup (the spec to match + beat)
- Futsal session = 1 hour, **4 teams** (King Stay / winner-stays rotation)
- iPad on a big screen = shared timer + scoreboard everyone in the hall sees
- Each game = **custom duration, default 7 minutes** (host sets it)
- **Two-side score** — host taps +1 for each side
- At 0:00 → **LOUD buzzer** + visual, game ends
- **Full-screen mode** = big, clear, readable across the court — this is what they LOVE about the current app
- Current app "lacks a lot of things" → ILWIR edition must be better

## What the user explicitly asked for
1. Build it INTO ilwir ("ILWIR Timer" → tap → goes full-screen)
2. **ILWIR logo on the full-screen** when host/user chooses full screen = marketing in every filmed/photographed clip (their idea, it's smart)
3. **All users see score + timer auto-synced live** (not just the iPad) — every player's phone mirrors
4. Premium luxury, ultimate satisfaction, energetic sporty, ILWIR brand tone, 5 pillars

## How it ties to other work
- Connects to **King Stay game_template** in the creation wizard (winner-stays = 4-team rotation)
- Sits on top of **Phase A+B fixtures** (session_teams / captains) — the timer reads team names + colors from the fixture, knows "next up" team for rotation
- Needs new tables (Phase C migration): session_match_clock, session_scores/session_match_events
- Host appoints **scorekeeper(s)** (from Phase A roster) who can control timer/score from their own phone while the iPad just DISPLAYS

## My ideas for the ILWIR edition (proposed, not yet locked)
- "ILWIR Arena Mode" full-screen: obsidian bg, giant emerald/gold timer, two score columns with team colors, ILWIR logo + "No Ego. Just ILWIR." watermark
- Buzzer via Web Audio API (horn) + full-screen flash; host picks buzzer sound
- "NEXT UP" rail showing which team rotates in (King Stay: winner stays, loser out)
- Live sync via Supabase realtime → every player phone mirrors the iPad scoreboard
- Wake-lock so iPad screen never sleeps mid-session
- Host appoints scorekeeper; scorekeeper controls from phone, iPad displays
- Golden session → gold Arena Mode theme + celebration
- TIER TIE-IN (proposed): basic timer = free; full Arena Mode (logo, custom team names, themes, multi-scorekeeper, live phone-mirror) = Pro+. One free trial per host then upgrade.

**How to apply:** when Phase A+B lands, Phase C = Arena Mode is next. Build the timer to read team data from session_teams. Keep the full-screen ILWIR-branded marketing angle central.

## SHIPPED STATUS (2026-06-26)
- **Phase C** ✅ — full-screen Arena route, 11 server fns, state-transition sync, Web Audio buzzer, Wake Lock, King Stay, scorekeepers, Pro trial
- **C2** ✅ — responsive (phone/iPad/TV), fixed UNPAID-on-free bug + Pro-trial-for-Pro bug, hide bottom nav, big haptic +/− for score & time, offline-proof, fixtures guidance, scan→attended
- **C3** ✅ — multi-game Next Game + King Stay rotation, per-game records, goal scorers + assists, MVP per game, finalize→Top Scorers/Assists leaderboards, Temporal-Three 2.8–3.5kHz buzzer + prestige line, isolated <ArenaClock> perf
- **C3.5** ✅ — multi-sport: arena-sport-config.ts, 3 engines (clock_goal/target_set/solo_none), all 17 sports, sport-filterable boards + cricket runs/wickets, racquet→Flex, solo→check-in, anti-gaming via QR gate. See [[ilwir-arena-per-sport]]
- **C3.6** ✅ — post-session resolution: session_mvp_votes, player MVP voting (attended-only, no self-vote, 48h window), auto-close cron, SessionWrapupCard, graceful no-input path (completes on attendance, MVP null, never stuck), profile MVP count unifies tournament+per-game+session MVPs
- **C4 (NEXT, not built)** — full ILWIR Announcer: welcome TTS + host name prestige voice, MVP/goal celebration name readouts, smart non-annoying marketing beats (golden week, get verified, tiers, store codes), per-sport voice. AI calling agent (Pro+) is separate/later.
