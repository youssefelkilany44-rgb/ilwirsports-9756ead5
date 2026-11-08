# Spec 034 — Phased tracked tasks
Unchecked tasks stay unchecked without named source and browser evidence.

## A Discovery
- [x] T034-A01 Trace screenshots and routes; confirm staff-gated standalone vs canonical session Arena.
- [x] T034-A02 Research MDN orientation/offline and current Open-Meteo; choose CSS responsive and selective SW cache.
- [x] T034-A03 Check ILWIR SPORTS connector before prices. Echo, product listing and host listing returned internal error: BLOCKED.
- [ ] T034-A04 Complete spec-analyze cross-artifact consistency.
- [x] T034-A05 Trace 8 Nov annotated session photos, My Sessions grouped query, weather provider, payments/phone privacy, Manage Session modal and live-map source to owning files; check risk against constitution.
- [x] T034-A06 Research original-vs-transformed avatar behavior, Open-Meteo wind direction and WhatsApp deep-link transport. Provider availability and consent are separately verified, not inferred from a screenshot.

## B Implementation
- [ ] T034-B01 Public standalone /arena, staff alias and homepage card; Arena removed from bottom nav by 8 Nov owner override, other primary tabs and guards preserved.
- [ ] T034-B02 Photo-inspired auto-fit portrait/landscape score, 44px controls and animation/reduced-motion.
- [ ] T034-B03 Offline Arena route and assets after warmup, offline reload truth, no private-data caching.
- [ ] T034-B04 Local goal/foul/red card tracking and undo, settings persistence; no official result claims.
- [ ] T034-B05 Ask topic actions after any conversation and voice-specific error guidance.
- [ ] T034-B06 Two-letter team pill without deleting full original name.
- [ ] T034-B07 Real named mosque pins with raised markers, directions, fallback.
- [ ] T034-B08 Journey vs outdoor-session rain percentage and provenance.
- [ ] T034-B09 Session Arena canonical team lineup, goal/card/time state and rights.
- [ ] T034-B10 [BLOCKED MCP] Three package prices RM35/RM75/RM110 only through ilwir_sports.
- [ ] T034-B11 [BLOCKED MCP] MY-only free shipping enforced by authoritative checkout.
- [ ] T034-B12 MCP create: explicitly ask host team and slot, bind to confirm token, claim after lineup save, no false created success. Focused 023-MCP lineup tests 51 passed; release integration pending.
- [ ] T034-B13 Host edit Format: enabled lineup shows team/position picker and guarded save; verify host roster presence and live readback.
- [ ] T034-B14 MCP host_seat_myself accepts optional team/position and guides unassigned host; protect idempotence and permissions.
- [ ] T034-B15 MCP QR accepts URL or authenticated image_base64; same strict local QR decode and private storage, no fake merchant. New tests 4/4 passed; real TnG formats unverified.
- [ ] T034-B16 MCP echo auth/transport diagnosis with request logs. Public MCP=401 anonymous and OAuth metadata=200, authenticated connector echo fails internally; root cause unconfirmed.
- [ ] T034-B17 [BLOCKED MCP] Store product prices and Malaysia shipping: retry connector echo, list/read before preview/confirm, never SQL/code fallback.

- [x] T034-B18 LOCAL: compared transformed SmartImage path with untransformed payment avatar; avatar-only Supabase `resize=contain` using square width/height at 1x/2x, original photos untouched. Unit 4/4 + mobile avatar/rings 34/34. Real-user visual comparison at 320/375/493/desktop pending.
- [x] T034-B19 LOCAL: resolve membership tier without discarding active/hosted sessions; unknown tier gives zero History rows and historyUnavailable banner; grouped-query failure has Retry rather than fake empty. Pure negative-control tests 4/4; logged-in production My Sessions proof pending.
- [x] T034-B20 AQI tile untouched; answered US Air Quality Index (81 Moderate) in user response.
- [x] T034-B21 LOCAL: optional Open-Meteo current `wind_direction_10m` (0-360° only), from-cardinal label/arrow, reduced-motion transition; speed and unavailable paths unchanged. Unit 18/18. Live provider response proof pending.
- [x] T034-B22 Existing named-mosque Overpass map toggle and Google fallback verified source; no map provider or marker source edits introduced.
- [ ] T034-B23 [FR-24, owner override 8 Nov] Saved valid profile phone enables one-click host WhatsApp for active joined/attended unblocked player, no separate enable switch or OTP. Preserve current host role, E.164, explicit opt-out, disclosure audit and private Chat fallback. Local implementation/test completed; release E2E still open.
- [x] T034-B24 LOCAL: clearer Back to menu control, 44px min skill selector, mobile full-width Send update with separator, higher-contrast sticky save actions. No editor mutation logic changed. Runtime viewport/keyboard QA pending.
- [ ] T034-B25 [FR-26; MCP BLOCKED] Check admin_list_products/read-only tooling and connector transport; store prices/MY shipping exclusively MCP preview/confirm/live readback. Never alternative edits.

