# PRD 12 — Deen (BRD + PRD)
Version 2.0 · 2026-10-17 · Status: partial · Owning specs: 006, 007, 016, 020, 021 · Owner gates: prayer authority, privacy cutover, optional sync, device proof, Publish
Live baseline: e9d1a328 (recorded, not re-probed here) · Supersedes: _superseded-2026-10-16/prds/12-deen.md
Root: D:/app/ilwirsports2/_codex_work/phase-c-0929/. Source inspection is not a new browser/authority-parity certification.

## 0. TL;DR (5 lines max)
- Deen is free, ad-free and never tracked: no global page events, pixels, analytics buffers, companion telemetry or worship-derived profiling.
- Functional user-requested private saving is not analytics; default local use and clearly consented self-only sync must remain separate from any measurement.
- Denied/unknown location gives a real manual location/zone path or “Times unavailable”, never another city's timetable or claimed nearby mosque.
- Current code sends coordinates to a server, emits prayer-location analytics and mounts a cross-user prayer counter; privacy DONE claims are contradicted by source.
- 021 must not regress strict root exclusions; full Deen privacy/parity improvements are next 026 unless explicitly admitted as contained safety fixes.

## 1. Business context (BRD)
### 1.1 Problem statement
- Owner requires strictly free/private worship tools, accurate regional times, modest imagery and sincere public content (REQ-DEN-01..04; master ledger:134-137).
- R1 C11 records two prayer times one minute late versus a broad verified claim; neither an old checkmark nor a HTTP 200 proves correct worship guidance.
- Source proves prayer-location events at _tabs.deen.tsx:367,391 and consent-gated root pixel PageView at __root.tsx:78-106; broad no-tracking copy is not currently justified.
### 1.2 Business objectives
- Privacy: zero worship-context instrumentation emissions/network payloads in cold-load and SPA acceptance, regardless of ads consent or account tier.
- Accuracy: all five times match the chosen authority/date/zone fixture exactly, or are explicitly labeled estimated/unavailable with provenance.
- Access: guest, Free and paid users can reach core worship content/tools without purchase, permission coercion or misleading location fallback.
### 1.3 Why now / unlock / cost
- “Always free and private” is a binding trust promise; silently tracking Deen visits contradicts it even if no prayer value is included.
- Accurate times and honest denied-location behavior protect worship decisions; no invented adoption, prayer totals or benefit metrics are used.
### 1.4 Constraints
- Constitution III/V protect private columns and truthful failed/empty states; I/IV/XV separate source, browser and runtime evidence.
- VI gates production migrations/provider sends; VII protects sacred text/modesty; XIV requires readable mobile, RTL and accessibility.
- This user instruction makes zero tracking stricter than research examples with opt-out analytics: opt-out tracking is not acceptable here.

## 2. Users & jobs-to-be-done (personas table: persona | JTBD | pains | trust needs)
| Persona | JTBD | Pains | Trust needs |
|---|---|---|---|
| Guest worshipper | Read duas/reflections and use core tools | Forced login/paywall | Free entry and no tracking |
| Person checking prayer time | Know correct date/zone/source | Silent city fallback and one-minute drift | Authority, timezone, date and freshness |
| Location-denying user | Use manual choice or clear unavailability | Repeated permission requests or assumed KL | No coercion, honest selected geography |
| Qibla user | Understand bearing versus device compass | Sensor denial and false precision | Explicit static/live modes, no false direction |
| Private saver | Keep own optional counter/bookmarks | Cross-user aggregate or invisible cloud writes | Local choice, self-only optional sync |
| Arabic/Urdu reader | Read sacred Arabic and translated controls | Mirrored text/clock or hydration flash | Correct script, semantic direction, no clipping |

## 3. Current state (what is shipped, file:line; what live QA found; ledger status table)
| Capability | Verified source fact | Evidence status |
|---|---|---|
| Public Deen | Guest/crawler sees shared duas/reflections/FAQ only | src/components/deen/PublicDeenView.tsx:1-7,39-76 |
| Route split | Before mount/auth ready, PublicDeenView; signed-in DeenPage after | src/routes/_tabs.deen.tsx:119-121 |
| Personal storage | getDeenFeed reads own prayer_logs/bookmarks/settings and inserts missing settings on read | src/lib/deen.functions.ts:44-101 |
| Prayer schema | prayer_logs stores user_id, prayer, prayer_date, prayed_at | src/integrations/supabase/types.ts:6286-6308 |
| Settings schema | dhikr count/target, reminders and last dua state are stored | src/integrations/supabase/types.ts:12012-12064 |
| Location | Cached coordinates in localStorage; mount auto-request exists | src/routes/_tabs.deen.tsx:321-400 |
| Tracking | prayer_location_saved/cleared reach generic track | src/routes/_tabs.deen.tsx:364-391 |
| Root tracking | MetaPixelLoader calls PageView when ads consent granted; no route predicate in inspected function | src/routes/__root.tsx:78-119 |
| Analytics pipeline | track buffers, dispatches event, logs and persists with path/user | src/lib/analytics.ts:89-127,195-226 |
| Prayer service | Client wrapper sends lat/lng/date to getPrayerTimes server function | src/lib/prayer-canonical.ts:117-134 |
| Authority result | Result has authority/timezone/date/fetchedAt/estimated | src/lib/prayer-times.functions.ts:19-47,83-110 |
| Qibla | Local bearing with static north-up versus sensor-live modes | src/components/deen/QiblaCompass.tsx:32-63,111-133 |
| Community prayer count | Authenticated function reads cross-user prayer_logs aggregate via service role | src/lib/leaderboards.functions.ts:313-340; privacy conflict, not exempt because anonymous aggregate |
| Reminder test | SettingsModal constructs local browser Notifications | src/routes/_tabs.deen.tsx:1371-1398; not proof of scheduled/background push |
| Barakah settings | Own preferences exist but toggle emits tracking | src/routes/settings.barakah.tsx:17-30,126-156 |
- Historical OL L093 reports Asr/Maghrib +1 minute; no new live remeasurement in this authoring session.
- REQ-DEN-01 DONE “zero analytics” is contradicted by actual event calls; preserve the discrepancy instead of inheriting DONE.
- R2's on-device privacy pattern is proposed inspiration only; current canonical timetable path is server-mediated, not on-device.

