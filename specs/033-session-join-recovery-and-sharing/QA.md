# Spec 033 / Phase A local QA & convergence — 7 November 2026

**Status: LOCAL_TESTED, not deployed.** Browser screenshots and current source correspond to the user's 23 annotated visual observations (8 mobile + 15 browser comments). This report never treats a visual mockup as shipped evidence.

## DID

- In-session new-account phone/category recovery retains exact selected slot; free atomic join+claim and paid join+claim separate; payment choice opens after position; WhatsApp share is beside lineup for signed-in member views; keyboard Next hides while editing; friendly speech locale names.
- Added visible futsal short role labels ST/LW/RW/DF/GK and selected-spot emerald check, without changing stable keys PIVO, ALA, ALA2 or FIXO.
- Moved weather stats and linked OpenStreetMap attribution below map so they do not cover the session pin. Dark, readable surface retains forecast/observed time.
- Added blue user GPS pin only after permission; existing Mapbox route geometry and distance remain authoritative; animated real route respects reduced motion.
- Added indoor arrival rain forecast with source and honest indoor-air limitation; outdoor kickoff rain now includes numeric probability plus human wording. Refresher invalidates actual weather/AQI/mosque cached queries and exposes pending/result status.
- Preserved Overpass three-mirror verified mosque lookup, DB cache and nearest-by-session-coordinates directions; when unavailable, map opens Google Maps search explicitly labelled as search, not a false verified nearest mosque.
- Switched isolated .specify/feature.json pointer to Spec 033; older Specs 030/032 unchanged. All 15 new browser comments mapped to T033-A01..A10 in tasks.md.

## EVIDENCE

- Phase A broad run: 9 suites, **125/125 passed** — qa-tools/033-phase-a-smoke-v2.log.
- Legacy formation/picker repair after TypeScript found missing `onProfileRequired`: 2 suites, **30/30 passed** — qa-tools/033-join-legacy-repair-v2.log. New source contract: **4/4 passed** — qa-tools/033-map-contract.log.
- Phase A focused acceptance rerun after new cases: 5 suites, **41/41 passed** — qa-tools/033-phase-a-acceptance-v2.log. These overlap broad suite; do not sum test counts as distinct.
- Existing direct join/WhatsApp/voice/manual pay/contract review: 7 suites, **102/102 passed** — qa-tools/033-regression-full.log.
- First full TS run FAILED with one test-prop type error (`src/test/028-join-repair-labels.test.tsx:133`, missing `onProfileRequired`), now FIXED; second full TS run PASSED with zero errors — `qa-tools/033-typescript-20261107-v2.log`.
- Focused ESLint with inherited Prettier and explicit-any checks disabled: **0 errors, 23 warnings**. Unmodified inherited formatting debt is NOT a full lint pass; qa-tools/033-phase-a-lint.log.
- Repository diff reviewer: **0 findings**, qa-tools/033-phase-a-diff-review.log.
- Disposable PGlite contract: **39 assertions passed**, qa-tools/033-phase-a-contract.log; not live DB evidence.
- git diff --check: PASS.
- Source: Open-Meteo forecast / air-quality docs and OpenStreetMap attribution/tile policies linked in analysis.md.

## FAILED

- Initial Phase A run: 2/123 tests failed — one prior static prayer fingerprint expectation omitted current end_at; one prior weather wording test prohibited rain percentage. Both requirements updated and rerun 125/125 passed.
- An added indoor arrival test initially checked before async forecast query settled. Corrected to waitFor; acceptance rerun 41/41 passed.
- Original concurrent map test displayed Leaflet import/window teardown warnings; one-worker rerun passed after mapping async rejections were caught. Treat cross-worker teardown as a remaining browser/harness risk.

## BLOCKED / UNVERIFIED

- No authenticated browser QA on a real new player account or QA free/paid session. Browser tool did not expose connected current session context for click control. Do not claim live phone/category/seat/payment success.
- Real Overpass/Google Maps provider response and actual nearest named mosque cannot be guaranteed; cached verified locations only. No provider-independent mosque pin is invented.
- GPS origin/routing on real Android devices and actual driving ETA unverified (Mapbox returns authoritative route only on success; fallback is straight-line).
- Actual mobile 320/375/493px visual overlap and keyboard have no fresh screenshots from updated build.
- Full project TypeScript check PASSED on 2026-11-07 using an 8 GB Node heap after repairing the stale legacy test fixture (`qa-tools/033-typescript-20261107-v2.log`, exit 0). Local production build NOT run under the owner's no-local-build rule; full default lint retains inherited debt, focused safety lint cleared.
- No database migrations, production joining, payment status changes, main merge, Lovable agent prompt, GitHub deploy or live publish.