- [x] T034-B26 LOCAL: fast-forward synced four bot commits to 7c6ab3cdb, restored exact good A-B-A auth revision guard from ae2318711. Existing auth suite 10/10 plus source negative control passed; live login proof remains Phase D.
- [x] T034-B27 LOCAL: original seven primary tabs restored, Home Arena link and /arena route unchanged, 44px controls preserved. bottom-nav 9/9 + nav 2/2 + new regression 10/10.
- [x] T034-B28 LOCAL: removed running->false duration reset effect, absolute wall-clock deadline/pause helper, explicit Start/Resume vs Pause, Reset and pause-required duration edits. Focused 034 test passed; end-to-end real browser stopwatch pending C12.
- [x] T034-B29 LOCAL: separate per-team foul/red +/- controls with zero-bound and event history; Undo Last restores one event only in current game. Pure local storage helper and negative tests passed; no official server calls added.
- [x] T034-B30 LOCAL: existing ILWIR asset in compact sticky header and above clock, timer Start/Pause/Resume hierarchy, foreground z-layers, opaque high-contrast footer and 44px duration controls, improved team action buttons. Browser screenshots and actual accessibility checks still C12.
- [x] T034-B31 LOCAL: ChatBubble AvatarTier now renders at 40px rather than 32px with a 44px wrapper, still delegating photo to proven non-cropping PlayerAvatar. Device/avatar comparison still pending.
- [ ] T034-B32 [OWNER OVERRIDE, LOCAL] Saved profile phone (onboarding, join, profile) may be used by current host on demand without extra opt-in, but explicit recorded disable overrides. Host payment lists still exclude phone; E.164 and audit gate remain. Postpublish host-specific browser proof pending.
- [x] T034-B33 Physical scoreboard photo references reviewed; generated a multi-screen ILWIR SPORTS Arena visual concept for design direction only, not as code or a production screenshot.

## C QA and review
- [ ] T034-C01 Focused tests, TypeScript, session-core, orientation and offline Chrome screenshots.
- [ ] T034-C02 Isolated new account deep-link signup and join/leave/paid/free/waitlist/QR.
- [ ] T034-C03 Host creation/payments/lineup/cancel and staff/admin permissions.
- [ ] T034-C04 Spec-converge after code and append gaps. Never claim provider/device proof from local code.
- [ ] T034-C05 Main pre-push guard OK, safe review; record CI status.
- [x] T034-C06 LOCAL EVIDENCE: focused MCP matrix + lineup + base64-QR 72/72; missing-seat and race/partial-create negative controls; full TypeScript exit 0; independent PGlite session-core 39 assertions and session-core Vitest 9/9. Does NOT establish live payment QR / browser / connector reliability.
- [ ] T034-C07 Real logged-in host Format selection on the existing 28-player session, compare roster and lineup after refresh, no unintended change to other players.

- [ ] T034-C08 Negative-control tests: grouped-query failure does not produce fake empty; membership outage exposes zero historical rows; wind missing/bad direction never invented; avatar fallback; WhatsApp lack-of-consent cannot reveal a phone.
- [ ] T034-C09 Runtime browser capture on 320/375/493+desktop of sessions list/My Sessions/session 4-3-3/payment avatar comparison/editor navigation; no user-facing click should change live money, attendance or lineup. Confirm consent gate before WhatsApp.
- [ ] T034-C10 Review A→B→C consistency, tracked-diff and dependency gates; full pre-push guard, CI failure distinction and asset/route fingerprints.

- [x] T034-C11 LOCAL: bot removed revision map and guard; restoration is byte-for-byte from ae2318711 and existing phase-c-hotfix auth suite passed 10/10. Live signed-in login proof remains D.
- [ ] T034-C12 Arena 320/375/493/desktop and landscape screen captures: header, Start→Pause→Resume and corrected timer, fouls/red +/- and undo, footer not dimmed; touch keyboard semantics.
- [ ] T034-C13 Verify 7 bottom tabs and Home Arena entry, direct /arena guest route, no fake auth/redirect, chat avatar current vs raw.
- [ ] T034-C14 Full source review, dependency gate, session-core, TypeScript and pre-push-main-guard, no local production build.

## R — Phase D 8 Nov mobile release-blocker loop
- [ ] R034-01 [P1] At 375x812 production /arena, a real Playwright tap on "Record foul for Team A" timed out because the 330px always-expanded game-length footer overlaid the team card and intercepted pointer events. Screenshot: qa-tools/034-live-screenshots/arena-375x812.png (QA evidence untracked, not staged). Root cause: flex-1 main shrank below intrinsic two-row scoreboard content while footer had z-10. Fix in StandaloneArenaPage.tsx: flex-none intrinsic main grid, compact 44px Settings summary and mobile-collapsed settings panel; preserve full control access, desktop settings and local-only scoreboard. Focused source test must assert no flex-1 main + accessible settings controls; final acceptance ONLY after production Chrome 320/375/493 + landscape confirms no overlap, successful foul/red +/- Undo, Start/Pause/Resume and game-length editing. No server/session data writes.