## 4. Competitive & best-practice benchmark (matrix ✅/⚠️/❌ vs 4–7 products + patterns to copy + anti-patterns) [cite]
Evidence is reused from R2's dated vendor references; it is not a fresh current-market assertion.
| Pattern | ILWIR current source | Pillars | Muslim Pro | Athan | Prayer Now | Tawhid |
|---|---|---|---|---|---|---|
| Prayer/Qibla tools | Existing, partly auth-bound | Documented [1] | Documented [3] | Documented [4] | Documented [5] | Documented [6] |
| No ads | Root slot exclusion partial; loader must prove | Documented [2] | Free ads per R2 [3] | Ad-free Pro per R2 [4] | Ads per R2 [5] | Unknown |
| Coordinates on device only | No; server request exists | Documented [2] | Not claimed here | Unknown | Unknown | Unknown |
| No account needed | Shared library guest only | Documented [2] | Unknown | Unknown | Unknown | Unknown |
| No worship analytics | Current source conflicts | Policy permits opt-out analytics [2] | Not claimed here | Not claimed here | Tracking label per R2 [5] | Unknown |
- Copy clear permission timing, static-versus-live Qibla, local-first private use and honest calculation labels.
- Do not copy ad-unlock worship, tracking with an opt-out, monetized location or competitive worship scoring.
- ILWIR's target is stricter than any competitor benchmark: no tracking including generic page events, even with consent elsewhere.

## 5. Scope
### 5.1 In scope (v1 = spec 021 slice)
- Shared root locale and strict no-ad/no-tracking regression gates whenever 021 changes root providers/instrumentation.
- Source-proven Deen leaks are named safety blockers; do not falsely close them or quietly expand 021 beyond its allowed release slice.
- A contained privacy repair may enter 021 only through explicit scope approval; until repaired, zero-tracking/privacy acceptance is NOT DONE.
### 5.2 Next (v2, future spec)
- Proposed 026-deen-privacy-parity: centralized instrumentation exclusion, local-first optional saving, manual zone/city selection, all-core guest access and authority/date/cache parity.
- Any provider/server precision reduction or local calculation cutover requires factual accuracy/privacy review; no blanket on-device claim before it exists.
### 5.3 Non-goals
- No paywall, paid worship voice, advertising, ad-unlock, referral reward, faith score, competitive worship streak, social prayer total or charity pledge.
- No mosque/prayer-space finder, maps, fabricated facility claim or “nearest mosque” inference in this slice.
- No worship-data export to admin journeys, CRM, analytics, AI companion, advertising or general personalization.
### 5.4 Parking lot
- Authority and ihtiyati policy needs an owner/religious-content decision; no arbitrary +1/-1-minute patch is approved.
- Optional cloud-sync transition and legacy private data handling require explicit user/owner policy; no unrequested deletion/migration occurs here.

## 6. Key features (feature list with one-paragraph behaviour each)
- Untracked worship boundary: recognize Deen route and embedded worship context before any buffer, CustomEvent, logger, pixel, perf event or analytics write.
- Honest timetable: show selected place/zone, actual date/timezone, authority or calculation reference, fetched time and estimated/stale status; no result without defensible location.
- Denied-location recovery: explain permission outcome, allow explicit manual place/zone selection where implemented, and keep other worship tools available without repeated prompts.
- Clear Qibla: static bearing from a known location is not live phone tracking; sensors require a gesture, denial falls back to honest static mode.
- Private tools: counter/bookmarks/checklist are optional personal functionality, not platform observation; default local use and explicit self-only sync are visibly distinct.
- Sincere library/reminders: sacred Arabic remains verbatim with references and proper script; local notification tests never imply background scheduled delivery.

## 7. User flows (numbered happy path + alternate + failure paths per flow; mermaid flowchart allowed)
1. Guest opens /deen → receives translated shared content and privacy statement → uses available free tool/library → optional account-sync choice only if wanted.
   - Alternate: signed-in user opens same content; personal state loads separately without tracking visit or auto-creating a settings row in target behavior.
   - Failure: private fetch/auth lapse does not remove the public library or offer a paid upgrade.
2. User selects Set location → reads why it is needed → chooses Use device location or manual place/zone → sees source/date/timezone → reads times.
   - Alternate: manually selected city returns calculated times unless canonical official-zone resolution actually succeeds; never label city-mode official by implication.
   - Failure: denied/no API/timeout → location not set plus manual path; absent manual implementation → “Times unavailable; choose location when available”, not default KL.