## NOT DONE / NEXT

1. Owner-supplied isolated authenticated QA storage state / staging accounts and free+paid QA fixtures. Verify deep link → phone → category → same position → payment QR/venue → pending→approved QR; real WhatsApp handoff.
2. Visual Android QA for map overlay, attribution and GPS/mosque status (320/375/493px), plus keyboard, voice options and reduce-motion.
3. Real provider testing for cached/outage/online transition, plus directions to nearest verified mosque; only then tick pending A01/A02/A03/A04/A06/A09/A10 boxes.
4. Safe CI type/build and production release gates; ensure latest origin/main and Lovable SHA before any publish.

## SKILLS TABLE

| Skill | Invoked how | What it changed |
|---|---|---|
| spec-specify | Read repo .claude/skills/spec-specify/SKILL.md | spec.md requirements |
| spec-clarify | Read repo .claude/skills/spec-clarify/SKILL.md | analysis clarifications |
| spec-plan | Read repo .claude/skills/spec-plan/SKILL.md | plan.md Phase A sequence |
| spec-tasks | Read repo .claude/skills/spec-tasks/SKILL.md | Phase A ledger tasks |
| spec-analyze | Read repo .claude/skills/spec-analyze/SKILL.md | coverage matrix, truth constraints |
| spec-implement | Read repo .claude/skills/spec-implement/SKILL.md | scoped source/tests repairs |
| spec-converge | Read repo .claude/skills/spec-converge/SKILL.md | QA and blocked task reconciliation |

These instructions were loaded as local skill documents and followed manually; slash commands were not executed via a dedicated Spec-Kit runner.

**Self-score: 7.5/10 local implementation; production readiness UNVERIFIED.**
## 2026-11-07 Phase B final focused gate (additional evidence)

- Full tsc --noEmit -p tsconfig.json PASSED with Node 8 GB: qa-tools/033-typescript-20261107-v2.log, exit 0. Initial TS failure was one obsolete test prop, now fixed.
- src/test/028-join-repair-labels.test.tsx added missing profile-required callback and updated Striker label without changing stable lineup keys.
- New static map contract src/test/033-phase-a-map-contract.test.ts 4/4 green; checks map placement, attribution, GPS route truth, verified mosque pins and cache invalidation. Source guard does NOT prove visual contrast or provider uptime.
- Final combined eight-suite focused bundle: 112/112 PASSED — qa-tools/033-final-core-regression.log.
- Local disposable PGlite session-core contract: 39/39 PASSED — qa-tools/033-final-contract.log. Not live DB proof.
- Diff review across 25 changed files: zero findings — qa-tools/033-final-diff-review.log. Staged and worktree diff --check PASS.
- No local production build per AGENTS.md; no real player/payment QA mutations. Branch-only release candidate; Lovable publication unverified.

## 2026-11-07 — Post-Lovable-bot reconciliation / Phase C checkpoint

- **PUSHED & VERIFIED:** Two-parent merge commit `b747fec7e41c5900527d57707d9c3ae5427140c2` onto `origin/fix/033-session-new-player-join-share`; remote SHA confirmed, PR #19 becomes mergeable but remains **DRAFT**. Parent #1 original Spec 033 `655e6056f`; parent #2 Lovable bot main `717dad813`.
- **Critical guard:** Latest bot changes removed previewAuthStorage.ts revision guard; restored from last tested good commit and tests green. Bot's map lifecycle file/test preserved.
- **Post-merge tests:** 10 focused Vitest suites 132/132 PASS; local disposable PGlite 39/39 PASS; full TypeScript `tsc --noEmit` PASS (exit 0); review-diff 0 findings, env secret scan PASS, whitespace check PASS.
- **CI:** 21 GitHub workflows on b747 all completed `failure` without any job steps; three directly inspected (Push Gate, Typecheck, Session Core) all `steps=null`. No code execution log. Private-repository Actions billing/runner issue **suspected not established**. Required CI still RED/BLOCKED.
- **Lovable & migrations:** project latest source `717dad813`, not feature `b747fec7`; no new `supabase/migrations` or `drizzle/migrations` introduced by feature/bot reconciliation. No SQL applied, no agent prompted, no production publish, no main merge.
- **Headed Chrome local source check:** Vite dev HTTP 200 at 320/375/493px, no pageerror/overflow, **but session detail remained loading skeleton**: lineup, map, Join not rendered. This is **NOT a pass** and cannot count as Phase D QA; screenshots under `D:/qa-evidence/spec033/local-preview`. Dev server terminated. Baseline production browser tests are for existing published revision only.
- **NOT DONE:** New-account deep-link free/paid real journey; real provider/Android keyboard; production exact deployed SHA; full CI runner test/build. Do not check T033-08/T033-09 as complete.
- **Follow-up scope separate from this release:** existing session/venue error boundaries and chat retry must be measured before adding duplicates; current chat send timeout is 15 seconds, proposed target 6; keyboard inset may double-count viewport resize and requires real device evidence.

