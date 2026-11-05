# Phase 0 — OWNER_INPUT (verbatim, 2026-11-05)

Source: owner message of 2026-11-05 (GMT+8), plus the four screenshots and the
production error report. Nothing below is paraphrased as a requirement; the
interpretation lives in `PRD.md` and every claim is tagged there.

## Verbatim owner message

> `# Error: ["discovery-feed","77e25b8c-646c-4e13-8991-268c3fc98f49",3.1955172775329577,101.74019878859734,"Kuala Lumpur"] data is undefined`
> (full stack trace and report context: `source: "home-feed"`, `route: "/"`,
> `timestamp: "2026-11-05T11:26:42.465Z"`, component `DiscoveryFeed` in
> `src/routes/_tabs.index.tsx`)

> "remove your postion no need this blue rectangle and also see this [screenshot
> 2] fix and fix this see spec 028 about compass [screenshots 3 and 4] and fix
> map in creating session and make sure sessions pages works like instan no lag
> no anything ok and use speckit and dont stop ok and continue all tasks and use
> phase ABCD template [three template paths] and see what is the isssues i have
> alot things not implemted last three days make sure nothing is left ok"

> "and spec 029" (follow-up)

> "bro come do all the tasks and tick what is done in tasks file come on we need
> to finish all use spec imllemnt skills come on bro go continue
> @specs/029-auth-session-reliability/tasks.md"

> "continue finish all tasks and make sure spec 028 and 027 and 026 and 025 and
> 024 and 023 and all finished tasks phase B use spec implement all"

> "see qa test with them [QA account sheet] and use chromedevtools or see how
> and conitnue finish all tasks make sure nothing is left"

## Owner decisions captured in this session (plan-mode questions, 2026-11-05)

1. **YOUR POSITION panel** → "Remove the panel (Recommended)". Delete the
   `PositionPicker` mount from session detail, keep `position` / `savePosition` /
   squad and lineup data. The blue rectangle and the blue `button`/`div` badges
   are the Lovable editor element-selection overlay, not app CSS.
2. **Compass and duplicated cards** → "See spec 028 and other discussions for
   compass should be in session working automatically based on user location and
   accurate and guidance more and also haptic and animations and 3d effect
   compass luxury and also the mosque markers should be in the map and see the
   code and also nearest mosque location the session and so on do see how
   option 1". Interpretation: Option 1 (unify + fix honesty) PLUS the luxury
   3D compass, haptics, animations, auto-location, accuracy, guidance, mosque
   markers on the map and nearest-mosque-to-session.
3. **Backlog scope** → "New spec 030 + R0 audit (Recommended)".
4. **Create-session map** → "Profional map like famous apps like uper and so
   amazing luxury map".
5. **Compass automation** → "i want it auto bearing working 24/7 this how
   ilwirsports is smart is automaticlly and working accurate so option1 and 2".
   Interpretation: BOTH modes — a 24/7 automatic Qibla bearing computed from
   location (no orientation sensor needed) AND the retained explicit-activation
   gate for the live device-orientation dial.
6. **Release order** → "Hotfix first, then features (Recommended)".
7. **Production authority** → "Pre-authorise push + Publish".

## Screenshot inventory (owner-supplied)

| # | File | Content |
|---|---|---|
| 1 | `clipboard-2026-11-05T12-09-19-503Z-e7a89af2.png` | "YOUR POSITION" with GK/DEF/MID/FWD, a blue rectangle around the four buttons, a blue `button` badge, "Squad: 1 GK (Filling up)", "DUITNOW QR · 5.00 MYR". |
| 2 | `clipboard-2026-11-05T12-09-19-505Z-98cf3a32.png` | "Outdoor air-quality forecast unavailable for this venue or time." + Retry AQI; "Prayer reminders begin closer to kickoff."; "Prayer & nearest mosque" card with JAKIM approximate zone, "Couldn't reach the mosque directory.", "Isha at 8:10 PM … about 50 min before kickoff", Retry, "Last tried 7:31 PM"; "No prayer times fall within the session window (±30 min)."; dark Mapbox tile with weather chips; "LEAVE SESSION"; bottom nav. |
| 3 | `clipboard-2026-11-05T12-09-19-508Z-ee2c45f5.png` | "Mosque directory is unavailable. Try again in a few minutes." + Retry; QIBLA card with `APPROXIMATE`, `ENABLE COMPASS`, "Face north-west", "293° from true north · north-west", "292°30'5" · 6,977 km to the Kaaba", "FROM SESSION VENUE", `USE MY LOCATION`, compass graphic, "Mosque directory unavailable — open map"; "SESSION DETAILS / VISIBILITY" below. |
| 4 | `clipboard-2026-11-05T12-09-19-510Z-553dbc89.png` | "LIVE VENUE 5V5 / Wangsa Walk Mall / Jalan Wangsa Delima 12… / Navigate", Mapbox map with 25° Rain, feels 30°, 97%, 2 km/h, Floodlights after sunset; "Mosque directory is unavailable. Try again in a few minutes." + Retry; QIBLA card again with `ENABLE COMPASS`. |

## Templates applied

- `D:/yusuf/mh islam/PROMPT_TEMPLATE_PHASE_ABCD_SPECKIT_1.1.md` (v3, authoritative)
- `D:/yusuf/mh islam/PROMPT_TEMPLATE.md` (v2)
- `D:/yusuf/mh islam/PROMPT_TEMPLATE_PHASE_ABCD_SPECKIT_1.1.v1-backup.md` (v1)