3. User enables compass after known location → gives sensor permission → valid absolute heading moves dial → stop/close removes listeners.
   - Alternate: no sensor/denial → static bearing from north with clear label and manual orientation instructions.
   - Failure: no known location means no bearing; approximate manual city yields labeled approximate bearing, not precise live certainty.
4. User increments dhikr/bookmarks/marks personal prayer → local visible state changes → optional explicit self-only sync persists → success acknowledged.
   - Alternate: local-only works offline; no global event/page telemetry, community aggregate or XP effect.
   - Failure: failed sync says not saved online and preserves local intent; do not reset another device or silently change privacy mode.
5. User opens reminder settings → selects local times/permission → local test explains browser scope → saves optional preferences.
   - Failure: denied or unsupported notifications show honest limits; no “sent to device” claim from new Notification alone.
6. User leaves Deen → instrumentation resumes only for permitted nonworship context; prior asynchronous Deen requests/events remain permanently untracked.
   - Failure: late timer/refetch cannot acquire a new nonworship pathname and leak worship-origin payload into analytics after navigation.

## 8. Screen-by-screen UX spec
Binding six-state contract: loading skeleton/status is not zero; empty means successfully loaded absent content; error is plain words/retry; restricted applies only to optional account sync; success follows actual calculation/save; offline shows applicable cached date/source and unsynced state.
All D-screens are free/ad-free/untracked; seven UI locales en/ms/ar/id/tr/ur/fr, 375px/≥1024px, AA light/dark, ≥44px controls, visible label/name match, focus-visible and logical keyboard order apply to each. Sacred Arabic has lang=ar dir=rtl independent of surrounding UI; numerals/time/bearings remain isolated LTR.
### D01 — /deen public library (src/routes/_tabs.deen.tsx:73-121; src/components/deen/PublicDeenView.tsx:39-76)
- Purpose/entry: free public worship content from nav/search; primary use/read a real tool/library item; secondary source/privacy and optional sign-in for sync.
- 375px: one h1 → clear free/private statement → useful content/tools → reflections → duas → factual FAQ; desktop bounded editorial/library grid.
- Current public CTA is login; target core guest tools cannot be portrayed as shipped until next 026 makes them reachable.
- Loading shared content does not show no duas; empty says library unavailable/empty accurately; error retry distinct; guest is not restricted from reading; success displays sourced content; offline only cached content.
- Trust: no trackers, ad SDK, affiliate widget or invented community prayer count; no private logs in HTML/JSON-LD/FAQ.
### D02 — /deen signed-in personal view (src/routes/_tabs.deen.tsx:583-645,817-833,904-1022)
- Purpose: optional personal tools with public content intact; primary current tool action, not an upgrade or general AI plan.
- 375px: back/h1 → privacy/storage mode → location/date/source → timetable → Qibla → optional private checklist → reflections → dhikr/duas → reminders.
- Desktop: time/Qibla tools alongside library; private state visually isolated and never made public through a share/leaderboard affordance.
- Loading personal data leaves public content; empty personal state offers local start; error retries without false zeros; auth lapse restricts only cloud sync; success readback; offline local usage explicit.
- Existing CommunityPrayerCounter and AiPlanCard require removal/decoupling from worship context in privacy target; neither gets a tracking exception.
### D03 — Set/change/clear location panel within /deen (src/routes/_tabs.deen.tsx:321-402)
- Purpose: voluntary location input; primary choose location; secondary manual zone/city, clear and cancel.
- 375px sheet: reason/privacy → device/manual choice → search/zone result → named selection/source → Apply; desktop bounded dialog.
- Loading device permission pending; empty no selection; error denied/timeout/unavailable says exact next step; no auth restriction to location itself; success announces selected place/source; offline manual/cached choice labeled.
- Current mount auto-request is not target: request only after gesture; cached prior location is labeled saved, never described as current GPS after denial.
- On clear remove coordinates/local cache and dependent precision/bearing; no prayer_location_cleared analytics, including accessibility-adjacent pings.
- Manual zone/city picker is proposed next functionality, not an existing route or data provider invented by this document.
### D04 — Prayer timetable and date/source panel (src/routes/_tabs.deen.tsx:405-538,718-745; src/lib/prayer-times.functions.ts:27-47)
- Purpose: five reliable daily times; primary set/retry location or change date according to state; secondary inspect source/freshness.
- 375px: selected city/zone → local date/timezone → official/calculated/estimated label → five prayer rows → last-fetched/retry; desktop five-row card, not tiny unlabelled tiles.
- Loading retains known date/zone and skeleton times; no-location empty shows no times; provider error offers retry; no paid/auth restriction; success renders authority-backed values; offline exact-date cache labeled stale/cached.
- “Official” appears only for actual official authority result; calculated fallback says Estimated when expected official provider failed.
- Date navigation rekeys by selected place/timezone/local date; do not display yesterday's Isha as today's Fajr or use UTC date by accident.
### D05 — Private prayer checklist/history within /deen (src/routes/_tabs.deen.tsx:149-181,588-645,1031-1071)
- Purpose: user's optional private marking, not engagement tracking; primary mark/unmark chosen prayer; secondary hide/clear local history and explicit sync controls.
- 375px: storage-mode explanation → five labeled checks → optional own history; desktop compact self-only panel.
- Loading no assumed misses; empty no entries is neutral, not shame; error says unsynced; cloud auth lapse leaves local tool; success one intended state; offline local state persists only if user chose storage.
- No leaderboard, public share, XP, attendance tie-in, community aggregate or streak-based pressure; personal history is never a success metric.
### D06 — Qibla tool within /deen (src/components/deen/QiblaCompass.tsx:32-85,111-145)
- Purpose: understand direction from known location; primary Enable compass only when supported; secondary static bearing and location change.
- 375px: source/location → static bearing label → dial → compass permission/status → calibration/help; desktop bounded card, no full-screen sensor requirement.
- Loading waiting for sensor reading; empty needs location; error/calibration explains uncertainty; denied/unsupported returns static, not live; success live only on usable absolute heading; offline local bearing remains usable.
- Whole-degree bearing avoids false precision; do not mirror compass/clock in RTL; accessible text states bearing and static/live mode without continuous noisy announcements.
- No sensor/coordinate analytics, geocoding/mosque claims, sensor history or ad network request.
### D07 — Quran reflection carousel within /deen (src/routes/_tabs.deen.tsx:1074-1129)
- Purpose: read actual sourced Arabic/reflection; primary next/previous card; secondary expand accessible reading.
- 375px: reference → unaltered Arabic → translation → factual reflection → ≥44px previous/next; desktop readable line length, never stretch sacred script.
- Loading text skeleton without fabricated verse; empty says no reflections available; error retry; no pay/auth restriction for public text; success actual card reference; offline cached text with source.
- Current 28px arrow controls must grow without clipping; no auto-advance, AI-regenerated sacred text, click/page tracking or fake “daily” freshness.
### D08 — Dhikr counter within /deen (src/routes/_tabs.deen.tsx:1133-1205)
- Purpose: optional personal counting; primary increment; secondary Reset and target selection.
- 375px: label/phrase → large count button → target → reset confirmation/state → storage status; desktop bounded tool, not competitive statistics.
- Loading stored choice never overwrites active taps; empty starts local 0 with no account; error is unsynced not lost count; optional sync restricted only; success local count versus online save distinct; offline local-only works.
- Count action has clear accessible name/value; throttle screen-reader updates and haptics; reset/target ≥44px, no milestone analytics/XP/achievement system.
### D09 — Dua library sheet (src/routes/_tabs.deen.tsx:1262-1320; src/components/deen/DuaSheet.tsx)
- Purpose: read categorized sports duas; primary open/read current dua; secondary category, audio if real, bookmark and close.
- 375px: sheet title/close → categories → selected dua/reference → Arabic → transliteration → meaning → navigation/bookmark; desktop bounded dialog.
- Loading list skeleton; empty category gives All duas; error retry; optional cloud bookmark requires account but reading free; success actual selected content; offline cached dua/audio only if available.
- Focus trapped/restored, swipe has buttons, controls ≥44px, meaning/Arabic directions explicit; audio never auto-plays and cannot produce engagement telemetry.
### D10 — Saved duas state in same sheet
- Source state: openDuas('saved') at src/routes/_tabs.deen.tsx:1276-1282; bookmark persistence handler at :1317.
- Purpose: personal saved collection; primary open actual bookmark; secondary browse All duas/remove bookmark.
- 375px/desktop use D09 reading layout with clear Saved filter; no separate /deen/saved route is invented.
- Loading saved list skeleton; empty “No saved duas” + All duas; error not empty; auth restriction cloud-only; success confirms self-only save/removal; offline local bookmark status explicit.
- Saving a dua is user-directed private function, not analytics; never feed public recommendation/popularity/faith inference.
### D11 — Deen reminder/settings modal (src/routes/_tabs.deen.tsx:1322-1410)
- Purpose: optional reminders/haptics/swipe controls; primary Save; secondary local test, permission and cancel.
- 375px: title/close → reminder enable → actual per-type times → browser scope/permission → optional test → haptics/swipe → Save; desktop bounded dialog.
- Loading saved prefs; empty no reminders configured; error preserves edits; denied/unsupported explains local scope; success saved versus tested distinct; offline device-local settings not claimed cloud-saved.
- Test is “Try a local notification while this browser is open”, not “push received”; no scheduled/background delivery promise without device/runtime proof.
- Focus returns to trigger; time fields isolated LTR, no worship toggle/test analytics or general notification engagement tracking.
### D12 — /settings/barakah (src/routes/settings.barakah.tsx:17-30,80-119,126-156)
- Purpose: optional worship-related presentation/reminder choices; primary change/save actual control; secondary back and explanation.
- 375px: back/h1 → storage/privacy statement → Barakah display mode → actual reminder/quiet preference → restrained motion controls; desktop grouped readable cards.
- Loading preferences must not silently write defaults; empty means unconfigured; error reverts only failed optimistic change; restricted account sync offers local mode; success authoritative save; offline local status explicit.
- Remove settings.barakah_toggled telemetry and passive timezone write from this worship surface in privacy target; user action decides any sync.
- Ramadan/calendar helpers are estimates unless verified; do not claim official dates based on a static schedule alone.
### D13 — Embedded worship context and staff diagnostics
- Sources: canonical wrapper src/lib/prayer-canonical.ts:5-14; PrayerSyncHealthPanel mounted at src/routes/_tabs.deen.tsx:1331-1337.
- Purpose: same source/time truth on session prayer panels; primary source/retry when appropriate; secondary dismiss.
- 375px compact date/source/times panel; desktop same factual labels; loading/empty/error/restricted/success/offline follow D04 and never trigger analytics for opening it.
- Staff/dev diagnostics are local explicit debug only; do not send coordinates, worship state or raw provider payload to production client_errors/general analytics.
- No local diagnostic use can be counted as platform prayer engagement; no claim of new route or shipped paid feature.

