# Spec 034 — Public Arena and annotated session polish
Status: in implementation. Source: 7 Nov 2026 user-provided scoreboard photos and browser annotations 1–12, Spec 033, AGENTS.md. Do not invent data.

## US1: Public standalone scoreboard
FR-01 Everyone including guests opens ILWIR Arena from a primary bottom tab and home card; staff route remains compatible. Standalone state must never write official session records.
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

Nonfunctional: preserve migrations, HitPay sandbox, Supabase RLS, auth guard, PWA FCM; source tests vs live proof distinct; pre-push-main guard OK; deployed SHA and smoke after publish.
