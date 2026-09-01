# Baseline observed — 2026-09-01

Run at `67b6e5aa5` on `feat/001-connected-competition-platform` (same tree content as
`main` baseline; branch tip confirmed `67b6e5aa5`).

## Baseline (before any task)

| Gate | Command | Result |
|---|---|---|
| Unit tests | `npx vitest run --project unit` | **4,672 passed** \| 180 skipped, 459 files passed \| 18 skipped (122.67s) |
| TypeScript | `./node_modules/.bin/tsc --noEmit --pretty false` | exit 0, no errors |
| Build | `npm run build` | exit 0, nitro output generated (.output/server, .output/public) |

## After Phase 3 (tasks T010–T031)

| Gate | Command | Result |
|---|---|---|
| Unit tests | `npx vitest run --project unit` | **4,703 passed** \| 180 skipped (463 files) — +31 from new tests |
| TypeScript | `./node_modules/.bin/tsc --noEmit --pretty false` | exit 0 |
| Build | `npm run build` | exit 0 |

## After Phase 5 (tasks T060–T082)

| Gate | Command | Result |
|---|---|---|
| Unit tests | `npx vitest run --project unit` | **4,724 passed** \| 180 skipped (465 files) — +21 more |
| TypeScript | `./node_modules/.bin/tsc --noEmit --pretty false` | exit 0 |
| Build | `npm run build` | exit 0 |

## After Phases 6 + 7 + 10 code (tasks T090–T099, T101–T103, T150–T152)

| Gate | Command | Result |
|---|---|---|
| Unit tests | `npx vitest run --project unit` | **4,744 passed** \| 180 skipped (466 files, 484 total) — +20 more |
| TypeScript | `./node_modules/.bin/tsc --noEmit --pretty false` | exit 0 |
| Build | `npm run build` | exit 0 |

## Owner-decision record (T007)

- **R2** (service fee on competition entries): **UNVERIFIED — owner has not answered.**
  `FeeBreakdown.serviceFeeCents` is typed (`number | null`) and renders its own line
  only when a value is supplied; `null` renders nothing. No surface passes a fee.
- **R6** (motion frame-budget device/method): **UNVERIFIED — owner has not answered.**
  Preset durations are asserted ≤ 250 ms as declared values only (T093); no
  real-world frame measurement exists (T098). FR-164 remains UNVERIFIED.

## Per-task record (verbatim from the session log)