## 9. Design preferences (luxury obsidian/gold/emerald tokens, typography, spacing, motion ≤200ms, imagery modesty (Constitution VII; knees covered), one primary CTA per view, light-mode contrast, no pop-ups in money flows)
- Calm semantic obsidian/gold/emerald surfaces, generous sacred-script line height and 8px spacing; no gamified urgency or competitive worship framing.
- One meaningful tool action per view; no membership upsell, sports-plan promotion, sponsor logo or ad placeholder inside Deen.
- Motion ≤200ms; reduced motion eliminates decorative drift/pulse and compass animation but preserves numerical information.
- Arabic text is never generated/altered for design; any sports imagery is modest with knees covered and no invented religious endorsement.

## 10. Functional requirements
| ID (AREA-FR-nn) | Requirement (MUST/SHOULD) | Priority P0/P1/P2 | Source (ledger/finding) | Acceptance (Given/When/Then) | Release (021 / next) |
|---|---|---|---|---|---|
| DEEN-FR-01 | MUST keep core worship free and public use available | P0 | REQ-DEN-01/04; OL L143 | Given guest/Free/paid users, When core library/timetable/Qibla/counter are accessed in target product, Then no purchase or ad-unlock is required; optional sync is separate | next 026 reachability; 021 regression |
| DEEN-FR-02 | MUST emit no tracking, including generic page events | P0 | REQ-DEN-01; explicit user mandate | Given ads consent granted and /deen cold load or SPA navigation, When global/page/pixel/perf/companion code runs, Then no worship-origin event is buffered, dispatched, logged or persisted | 021 strict root gate; full closure next 026 unless approved |
| DEEN-FR-03 | MUST load no ads/advertising SDK/pixel in worship context | P0 | REQ-DEN-01; PRD 02 | Given direct/localized/embedded worship context, When scripts and placements evaluate, Then no ad request, ad frame, consent solicitation or advertising event appears | 021 root regression; next full closure |
| DEEN-FR-04 | MUST ask location only on gesture and handle denial honestly | P0 | OL L143; Constitution V | Given location denied/unavailable and no selected location, When timetable renders, Then it offers real manual choice or unavailable, never default city times or nearest-mosque claims | next 026 |
| DEEN-FR-05 | MUST show actual authority/date/timezone/freshness | P0 | REQ-DEN-02; OL L093 | Given official fetch fails or city-mode calculation, When times render, Then official is not claimed and calculation/Estimated/source/date are shown | next 026; preserve current contract |
| DEEN-FR-06 | MUST prove five-time parity without arbitrary minute offsets | P0 | OL L093/L143; R1 C11 | Given frozen zone/date authority fixture, When cache cleared/refetched, Then all five values match exactly or discrepancy blocks parity claim | next 026 |
| DEEN-FR-07 | MUST key/revalidate by place/timezone/local calendar date | P1 | REQ-DEN-02; canonical cache source | Given local midnight/travel/manual zone change, When query runs, Then old date/zone values cannot masquerade as current | next 026 |
| DEEN-FR-08 | MUST distinguish static Qibla from live device heading | P1 | REQ-DEN-04; Qibla source | Given known coordinates but denied sensor, When opened, Then static bearing from north remains labeled and no live direction is claimed | next 026; regression now |
| DEEN-FR-09 | MUST preserve sacred Arabic/reference and accessible reading | P1 | REQ-DEN-03/04; FR-016-33 | Given any of seven UI languages and 375px/200% zoom, When dua/reflection opens, Then Arabic remains verbatim RTL with actual reference, controls readable and no auto-audio | next 026; root regression |
| DEEN-FR-10 | MUST limit functional saving to explicit self-only choice | P0 | REQ-DEN-01; current private schema | Given local-only user or another account, When tools are used/read, Then no cloud row is silently created for local-only use and nonself worship data is unavailable | next 026 |
| DEEN-FR-11 | MUST remove cross-user worship aggregation and enrichment | P0 | REQ-DEN-01; discovered community counter | Given a worship mark/counter/visit, When global metrics/admin journey/AI snapshot evaluates, Then it contributes no event, aggregate, XP, public proof or personalization | next 026 safety blocker; no current privacy PASS |
| DEEN-FR-12 | MUST label local reminder tests and unsupported delivery honestly | P1 | REQ-DEN-04; OL L173 handoff | Given local Notification constructor succeeds, When test result shows, Then it says local browser test and does not claim scheduled/background push reception | next 026 |
| DEEN-FR-13 | MUST keep public SEO generic and private data unindexable | P0 | FR-016-33; REQ-DEN-01 | Given crawler/guest, When page/JSON-LD/sitemap loads, Then only shared content appears, never logs/bookmarks/counts/coordinates or user-derived worship facts | 021 regression; next audit |
| DEEN-FR-14 | MUST retain usable six-state/RTL/AA rendering without account-data errors becoming zeros | P1 | OL L124/L125/L133; PHD5-003 | Given personal read/provider failure or auth lapse, When rendered, Then public content remains usable and failed/restricted differs from empty in matching SSR locale | 021 root regression; next full UX |

