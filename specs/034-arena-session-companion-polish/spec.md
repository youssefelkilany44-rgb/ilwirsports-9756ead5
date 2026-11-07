# Spec 034 — Public Arena and annotated session polish
Status: in implementation. Source: 7 Nov 2026 user-provided scoreboard photos and browser annotations 1–12, Spec 033, AGENTS.md. Do not invent data.

## US1: Public standalone scoreboard
FR-01 Everyone including guests opens ILWIR Arena from the existing Home-page entry only (8 Nov owner override: remove Arena from every primary bottom tab); direct /arena and staff route remain compatible. Standalone state must never write official session records.
FR-02 Preserve timer, seconds/minutes, score, buzzer, game number, editable names/colors; add local goal, foul and red-card event bookkeeping with undo, user-controlled reset and persistence.
FR-03 Portrait/landscape auto-fit on 320/375/493/tablets/desktops. Responsive reflow is mandatory; forced OS rotation is best-effort only if supported. Keep >=44px targets.
FR-04 Offline use after first connected load and offline reload; do not cache private pages. If storage or SW unavailable, explain the limitation.
FR-05 Style inspired by attached scoreboard photos: dark panel, red timer, bright readable team scores, clear period, practical controls, premium restrained transitions and reduced-motion safety.

## US2: Session-linked Arena, host and players
FR-06 Session Arena reads canonical team names, lineup identities, selected players and formation; goals/cards/timing must be authoritative, correctly permissioned and logged. Standalone local state is separate.
FR-07 Host create/edit/cancel, payments/receipt approval, roster, announcements, lock, QR check-in, lineup and Arena events must be tested. Player deep link /join/rsx-9pm-to-11pm through signup/onboarding, seat, free/paid options, leave and waitlist. Admin/staff links retain role checks. Do not mutate real customer money or roster during QA.

## US3: Companion, map, weather and names
FR-08 Match day/Profile/Deen/Store pills reveal working suggested actions after previous chat messages; switching repeatedly preserves history, keyboard and composer.
FR-09 Voice recognition failure shows actionable permission/network/no-speech guidance with typing fallback; no false promise of support.
FR-10 Team badge shows two-letter abbreviation where constrained but full underlying name (e.g. ALA) remains accessible and unchanged. Motion-safe feedback.
FR-11 Nearby mosque pins: verified named coordinates only, readable raised/3D-style CSS markers, directions grounded to those coordinates. Distinguish failure/unavailable from nearest.
FR-12 Rain probability from actual timestamped hourly provider, differentiated journey/arrival versus outdoor session-window; provider unavailable is explicit and percentages are not invented.

## US4: Store exclusively through ILWIR SPORTS MCP
FR-13 The Signal Jersey RM35; The Match Kit RM75; The Complete Player System RM110. ONLY mutate via ilwir_sports connector with preview/confirm/live readback.
FR-14 Free shipping when shipping destination is Malaysia; enforce at checkout not merely on UI. Connector outage blocks updates; never change price via SQL/Lovable/code/browser.

## US5: Host lineup parity, paid QR, MCP reliability (7 Nov regression)
FR-15 On MCP host_create_session, host_plays plus enabled football/futsal lineup requires explicit host_team_index and host_slot_key choices from the actual formation before creation preview; confirmation binds both and post-create readback reports saved/failed honestly. Do not silently select GK or duplicate on partial success.
FR-16 On an existing session the Format editor must show host-selectable team and position for enabled lineup and save via authorized guarded claim. Host seat flag, joined roster, team/position state are separate; never label an unsaved selection as seated. MCP host_seat_myself must offer team and position choices rather than only adding a nameless roster row.
FR-17 host_upload_payment_qr accepts authenticated HTTPS image_url OR direct base64 PNG/JPEG/WebP bytes (max 5 MB), uses local decoded QR pixels and existing strict Malaysia payment-rail checks, private owner-scoped storage, and never echoes image contents. Unsupported TnG personal QR payloads must be reported as unsupported, never falsely validated; no OCR guesses.
FR-18 Diagnose MCP echo failures by transport/auth logs and classify connector failures separately from app tools. Exact store price and shipping changes stay MCP-only and BLOCKED until authenticated tool readbacks succeed.