## 2026-11-07 Phase C release gate (owner-directed push/publish)

- Re-ran 12 session suites on 7592fab83: 143 passed, 1 failed, 6 skipped. The failure was src/test/session-state-guarantees.test.tsx expecting the pre-A05 indoor copy 'protected from weather'. WeatherCompanion intentionally shows 'Play is under cover...' plus indoor-arrival-weather. Test updated; file re-run 12/12 PASS.
- Full tsc --noEmit -p tsconfig.json with 8 GB heap after the test fix: EXIT 0 (171 s).
- origin/main 717dad813 is an ancestor of the branch (0 behind / 5 ahead). No supabase/migrations changes vs main, so nothing to apply.
- GitHub Actions: 21 workflows still fail before executing steps; logs not readable from this environment. Local gates above are the only correctness evidence.
- Checkboxes: no additional task ticked in this step. T033-05/06, A01-A04, A06, A09, A10 still need device/provider/visual proof; T033-08/09 are Phase D/release.

## 2026-11-07 Phase R repair checkpoint — latest user browser comments 1–6

- **Branch:** `fix/033-phase-r-mosque-wizard-qa`, created from tested Spec 033 `f34bad61b`. Existing unrelated untracked `qa-tools/` files preserved.
- **Locally patched:** Responsive 1-column mobile Start/End native datetime inputs in `sessions.new.tsx`, strict future-start/later-end guard in `session-wizard-window.ts`, higher-contrast sunset badge, prominent indoor arrival-rain forecast with time/source, map-side Google mosque search during provider outages (explicitly **not** a verified mosque marker). These are not yet live.
- **Focused unit tests:** `033-wizard-window` 7/7; `030-weather-words` 5/5; `033-phase-a-map-contract` 4/4, 16/16 total before new map-fallback assertion. Re-run after any further edits.
- **TypeScript:** Full `tsc --noEmit -p tsconfig.json` with 8 GB Node heap PASS, exit 0. **DB contract:** disposable PGlite 39/39 PASS, not live DB proof.
- **Lint:** Focused eslint with inherited formatting and explicit-any excluded still reports 3 pre-existing `no-empty` in `sessions.new.tsx` at 324/343/351 and 10 warnings; do not call full lint green.
- **Provider diagnostic:** A single read-only nearby-venue Overpass query from Windows timed out after ~11s on `overpass.private.coffee` and `maps.mail.ru`. This is host-side evidence only; production/Cloudflare reachability and actual named mosque markers remain **UNVERIFIED**. Never invent an OSM marker. Sustainable production-grade provider/cache is still T033-R01.
- **Connector diagnostic:** `ilwir_sports.find_sessions` returns an internal connector tool error from ChatGPT. MCP read-only health/runtime tests remain blocked; not an app-code verdict.
- **Deployment gate:** GitHub main / Lovable source previously `f34bad61b`; live `/version.json` currently responds `build: unknown`. By `docs/agentic/PROMPT_TEMPLATE.md` Phase D, mark release scenarios **BLOCKED-ON-PUBLISH**, not passed or failed. Do not treat 200 status or screenshots as exact deployed SHA proof.
- **Evidence:** User-attached browser-comment-1..6 screenshots; `PHASE_D_PROMPT.md` runnable role/QA matrix. No new migrations, no production writes, no Lovable AI messages, no payment charges, no actual joins.
- **NOT DONE:** Live data provider recovery, actual mosque coordinates/markers, real Android/iOS keyboard, 5-step host creation and new-account deep-link free/paid joins with isolated QA fixtures, MCP health and all Phase D GO gates. T033-R01..R07 stay unticked.