## 11. Non-functional requirements (security/RLS/column grants, privacy/PDPA, performance p75 targets, SSR determinism, i18n/RTL, a11y WCAG 2.2 AA, observability, idempotency for money)
- No worship tracking means no analytics even if anonymous, sampled, consented, aggregated, diagnostic-labeled or lacking precise coordinates.
- Functional private logs/bookmarks are only user-directed state; no automatic usage/visit record, hidden settings creation, cross-user aggregate or enrichment.
- RLS self-only on optional cloud data; service-role public reads allow only shared library content, never prayer_logs/settings/bookmarks.
- Precise coordinates are sensitive input: no analytics/log retention, account association or general shared cache; existing server transit must be disclosed until replaced/minimized.
- Strict privacy guard precedes trackOnce storage, buffer, CustomEvent, console, persist, pixels and direct analytics inserts; removing two route calls alone is insufficient.
- Performance target (not production measurement): p75 LCP≤2.5s, INP≤200ms, CLS≤0.1 using synthetic isolated QA only; production Deen performance/user analytics are prohibited.
- SSR text/date/locale deterministic; live countdown begins after hydration with explicit timebase; ar/ur and sacred Arabic direction remain correct.
- WCAG 2.2 AA and ≥44px controls; no inaccessible tiny arrows/targets, shame language or constant screen-reader counter announcements.
- Essential infrastructure security logs are minimized and nonbehavioral; never claim no network or on-device calculation while existing remote service is used.