- [ ] R034-02 [P1] My Sessions Trending->Mine filter reset, host row union and truthful errors; test authenticated host/Active/Hosting and membership-history negative controls.
- [ ] R034-03 [P2] GK Move visible and 44px click target inside pitch; accessible host-only player list opens existing guarded HostMoveSheet, not a direct unsaved move.
- [ ] R034-04 [P2] DEMO payment label explains sample rows; require confirmation to create/remove test records; preserve real payments. Direct host WhatsApp uses saved valid phone by owner override and respects explicit opt-out.
- [ ] R034-05 [P1] Arena responsive no-overlap; offline snapshots when Next Game, revisit older games, 4+ named-team standings, finalize and local archive, bolder purpose quote, readable buzzer, true /play QR. Source/tests and real device evidence required.
- [ ] R034-06 [P1] MCP store: echo, host list and store overview internally fail, three-hour server audit has no rows, unauthenticated /mcp returns normal 401. Diagnose OAuth/connector transport before changing tool contract; design merchant tools with explicit role, preview, audit, idempotency and refund safeguards. Connector-only prices/shipping still blocked.
- [ ] R034-07 [P0 release] Full focused/TypeScript/session-core/guard tests, real 320/375/493/landscape touch screenshots, normal fast-forward Git push, Lovable publish, custom-domain smoke and exact release fingerprint. Do not tick without proof.
- [ ] R034-08 [P1 privacy/release] Host-payment WhatsApp contact flow (owner override 8 Nov): host on-click lookup reads any saved valid profile.phone for active joined/attended player without requiring OTP or a separate enable toggle; explicit player opt-out still denies disclosure. Current host ownership, active session/moderation, E.164, service-only audit, no phone in listings and private Chat fallback remain. Local tests passed; isolated authorized host/player browser handoff and release SHA proof remain open. No automatic WhatsApp sends.


- [x] R034-09 LOCAL implementation: Host Move is now a click on the photo itself, no floating green pill over striker/GK/CB; host-only explanatory hint and guarded HostMoveSheet fallback remain. Existing lineup and host-move Vitest 32/32 passed; final browser 320/375/493 host persona still unverified.
- [x] R034-10 LOCAL implementation: One tap opens editable wa.me after current host/active player checks, valid saved profile phone and audit; missing preference row is allowed and explicit opt-out blocks. Premium join link, five pillars, quote and doa remain; private Chat fallback. No host+player live E2E proof or messages sent.
- [ ] R034-11 [MCP RESTORED; COMMERCE CHANGES PENDING] Owner reconnected OAuth Nov 8. Connected echo, store overview/product detail/list/feed work. Production package prices still RM79/RM119/RM149 and shipping_rates includes international destinations; requested RM35/RM75/RM110 and MY-only/free shipping remain unapplied. Any write needs explicit preview/confirmation/authoritative readback. Do not bypass store authority.
- [x] R034-12 LOCAL code/test: repair invalid inline <span> containing block AvatarTier <div> in the own-player glow; use a real circular inline-grid <div> parent and valid portrait/tick <div> wrapper. Preserve tier ring, status overlay, guarded Move. 97/97 focused pitch/host/join/payment tests passed; verify real own-player DOM geometry after publication before full acceptance.
- [x] R034-13 LIVE partial QA: eight Chrome DevTools Protocol cases for /signup redirect, /login form, guest/QA session, Join -> dua -> picker -> chosen slot, landscape, store CTA and /orders. 8/8 HTTP 200 with zero Runtime exceptions, 500 responses and overflow; never pressed final Confirm. Real account registration, email verification and persisted booking were not performed and remain separate pending test steps.

- [x] R034-14 LOCAL MCP commerce health: new registered staff read-only store_operations_health reports preorder/stock/reservations, package variant price drift, configured shipping regions. Bounded 25-product/1000-variant reads; safe errors, role guard. Unit tests 3/3; not live until publish and connector refresh.
- [x] R034-15 LOCAL browser WebMCP: ProductDetail registers ilwir_store_list_visible_kits and ilwir_store_select_visible_kit on the open public page, gated by page/feature detection, AbortSignal cleanup; no cart/checkout/payment actions. Unit tests 5/5; live browser WebMCP test required.
- [ ] R034-16 COMMERCE NEXT: shipping rates policy changes, inventory adjustments, fulfillment/returns reconciliation must use store authority, preview/confirm, idempotency, staff role and audit. Do not add generic direct SQL or publish high-consequence web tools without approval. See docs/store/agent-commerce-control.md.

## D Deploy and proof
- [ ] T034-D01 Guarded fast-forward push to GitHub main after fetch/merge checks.
- [ ] T034-D02 Lovable connector publish and matching custom-domain git SHA.
- [ ] T034-D03 Postpublish 10x routes and live-smoke, real Chrome persona tests.
- [ ] T034-D04 Final DID/EVIDENCE/FAILED/BLOCKED/NOT DONE table and skill invocations.
- [ ] T034-D05 Verify live host session persists in Active/Hosting, avatars and wind at mobile widths, payments privacy, editor flows and no change to old roster/payments; deployed SHA or exact behavior fingerprint if /version.json unknown.
