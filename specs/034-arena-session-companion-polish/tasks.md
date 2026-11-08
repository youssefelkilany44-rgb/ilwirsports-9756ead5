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

## Phase N: Convergence — 9 November 2026 (SpecKit A → B → C → D)
Historical unchecked tasks above are **not implicitly completed** by this audit. The new ILWIR SPORTS2 connection is a different connector from the failed 8-Nov client; references to the old client failure remain historical. Prior `MY-only` phrasing is superseded by FR-49: Malaysia free today, **keep international regional rates**. This section records newly verified facts, remaining work and independent evidence gates. Appendix is intentionally append-only.

### A — Clarify, reconcile, and enumerate
- [x] N034-A01 [MCP LIVE] ILWIR SPORTS2 connected `echo` succeeded; discovered **160** callable tools including store_operations_health, store_manage_kit_prices and store_manage_shipping_policy. Old 157-tool client-registration blocker is resolved **for ILWIR SPORTS2 only**.
- [x] N034-A02 [MCP LIVE] Owner-authorized `store_manage_kit_prices` preview + confirm applied RM35/75/110 across product base, all three package records and 30 size variants. Audit `c326645a-4696-445e-8ef5-f43f914c905c`; fresh product detail and store_operations_health readback gave exactly ten variants at each price and zero package/variant mismatches. No direct database DML used.
- [x] N034-A03 [MCP LIVE] Owner-authorized shipping preview + confirm set **MY=0 cents with no minimum**. Audit `4c918fc5-3640-458d-aa33-2fd5bb6dae62`; fresh rate list verified BN RM28, ID RM38, INTL RM50, SG RM22 and TH RM35 unchanged. Future amounts are suggestions, **not yet applied**.
- [x] N034-A04 [MCP READ] `store_operations_health` reports 30 variants, zero recorded stock/reserved and preorder=true; `admin_diagnose_product` reports 9 pass, 2 SEO warnings (title and description); merchant feed included 30 items and skipped 3 non-shippable power-ups. These are separate unresolved quality gates, not evidence of successful paid checkout.
- [x] N034-A05 [MCP READ] Authenticated `list_my_upcoming_sessions` lists scheduled Rsx session `747f586b-e6bd-4e3c-bf1d-14faf562b640`; `get_my_session_detail` responds. This confirms read access, **not** joined/left, paid, hosted, or role-specific browser journeys.
- [x] N034-A06 [SPEC] Reconciled FR-13/14/43/44/48 against updated FR-49–56; preserved original requirement history, with latest owner clarification controlling. 160-tool per-item inventory lives in `specs/035-merchant-mcp-audit/157-tool-audit.md` (filename historical); most individual write operations remain untested, not presumed broken.
- [ ] N034-A07 [P1 ANALYZE] Perform evidence-backed cross-artifact /speckit-analyze and /speckit-converge of Spec 034 + 035, resolve stale labels/requirements throughout other referenced specs, and map every remaining FR to a test + deployed verification artifact. Never mark a historical failure as a present failure without re-probing.

### B — Missing/fragile implementation and truthfulness
- [ ] N034-B01 [P0 STORE] Verify actual server-side `calculateCommerceQuote`, cart, customer checkout, pending order and receipt price snapshots use new base/package/variant prices and 5% promotion consistently. Check displayed badge/strikethrough prices and retailer feed against exact final amounts; no silent recomputation of old purchases (Constitution II).
- [ ] N034-B02 [P0 SHIPPING] Real guest Malaysia address: select multiple subtotal bands below RM250, quote delivery RM0 and confirm server payable total (without submitting live payment). Foreign SG/ID/TH/BN/INTL quote each configured rate, refuse unsupported postcode/country pair, and preserve digital-only shipping-free behavior. Do not change the other country rates.
- [ ] N034-B03 [P0 PAYMENT] Verify HitPay sandbox order creation, redirect and webhook signature/idempotency, successful/failing/cancelled/expired order lifecycle on disposable sandbox accounts; validate mode toggle requires live secret probe and stays sandbox unless owner explicitly authorizes live mode. Do not send real-money payment or assert go-live certification without bank/provider evidence. Five Docker-dependent webhook tests remained skipped in prior suite.
- [ ] N034-B04 [P0 DUITNOW] Global DuitNow rail enabled but `duitnow_qr_verified_at` was NULL on prior read. Validate the actual **store merchant** QR and settlement details separately from football-session QR, ensure checkout hides/blocks unverifiable rail or shows truthful fallback, and admin verification is actor/audit gated.
- [ ] N034-B05 [P1 PREORDER] Product has 0 recorded stock and preorder=true. Verify order fulfilment/preorder status, promise/delivery disclosures, oversell safety, appropriate JSON-LD/Google Merchant availability and zero-stock customer messaging across product/cart/checkout.
- [ ] N034-B06 [P1 SEO/PILLARS] Fix SEO title/meta description warnings using product facts; ensure rich result, featured product URL, five ILWIR pillars (Iman, Leadership, Workrate, Ikhlas, Respect), authored FAQ and merchant feed URLs all represent the actual product. No invented stock/material/claims; use read-only diagnosis and preview before publish.
- [ ] N034-B07 [P1 MCP CONTROL] Test each of 160 tool definitions against claimed role, schema, read/write/upload/delete action, input validation, preview/confirm, idempotency, audit, bounds and error transparency. Run **only safe read actions on production**; transactional write tests on isolated seeded DB. Log PASS/FAIL/NOT_TESTED by tool in Spec 035; matrix alone is not proof every handler works.
- [ ] N034-B08 [P1 MCP RELIABILITY] Check 15-minute scheduled availability GitHub workflow actually runs and alerts; separately measure authenticated echo/error ratio, OAuth refresh/expiry and token revocation recovery, manifest drift/cached tool schema after a new release. Avoid false promises of permanent, uninterruptible connections.
- [ ] N034-B09 [P1 STORE CONTENT] Verify controlled URL-import -> inactive draft -> licensed/owned image attachment/primary/reorder/removal -> five-pillar copy/SEO -> permissioned preview/publish -> featured URL. No arbitrary external image copying, automatic publish or SKU/stock fabrication.
- [ ] N034-B10 [P2 MONITOR] Triage `realtimenotifications` CLOSED on /store (historical 46,425 occurrences, last seen 21 Oct) against fresh logs and reproduction before classifying a current incident. Avoid degrading checkout reliability because of stale telemetry.