## 12. Data & technical design (tables/columns from types.ts, RPCs, server fns, MCP tools, events; what changes)
### Existing service and data contracts
- prayer_logs: id,user_id,prayer,prayer_date,prayed_at (types.ts:6286-6308); dua_bookmarks and user_deen_settings are read under own-user filters (deen.functions.ts:52-68).
- user_deen_settings includes dhikr_count/target, reminder flags/times, last_dua_category/index and user_id (types.ts:12012-12064).
- getDeenFeed({timezone}) and togglePrayer/toggleDuaBookmark/updateDeenSettings are private functions; public shared-content GET allowlists duas/quran_cards only (deen.functions.ts:44-68,142-164,166-256).
- getPrayerTimes accepts validated lat+lng or city/country/date and returns prayers/date/source/method/authority/timezone/fetchedAt/estimated (prayer-times.functions.ts:27-47,68-110).
- Current coordinates leave the browser through getCanonicalPrayerTimes→getPrayerTimes; do not advertise “coordinates never leave device” for this source.
- Current city mode is calculated reference, not official zone lookup (prayer-times.functions.ts:114-120); manual city alone cannot justify official label.
### Proposed zero-tracking architecture
- Proposed src/lib/worship-privacy.ts normalizes supported locale prefixes and route identity for /deen,/settings/barakah and explicit embedded worship context.
- The decision is context-origin based as well as current-path based: asynchronous worship work remains prohibited after navigating to a sports route.
- Block names/props/paths associated with worship before analytics buffer/CustomEvent/console/persist; protect generic PageView and perf events even if their names do not contain “prayer”.
- Guard direct setup/companion inserts and advertising/pixel loaders at root; do not rely solely on component return null or user ad consent.
- Drop prohibited pending payloads defensively before flush and never reattribute them to the later pathname/user; back-referrer/page history telemetry must not record Deen path.
- Reject worship page/action analytics at server write boundary too; defense in depth is not satisfied by only UI suppression.
- Remove CommunityPrayerCounter mount and cross-user getDeenCommunityCounter projection from public product use; do not replace with anonymous aggregate or fake total.
- Exclude prayer_logs, bookmarks, Deen settings/visits, dhikr/dua values and coordinates from admin merged journeys, exports intended for analytics, AI snapshots and recommendations.
### Proposed location and functional storage
- Use explicit {kind:'none'|'device'|'manual_zone'|'manual_city',label,timezone,source} location state; no default location record.
- Where canonical manual zone input is approved, fetch by zone/date rather than precise coordinates; otherwise honest existing city calculated mode is available with its real label.
- A future local-calculation option shares a versioned accuracy contract; it must not silently replace official parity with approximate unlabelled times.
- Local-first optional counter/checklist/bookmarks use user-selected storage; cloud sync requires explicit opt-in and self-only reads/writes, never automatic settings insert on a GET.
- No deletion of existing private data in this task; transition/retention and user export choices require approved next-spec design, not a hidden migration.
- Mutation state should set intended prayer/bookmark value idempotently rather than rely on a race-prone blind toggle; conflict policies distinguish local count/reset versions and account switch.
- Cache key includes actual selected location/zone, IANA timezone, authority/method version and local date; precise coordinates must not become general telemetry identifiers.
- No new MCP Deen tool may expose private worship data or imply facility facts; general companion may link to the free tool without reading/logging worship behavior.