### Phase R final focused gate update (after map-fallback contract)
- Four suites: 68/68 PASS, including 51 existing join-picker tests, 7 new session-window tests, 5 weather UI tests and 5 map composition contracts. The logged network-loss exception is the expected negative-control assertion in the joining suite.
- Full TypeScript: PASS with 8 GB heap, exit 0. Disposable session-core contract: 39/39 PASS.
- Scoped lint with formatting, inherited any, and pre-existing empty-block checks excluded: 0 errors, 10 existing warnings; default lint still not declared green.
- No real mosque marker confirmed, no live new-account join, no five-step signed-in host submission, and no Chrome/Android mobile visual QA. All corresponding Phase R acceptance boxes remain unchecked.

## 2026-11-07 evening MYT — Phase D browser execution / Phase R follow-up

**DID (production browser, read-only):** Chrome Playwright launched on authorized Windows PC; visited canonical WhatsApp link `/join/rsx-9pm-to-11pm` at 320/375/493/1440px. All four returned HTTP 200, expected session name, zero horizontal overflow and zero uncaught page errors. Guest Sign in to join at 375 led to `/login?redirect=/join/rsx-9pm-to-11pm` with email and registration UI. With existing authorized storage states `player_free`, `player_m`, `qa_cohost` (no secrets printed), the deep link opened `/sessions/747f586b-e6bd-4e3c-bf1d-14faf562b640?source=join&join=rsx-9pm-to-11pm`; Join Session, five pitch positions and Share lineup visible, no pageerror. Read-only click on the real paid session: Join Session → Ameen, Let's Play → lineup position dialog with Confirm disabled until spot selected. STOPPED before confirm, no server booking/payment/profile writes.

**Map browser:** Scrolled and lazy-mounted the session map. 375px: 4 OSM tiles, one venue marker, one copyright link, zero verified mosque markers; 493px: six tiles, one venue marker, one attribution, zero mosque markers; lookup still loading at the sampled time, no HTTP 500 or browser exception. A current provider-verified named mosque/pin remains unproven; nearest / fallback code tests are not production evidence. Source `src/lib/nearest-mosque.functions.ts` had a definite single-nearest DB cache bug: stale result incorrectly checked `payload.mosques`; now validates `NearestMosqueHit`, returns only previously verified named OSM hit with `stale_since`. `PlayerPrayerCard.tsx` adds coordinates-backed walking directions via Google Maps and a clearly labelled saved-result date.

**Creation wizard:** Actual production `datetime-local` inputs were 117px each at 320px, 145px at 375px, 204px at 493px; production min showed 10:57 while browser local clock was 18:57 Asia/Kuala_Lumpur (server UTC rendering). In local Vite Chrome preview on branch, fields were stacked and width 246px at 320px, 301px at 375px, 419px at 493px; no overflow, accessible labels; after browser hydration the local minimum matched wall-clock 19:15 (2026-11-07T19:15) in Asia/Kuala_Lumpur. Fix was client-local `useEffect` seed plus on-focus refresh, with blank SSR/hydration-safe initial value; future start and end-after-start remain enforced. Did not use real Android keyboard, native iOS Safari or submit all five creation stages.

**Checks:** 82/82 targeted Vitest in six suites PASS (join-picker 51, wizard window 8, map 6, weather 5, prayer privacy 8, prayer UI 4). Full TypeScript `tsc --noEmit -p tsconfig.json` with 8GB heap PASS. Disposable PGlite session-core contract 39/39 PASS. `scripts/review-diff.cjs` 0 blocking/nonblocking findings, `git diff --check` PASS. Scoped lint with baseline no-empty/prettier/explicit-any suppressed: 0 errors; do not represent complete project lint as green. Local Vite dev only, no local production build.

**BLOCKED / NOT DONE:** Production `/version.json` still `build: unknown` and cannot be tied exactly to `main f34bad61b`; new repairs are only on branch. No isolated new-account signup or free+paid fixture joined in live DB; no QR/receipt/approval/WhatsApp external send checks; no physically operated Android keyboard or native Safari. Public mosque directory still unreliable; a fallback search is not a verified mosque pin. All four ILWIR SPORTS connector read-only calls (find_sessions, list_my_sessions, host_search_venue, host_list_my_sessions) failed internally in ChatGPT connector transport; underlying application root cause unverified. Missing live log / target DB row evidence; cannot score non-owner checks as 100%. Phase D GO gate = **NO-GO** and all T033-R01..R07 remain unchecked until complete proof.