### C — Test and review omitted or partially proved pathways
- [ ] N034-C01 [P0 SESSION JOIN] Isolated new player signup/Turnstile/email verification, saved phone/gender onboarding, deep-link join and final confirmed paid/free seat, waitlist, leave and rejoin, including phone/profile resume position preservation. Never enroll or charge an actual customer merely for QA.
- [ ] N034-C02 [P1 HOST] Authorized QA host checks session creation host team/slot binding, Format picker, actual saved roster state, visible GK/ST/CB player Move targets and confirmation sheet, paid QR readback and receipt moderation; verify guest/player access denies host powers.
- [ ] N034-C03 [P1 PRIVACY] Authorized host/player browser verifies saved valid phone one-tap WhatsApp draft, active membership, explicit opt-out, blocked player, audit-before-disclosure, no phone leaking through list/MCP and private Chat fallback; **never auto-send** WhatsApp.
- [ ] N034-C04 [P1 LINEUP] On 320/375/493/desktop/landscape, current own-player avatar is a perfect circle with tier ring, visible green check or amber pending overlay, no ghost pill/obscured photo. Host Move tap works for GK and boundary positions; test real login not just static screenshot.
- [ ] N034-C05 [P1 ARENA] Re-run real Chrome touch on 320/375/493/landscape: foul/red +/- and undo, Start/Pause/Resume, Settings/game length button never blocked by footer; offline reload and Next Game local archive/4-team standings and buzzer/QR. Distinguish public standalone local state from official session scores.
- [ ] N034-C06 [P1 MY SESSIONS] Logged-in hosting/Active grouped query, Trending-to-Mine filter reset, membership-history outage Retry and host row union; no fake empty list, no entitlement leak.
- [ ] N034-C07 [P2 VENUE/CHAT] Real wind/rain provider timestamps, named verified mosque pins and Google Maps fallback, indoor/outdoor difference, group chat uploaded avatar vs raw photo, responsive Manage Session communication/focus; no fabricated data or fake map route.
- [ ] N034-C08 [P1 REGRESSION] Code/security review + TypeScript + full role/RLS profile-column check + 39 session-core assertions + payment webhook/database integration; resolve or classify skipped/stale source assertions with evidence. QA account/user data and launch data remain isolated.

### D — Release proof and go/no-go
- [ ] N034-D01 [P0 BROWSER] Custom domain `ilwirsports.app` verified on a **fresh Chrome** session at 320/375/493/desktop and landscape for real cart/checkout + Arena + sessions, with screenshot, tap and Network/Console traces; HTTP 200 alone is insufficient.
- [ ] N034-D02 [P0 RELEASE] Verify GitHub main `e3b8ba288`, Lovable source and **served** build fingerprint independently; repository is ahead of last standalone behavior check if any future change occurs. Preserve bot commits, use protected fast-forward push and explicit Lovable publish only for actual source changes.
- [ ] N034-D03 [P0 MONEY] Explicit separate owner approval before *any* live HitPay payment, store QR verification, refund, payment approval or shipment creation. Until then sandbox/preview and safe read-only production checks only.
- [ ] N034-D04 [P1 CONVERGE] Produce six independent evidence columns: code/tests, database, MCP action/readback, deployed bundle, browser role/device journey, external provider/payment. For each FR-01..56 label PASS/FAIL/BLOCKED/NOT_TESTED, links to evidence and responsible next action.