## 13. Edge cases & alternative scenarios (≥10 per area; think one step ahead: concurrency, refunds, timezones/prayer times, deleted users, role changes mid-session, slow network, duplicate taps, locale switch, guest→signed-in)
1. Device location denied with no saved/manual selection: times and bearing unavailable; real manual path or honest limitation, never KL fallback.
2. Prior saved device location exists then permission denied: label saved location and age, offer clear/change; never describe as current device position.
3. Geolocation API missing/timeout: same honest manual/unknown path without repeated auto-prompt.
4. Manual city maps ambiguously to multiple zones: ask user to choose actual zone; no nearest-city claim.
5. Official provider fails: estimated calculated fallback labeled; no “official” retained from previous result.
6. Same-zone same-date authority values differ by one minute: clear cache and compare raw fixture; do not add hardcoded correction.
7. Local midnight while app stays open: next date/timezone cache key and countdown update, no reuse of previous-day times.
8. User travels/timezone changes while offline: cached selected-zone/date is labeled; no invented current local accuracy.
9. Qibla sensor denied/relative-only reading: static mode, no live claim; unknown coordinates yield no bearing.
10. Sensor noisy/magnetic interference: show uncertainty/help; do not record headings or user movement.
11. Duplicate mark/bookmark requests: intended final state once; private functional data remains self-only.
12. Local dhikr taps race delayed cloud response/reset: version/intended-state reconciliation, never erase newer taps silently.
13. User logs out and another logs in: clear identity-scoped private caches; no old worship state shown to new user.
14. Public library fetch fails: error/retry, not “zero duas” or a paywall.
15. Generic root PageView/Meta pixel has ads consent: still no Deen request/event; consent does not override exclusion.
16. Analytics timer scheduled on previous sports page fires while in Deen: no worship path/referrer/context attached; prohibited payloads dropped.
17. Deen async callback fires after leaving: origin context remains worship and never becomes analytics on sports route.
18. Embedded session prayer panel opens: no prayer_context_load/retry analytics even if overall session page is measurable.
19. Reminder local test permitted but tab later closes: no promise scheduled background delivery works; actual device proof separate.
20. Arabic/Urdu locale switches while dua open: preserve verbatim Arabic and focus; source/reading control language changes without tracking.
21. Staff debug mode enabled: no production upload of coordinates, logs, worship state or raw provider response; local explicit diagnostic only.
22. Account deletion/export request: authorized self data flow only, never analytics; no unapproved purge or public record trace.

## 14. Dependencies (other areas/PRDs, owner gates, external providers)
- PRD 01 supplies per-request locale and correct first render; auth lapse cannot wall off public library.
- PRD 02 owns root advertisement route exclusion; PRD 11 owns companion/notification privacy and honest device reception evidence.
- Admin journey/analytics owner excludes all worship context/data, even though other sporting profile/signup events are merged.
- Prayer authority provider/fixture approval and optional manual-zone input are needed for parity; no new invented provider endpoint or coordinate mapping.
- Owner approves next privacy scope, optional storage transition, any migrations and Publish; no production mutation occurs here.

## 15. Metrics (North Star, inputs, guardrails; each with source table/event "exists file:line" or "missing")
- North Star is synthetic acceptance of free, accurate, private tools, not prayer count, worship DAU, faith score, streak conversion or Deen page engagement.
- Exists but prohibited target: prayer_location_saved/cleared at src/routes/_tabs.deen.tsx:367,391 and analytics registry:29-30; remove rather than count usage.
- Exists but prohibited target: community prayer aggregate at src/lib/leaderboards.functions.ts:313-340; not a legitimate public metric.
- Exists: authority/date/fetchedAt output at src/lib/prayer-times.functions.ts:27-47; validate with synthetic fixtures and redacted QA artifacts only.
- Proposed: zero prohibited request/event assertions and five-time parity artifact; no production dashboard or analytics event is introduced.
- Guardrails: zero advertising/tracking requests, zero public/nonself worship fields, zero default-location guesses and zero paid gates in tested core flow.
- Infrastructure uptime may be measured without user/account/path/location/worship context; no instrumented Deen-page performance metric is authorized.

## 16. Risks (likelihood × impact, mitigation)
| Risk | Likelihood × impact | Mitigation |
|---|---|---|
| Generic PageView leaks visit despite route events removed | High × High | Root/analytics/direct-write/provider exclusion and cold/SPA network tests |
| On-device claim contradicts server coordinates | High × High | Honest transit disclosure and approved minimized/local architecture before claim |
| Anonymous prayer total rationalized as harmless | High × High | Explicit prohibition of cross-user aggregate/enrichment |
| Quiet fallback chooses wrong city/zone | High × High | No default location, manual selection or unavailable |
| One-minute parity “fix” changes religious policy | Medium × High | Authority/date fixture and owner decision, no arbitrary offset |
| Cloud storage migration deletes or reveals private history | Medium × High | Explicit opt-in/retention design, owner-applied self-only grants, no unrequested purge |

## 17. Open questions / owner decisions (only genuinely open; cite contradiction IDs)
- R1 C11/OL L093: choose canonical prayer authority/zone and any ihtiyati policy; current +1-minute discrepancy remains open until exact comparison.
- Approve whether contained zero-tracking root repairs join 021 or full next 026; privacy target itself is not optional and current privacy PASS is withheld.
- Approve legacy cloud storage transition/retention and explicit optional sync; “never tracked” does not authorize silent deletion of user-requested private records.
- Manual official-zone selection versus current calculated city lookup needs a real supported input/provider contract; absent support must be stated honestly.
- Reminder/background delivery scope needs explicit device/product approval; local constructor tests do not settle it.