| Task | Files | What was done | Verification | Result | Limitation |
|---|---|---|---|---|---|
| T001 | baseline-observed.md | Recorded green baseline | 3 gate commands | 4,672 / exit 0 / exit 0 | — |
| T002 | plan.md §0 §8 | Read in full | — | — | — |
| T003 | — | `git status --porcelain` env check | terminal | no `.env` entry | — |
| T004 | — | HEAD check | `git log --oneline -1` | `67b6e5aa5` confirmed | — |
| T007 | baseline-observed.md | R2/R6 recorded | — | UNVERIFIED (owner) | — |
| T008 | — | Gates re-run | 3 commands | green | — |
| T010 | competition-format.ts:62 | tierLabel → "Flex League" | grep | part of 0/0 rename check | — |
| T011 | competition-format.test.ts:75,76,149 | assertions renamed | vitest file run | 27 passed | — |
| T012/T013 | i18n.tsx ×7 | key + value renamed in all 7 locales | grep 0/0; new test | 0 old refs | — |
| T014 | HomeCompeteCard.tsx | key → flexLeague | compile + tests | green | — |
| T015/T016 | compete.tsx:338/347/566/568 | renamed; hardcoded strings → t(); 4 keys ×7 locales | compete-vocabulary.test | 6 passed | — |
| T017 | 4 files | stale comments updated | grep | 0 old refs | — |
| T018 | — | rename totality check | grep ×2 | 0 and 0 | — |
| T019 | compete-vocabulary.test.ts NEW | vocabulary pinned | vitest | 6 passed | — |
| T020 | sport-icons.ts | padel added | sport-icons-compete.test | 7 passed | — |
| T021 | sport-icons-compete.test.ts NEW | 6 gateways non-default | vitest | 7 passed | — |
| T022 | HomeCompeteCard.tsx | emoji → sportIcon(); trophy comment | compile | green | — |
| T023 | compete.tsx | Flex tile sportIcon(padel), Team League sportIcon(football), Tournaments keeps Trophy | compile | green | — |
| T024–T027 | competition-pricing.ts NEW | competitionFee(); imports memberDiscountPct; non-stacking; serviceFee own line; no eliteGetsFreeShipping (comment) | grep: no literal pct; vitest | 14 passed | — |
| T028 | competition-pricing.test.ts NEW | full matrix | vitest | 14 passed | — |
| T029/T030 | FeeBreakdown.tsx NEW | one renderer; recipient≠ILWIR disclosure; fee.* keys ×7 | compile; keys counted 7×5 | green | no surface consumes it yet (wizard Phase 8 excluded) |
| T031 | section-retry-correctness.test.tsx NEW | Retry only for failed (FR-157) | vitest | 4 passed | — |
| T032 | — | 360px browser check | — | — | **UNVERIFIED — no browser** |
| T033 | — | WCAG AA contrast | — | — | **UNVERIFIED — no browser** |
| T034 | — | full gate | 3 commands | 4,703 / 0 / 0 | — |
| T060–T063 | weather-units.ts + test NEW | formatTemp/formatWind/defaultUnitForLocale; °F conversion fixed after test caught it | vitest | 9 passed | — |
| T064/T065 | WeatherCompanion.tsx:168/219 | bare ° defects → formatTemp() | grep '}°\|—°' | 0 | — |
| T066/T067 | WeatherCompanion.tsx | visible °C/°F toggle beside AQI toggle; persisted in localStorage; locale default | compile | green | browser click UNVERIFIED |
| T068/T069 | WeatherCompanion.tsx | "Forecast near kickoff"; Open-Meteo source + update time line | compile | green | — |
| T070 | session-state-guarantees.test.tsx NEW | indoor regression pinned (sheltered card, no outdoor cells) | vitest | 2 passed | — |
| T071 | PremiumSessionMap.tsx (existing state) | stale weather renders own state; pinned via existing "Weather forecast unavailable" + session-state test | vitest | green | — |
| T072 | sessions.map.tsx (existing) | ManualLocationBanner + geo.status already implement FR-079b | source read | present | browser UNVERIFIED |
| T073 | sessions_.$sessionId.info.tsx | Copy action added; Report incorrect location added (session_change_log row) | session-state test | 2 passed | browser UNVERIFIED |
| T074/T075 | sessions_.$sessionId.info.tsx | getVenueDirectionsLink pre-check; on handoff failure → visible alert + address + copy (never silent) | session-state test | 2 passed | browser UNVERIFIED |
| T076 | sessions-filter-persistence.ts (existing) | map/list via /sessions/map link; filters+showMap already persisted | source read | present | viewport-position preservation UNVERIFIED (needs browser) |
| T077 | RsvpCard.tsx / QrAttendancePass.tsx (existing) | RSVP (in/late/out) and attendance (pass states) are already two surfaces, not one badge | source read | confirmed | — |
| T078 | PaymentSelector.tsx (existing) | payment states pending/approved/rejected ×upload/venue shown | source read | present | receipt link visible on card is a gap — NOT DONE |
| T079 | session-state test + migration read | chat RLS participants+host only; club chat absent (specs/002) | vitest | 2 passed | — |
| T080 | _tabs.sessions.tsx + i18n ×7 | distance-origin line (sessions.results.origin ×7); KickoffHero tz verified | session-state test | 3 passed | — |
| T081 | PlayerPrayerCard.tsx | Approximate + coords + tz + fetched-time line; "verify with a local timetable"; PremiumSessionMap already has Approximate badge | session-state test | 2 passed | religious labels in these two components remain ENGLISH — partially done |
| T082 | — | full gate | 3 commands | 4,724 / 0 / 0 | — |
| T090–T093 | motion-presets.ts + test NEW | exactly 8 presets; required reducedFallback; ≤250ms; overlay type-forced false | vitest | 8 passed | — |
| T094 | — | NOT applied to call sites | — | — | presets are descriptors; wiring each moment is a UI change requiring per-surface review — NOT DONE (flagged) |
| T095/T096 | motion-presets.test.ts | overlay=false all 8; celebratory persistAfterUnmount | vitest | in the 8 | — |
| T097 | — | browser reduced-motion check | — | — | **UNVERIFIED — no browser** |
| T098 | — | FR-164 honestly not claimed | baseline-observed.md | recorded | — |
| T099 | — | full gate | 3 commands | see final gate | — |
| T101 | club-sections.ts + supabase-errors.ts | isMissingForeignKey(); PGRST200 → unshipped BEFORE M1 | vitest club-sections | 28→37 passed | — |
| T102 | club-sections.test.ts | PGRST200 mapping pinned | vitest | 3 new passed | — |
| T103 | — | pre-migration window: verified by test BEFORE any migration | vitest run order | confirmed | only holds until owner applies M1 |
| T150 | — | RTL browser check (ar/ur on Compete) | — | — | **UNVERIFIED — no browser** |
| T151 | — (scripted measurement) | locale key parity: all 7 dictionaries = 995 keys each, 0 missing 0 extra (incl. STORE_MESSAGES/PROFILE_MESSAGES spreads) | Python brace-parser over i18n.tsx | ZERO DRIFT | U4 closed as measured |
| T152 | SectionStateView.tsx + i18n ×7 | 8 section.state.* keys added to all 7 locales; component routed through t() | club-sections.test FR-156 block | 9 passed | — |
| — | — | fixed 2 pre-existing test expectations (club-section-failure-isolation) that asserted the old hardcoded "couldn't load upcoming sessions" wording | vitest | 5 passed | wording change is intentional (FR-156); assertion updated to /couldn't load/i |

## Addendum — T094 call-site wiring (same session)

| Task | Files | What was done | Verification | Result | Limitation |
|---|---|---|---|---|---|
| T094 (mapOpen) | `src/routes/sessions.map.tsx` | Wired the mapOpen preset: the 700ms cinematic open (dur.cinematic, 3× the FR-162 budget) is replaced with dur.base (~220ms), `initial={reduced ? false : …}` so reduced-motion users get the map instantly (FR-163), and the exit no longer runs a blur/scale animation. Comment names the preset. | tsc exit 0; vitest targeted 20 passed; full gate re-run | 4,744 passed / TSC-0 / BUILD-0 | rendered reduced-motion behavior itself still needs the browser (T097) |
| Dev-server check | proc killed | Started `npm run dev` (port 8082) for browser verification; Chrome's remote-debugging consent dialog requires the user's click — approval prompt timed out, so no browser evidence could be gathered. Server stopped. | process poll | consent-blocked | browser tasks remain UNVERIFIED |

Note: the dev-server log surfaced a transient BABEL_PARSER_SYNTAX_ERROR mid-edit
(route file caught half-patched by the watcher). The file was completed and the
full gate re-ran clean afterwards, so the error is historical, not present.

## Browser-verification debt (must be run by someone with a browser)

T032 (360px no horizontal scroll), T033 (WCAG AA contrast), T072/T073/T075/T076
rendered behavior, T097 (reduced motion on all eight presets), T150 (RTL ar/ur on
Compete). All are labelled UNVERIFIED above; none was guessed.