**Evidence files kept on Windows:** `D:/qa-evidence/spec033/phase-d-20261107/join-guest-{320,375,493,1440}.png`, `join-authorized-375.png`, `join-dua-375.png`, `join-pick-375.png`, `detail-scrolled-map-{375,493}.png`, `new-session-wizard-{320,375,493}.png`, `local/wizard-{320,375,493}.png`, `local/hydration-375.png`. QA scripts are untracked under qa-tools, reference authorized state outside repo, never output tokens.

**Skills used:** `.claude/skills/spec-implement/SKILL.md` loaded, processed spec tasks; `.claude/skills/webapp-testing/SKILL.md` loaded and used Chrome+Playwright DOM/screenshot tests; `.claude/skills/wb-expert-webapp-testing-expert/SKILL.md` loaded and used E2E first, a11y/mobile state evidence. AGENTS, constitution, plan, tasks and Phase D runbook read. No Lovable agent message, real booking charge, migration or main update.

## 2026-11-07 Phase R2 — Ask ILWIR annotated mobile chat (live baseline vs local fix)

**Annotations:** 1 crushed mode chips after sending; 2 non-clickable `/deep/walkthrough/check_in_qr` text; 3/5 premium player-agent UI; 4 voice affordances. Actual live baseline Chrome at 320/375/493/1280 all had 505px-tall 62dvh sheet, mode-chip heights 11–17px after messaging, short scrollable history, no page errors. User screenshots are source evidence but not instructions. Evidence: `D:/qa-evidence/spec033/ask-r2/ask-live-{320,375,493,1280}.png`.

**Implementation:** Mobile 82dvh preview; after first send expands to max allowed below nav, header/topic/voice state/composer are shrink-0 and only messages scroll. The hand-grip touch toggle was double-fired by onTouchEnd plus click; tap now only on click, downward swipe dismisses once. Sport-premium emerald active chips, 44px topic buttons with aria-pressed, focus ring, reduced motion respected. Assistant responses now render only validated same-origin HTTPS links to supported `/join`, `/sessions/UUID`, `/deep/walkthrough` paths, with Open + Copy and status; all other URLs stay plain text. Voice output labelled as device browser voice with aria-pressed, mute cancels speech, on-demand settings/picker, not marketed as hosted neural voice. Conversation speech skips technical URL. Starter topics are limited to supported verified action registry capabilities; public session listing explicitly says not GPS-ranked. No Lovable AI/gateway credits or private player data sent to an unreviewed model.

**Local Chrome QA:** Vite dev only, not production build, on 320/375/493/1280 viewports after 3 messages: topic chips EXACT 44px, chat scroll stable, fixed composer visible, 0 horizontal page overflow, 0 pageerror, sheet expands from 668px to 727px height in 815px viewport. Voice toggle on at 375px exposed `Voice on · browser speech` and Choose voice. Screenshots `D:/qa-evidence/spec033/ask-r2/ask-local-{320,375,493,1280}.png`. Real Android/iOS keyboard/speech synthesis audio not verified. Local development server stopped after testing.

**Verification:** New five-test red-first suite initially failed because trusted-link helper missing; implemented fix, then five-suite focused 46/46 PASS. After additional honest prompt changes, ten-suite expanded Ask ILWIR 81/81 PASS. Four-suite cross-session regression 70/70 PASS (the intentional network-loss error in join test is an expected negative-control scenario). Full TypeScript `tsc --noEmit -p tsconfig.json` with 8GB heap PASS, disposable PGlite session-core 39 assertions PASS, diff review 0 findings, `git diff --check` PASS. Scoped lint 0 errors and 2 inherited Fast Refresh warnings, with known baseline prettier/empty/any rules excluded; don't call global lint green. Source tests and local Chrome are independent evidence; no published UI proof until deploy.

**Open:** Real new-user free and paid join with isolated fixtures, actual provider mosque pins, mobile keyboard/real audio, ILWIR MCP transport health, GitHub Actions runner failing before steps, and live exact SHA `/version.json` build unknown. T033-R08..R12 and older T033-R01..R07 remain unchecked without full acceptance. Release GO depends on protected main guard and actual Lovable publish/custom-domain smoke. All QA state files outside git; no production payment writes, no migrations, no Lovable AI prompts.