## 18. Ledger traceability (every ledger row for this area → FR id or explicit non-goal/deferral with reason)
| Original row / lineage | FR or explicit disposition | PIP phase / evidence |
|---|---|---|
| REQ-DEN-01, master ledger:134 | DEEN-FR-01/02/03/10/11/13; source contradicts zero analytics DONE, no inherited closure | P1/P3/P4 privacy proof |
| REQ-DEN-02, master ledger:135 | DEEN-FR-04..07; C11 exact five-time parity required | P2/P4 |
| REQ-DEN-03, master ledger:136 | DEEN-FR-09; sacred/visual modesty and real content references | P3/P4 |
| REQ-DEN-04, master ledger:137 | DEEN-FR-01/08/09/10/12; counter/duas free, optional saving private | P3/P4 |
| REQ-UUX-01..04, master ledger:156-159 | DEEN-FR-09/14, restrained tokens/375px/Back/AA | P3/P4 |
| REQ-SEO-02, master ledger:178 | DEEN-FR-03 worship ad exclusion, no consent-to-ads prompt here | P1/P4 with PRD 02 |
| OL L093 → specs/006-store-commerce-operations/tasks.md:340 | DEEN-FR-05/06; S-G09 clear cache and widen investigation if drift persists | P2 exact fixture/raw values |
| OL L143 → specs/007-launch-readiness-programme/tasks.md:316 | DEEN-FR-01/04/05/06, CUJ-8 no paywall and unresolved location never another zone | P2/P4 guest/denied path |
| OL L124 → specs/007-launch-readiness-programme/tasks.md:195 | DEEN-FR-09/14 translated visible/accessibility strings | P3/P4 |
| OL L125/L030 → specs/007-launch-readiness-programme/tasks.md:197; specs/004-ilwir-experience-expansion/tasks.md:273 | DEEN-FR-09/14 ar/ur 375px reading/focus/overflow | P4 |
| OL L133 → specs/007-launch-readiness-programme/tasks.md:224 | DEEN-FR-14 light parity, owner scope retained | P3/P4 |
| OL L173 → specs/012-final-release-convergence/tasks.md:327 | DEEN-FR-12 reminder-device handoff to PRD 11; no local-test-as-push claim | P4 external gate |
| FR-016-30..33, specs/016-launch-money-and-growth/spec.md:54-61 | DEEN-FR-09/13 generic public content/FAQ only, no private indexing | P3/P4 |
| PHD5-003 and 021 FR-001/002, spec.md:174-175 | DEEN-FR-14 root provider dependency, no singleton shim | PIP 01 P1; P4 |
| ORL C1/C2, OWNER_REQUEST_LEDGER.md:36-37 | PRD 11 owns companion; DEEN-FR-02/11 prohibit worship observation/enrichment despite companion ask | P1/P3 boundary |
| Constitution V/VII/XIV/XV | DEEN-FR-02/04/09/14 no fabrication, sacred/modesty, AA and honest status | All phases |
- R1 C11 is retained explicitly; R1's broad DONE row is not live evidence, and no recent D5 Deen sweep was found in that research.
- Exactly two Deen-primary frozen OL rows (L093/L143) are mapped plus cross-area obligations; mapping does not alter their null evidence/status.
- Source-discovered privacy contradictions (location events, pixel, aggregate) are additional analysis findings linked to REQ-DEN-01, not invented ledger IDs.

## 19. Sources
- Owner requirements: evidence/store-first/OWNER_REQUIREMENTS_LEDGER.md:130-137; original CUJ/parity tasks named in section 18.
- Original public-content requirements: specs/016-launch-money-and-growth/spec.md:54-61; research/R1-user-evidence.md:577-606,676.
- Source: src/routes/_tabs.deen.tsx:321-402,718-745,904-1022,1074-1410; src/routes/settings.barakah.tsx:126-156.
- Source: src/lib/deen.functions.ts:44-101,142-256; src/integrations/supabase/types.ts:6286-6308,12012-12064.
- Source: src/lib/prayer-canonical.ts:88-149; src/lib/prayer-times.functions.ts:27-47,68-120; src/lib/prayer-canonical.server.ts:12-16,59-109.
- Source: src/components/deen/QiblaCompass.tsx:32-85,111-145; src/components/deen/CommunityPrayerCounter.tsx:12-33; src/lib/leaderboards.functions.ts:313-340.
- Source: src/routes/__root.tsx:78-119,700-734; src/lib/analytics.ts:89-127,195-226; src/lib/analytics-registry.ts:29-30,48-54.
- External research reuse: research/R2-competitive-consumer.md:367-411; product labels in matrix are dated documented evidence, not a new certification.
- [1] Pillars: https://www.thepillarsapp.com/
- [2] Pillars privacy: https://www.thepillarsapp.com/privacy
- [3] Muslim Pro product listing: https://play.google.com/store/apps/details?id=com.bitsmedia.android.muslimpro
- [4] Athan listing: https://play.google.com/store/apps/details?id=com.athan
- [5] Prayer Now listing: https://itunes.apple.com/cn/app/id1081440836
- [6] Tawhid listing: https://apps.apple.com/us/app/tawhid-prayer-quran-athan/id1668618911