## US6: Annotated live session polish (8 Nov 2026; browser comments 1–13)
FR-19 (annotations 1, 3, 4, 5, 10) Player profile photos on sessions list/details and 4-3-3 lineup must not appear unexpectedly zoomed/cropped relative to the payment-console avatar for the same player. Reuse the actual uploaded photograph, no fabricated AI face; preserve circular frame, tier/verified badges, mobile and desktop accessibility. Inspect transformed image versus original before changing global image rendering.
FR-20 (annotation 2) A host's valid current/upcoming session must appear in My Sessions (Active and Hosting) regardless of membership-history read failure; no false empty state after a failed grouped query. Historical data remains entitlement-gated; errors have explicit Retry. Preserve account/SSR/hydration guards and no duplicate rows.
FR-21 (annotation 6) Preserve the existing US AQI indicator unchanged. Its explanation is US Air Quality Index and 81 means Moderate; no UI change requested.
FR-22 (annotation 7) Preserve factual Open-Meteo wind speed. Optionally display real current wind_direction_10m as compass arrow/cardinal source direction, only when provider returns validated degrees; premium unobtrusive motion and reduced-motion fallback. Do not invent direction when absent.
FR-23 (annotation 8) Preserve the existing working OSM/Leaflet venue map and its named-verified mosque pins/search fallback. Overpass unavailability never becomes a fictional location; improvements only with reproducible provider evidence.
FR-24 (annotations 9, 10) Add a compact WhatsApp contact affordance adjacent to payment Chat **only if** participant phone disclosure to the host is explicitly authorized and contact consent independently verified. Continue using the platform's external WhatsApp handoff/fallback, E.164 normalization and per-participant host access; do not expose all participant numbers via an unchecked profile lookup or add one-tap unsolicited messaging. Until lawful, leave WhatsApp absent and Chat available. Payment receipts, approvals and moderation remain unchanged.
FR-25 (annotations 11, 12, 13) Make Manage Session navigation, inline editing, communications and sticky Save controls clear and mobile accessible (320/375/493 px), no false unsaved state or accidental data loss, no underlying-scroll bleed; confirm modal focus and contrast. Preserve existing session while users are joining.
FR-26 (cross-cutting) Audit ILWIR SPORTS MCP echo, admin store listing, live product update and shipping functionality by read-only checks first, structured errors and source inspection. No pricing, shipping, money, roster or player status changes without separate valid authorized confirmation and post-write readback. Existing FR-13 and FR-14 remain strictly connector-only.

## US7: Physical-scoreboard-inspired Arena polish, chat avatar and release safety (8 Nov browser annotations 1–12)
FR-27 (chat 1–3) Show a recognizable, well-framed uploaded user photo on group chat bubbles, consistent with the now-correct session list/lineup/header avatars. Preserve tier/verified indicators, never AI-generate personal photographs; compare at 320/375/493/desktop.
FR-28 (payments 4) Host WhatsApp action remains consent/authorization gated by FR-24. Direct phone disclosure requires a separate explicit opt-in by participant to host contact, secure host read, verified E.164 and external handoff. Leave standard Chat as primary fallback until all gates are demonstrably met. Do not borrow platform WhatsApp opt-in.
FR-29 (nav 5) Remove Arena from bottom navigation, keep existing Home entry and public /arena deep link; preserve original seven sections and minimum interactive spacing. No feature deletion or guest auth redirects.
FR-30 (arena 6, 11, 12) Crisp scoreboard control layout and contrast, legible footer game-length controls, compact premium header and unmistakable foreground layer in 320/375/493/landscape. Use physical scoreboard photos as inspiration, not as exact copied artwork. 44px practical touch targets, keyboard focus and reduced-motion.
FR-31 (arena 7) START counts down; while running show PAUSE; PAUSE freezes actual remaining duration (not reset); Resume continues from frozen duration without double-start. Reset deliberately restores selected game length; Next Game clears local scores/events and starts from selected duration. No official session writes.
FR-32 (arena 8–9) Each team has direct foul/red increment and decrement (never below 0) with accessible counts. Generic Undo Last Action also works for scoring and cards; corrections are reversible and local-only with no negative totals or repeated untracked events.
FR-33 (arena 10) Use an existing ILWIR SPORTS brand mark near timer and in compact header, not a fake logo; the mark must never obscure clock or buttons or reduce contrast.
FR-34 (arena 11–12) Premium polish is functional: clock dominates on handheld, teams adjacent where room allows; clear Start/Pause/Resume hierarchy, readable settings; fullscreen/portrait/landscape safe-area and no footer overlap; no over-blurred text or inert controls.
FR-35 (cross-cutting) Preserve A-B-A preview auth storage revision protection against stale broker responses after syncing Lovable bot commits; run focused auth guard, TypeScript, source/regression tests, pre-push guard and live proof after publish. Bot changes may add routes/manifests but cannot silently remove security logic.

Nonfunctional: preserve migrations, HitPay sandbox, Supabase RLS, auth guard, PWA FCM; source tests vs live proof distinct; pre-push-main guard OK; deployed SHA and smoke after publish.
