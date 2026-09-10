---

## 2026-07-19 10:48 MYT - STORE, CLUBS, AND LEAGUES LOCALIZATION BATCH

- Added a domain translation catalog for shared Storefront, Clubs directory, Leagues discovery, and Create League UI across EN/MS/AR/ID/TR/UR/FR, including interpolation support.
- Migrated the main Storefront, Clubs tab, Leagues index, and New League route away from hard-coded interface copy.
- Added locale parity/non-empty validation and visible development markers for missing non-English keys so untranslated copy cannot fail silently during QA.
- Cleaned touched Storefront and Clubs type debt: typed route links, metadata, countdown payload, and club list rows now pass focused lint with zero errors.
- Evidence: localization/theme/region tests 9/9; full TypeScript clean; production Vite build clean with 5,699 modules; source commits `9a3b13c83` and `adbfa092a`.
- Honest boundary: this is not whole-app translation. ID/TR/UR/FR still inherit English for many domain values and have legacy-key gaps; remaining routes include auth/onboarding, sessions, profile, notifications, settings detail screens, club detail, league console, Store product/cart/checkout/admin interiors, and rare/error states.
- Next implementation gate: finish native ID/TR/UR/FR domain wording, then migrate sessions/profile/settings and enforce a repository-wide untranslated-literal audit before claiming seven-language completion.
name: ilwir-roadmap-state
description: "Where ILWIR Sports is in the 09-FINAL-PLAYBOOK 24-step roadmap as of 2026-06-18 — what's proven, what's next"
metadata: 
  node_type: memory
  type: project
  originSessionId: 81301192-50ae-4260-b4b1-f8c154933d31
---

## 2026-07-19 - STORE IMPORT TRUTH + IDENTITY FIT PASS

- Fixed a parser defect that treated the next `URL Source:` line as a product title when a marketplace reader returned an empty `Title:` field. Shopee login/CAPTCHA shells now produce zero product truth instead of a false partial recovery.
- Login-protected marketplace pages are not bypassed. Fast recovery paths: upload real product photos directly in the import preview, provide an Apify dataset JSON URL, or use another public supplier page. Drafts remain inactive and price/media are required before publication.
- The single-URL preview now accepts multiple real photos and stores them through the existing product-media upload path. This closes the no-image dead end without inventing product data.
- Avatar framing now offers `Fit whole photo` and `Fill the circle`; the saved 512x512 result matches the chosen framing. Tier identity uses one authoritative ring, and the profile display name uses the shared tier-name treatment.
- Shared TanStack dynamic-link callback types were corrected without changing navigation behavior. The Windows Vite MCP wrapper normalizes path separators only on Windows; Lovable/Linux behavior is unchanged.
- Evidence: product-reader regression tests 4/4; focused touched-file lint clean; full TypeScript clean; production Vite build clean. Full repository ESLint still has older `no-explicit-any` debt and is not claimed clean.
- Synced source commits: `7eeedb6fc` and `09c60ad29`; worktree clean and `autopilot_error.txt` absent.

### Next Store chain

1. Deploy the current source and retest the exact Shopee short link in production; it must show an honest blocked/empty result, never a fake title.
2. Upload real photos in the same preview, save the inactive draft, and prove stored media appears identically in phone preview and the public PDP.
3. Complete title, positive verified price, description, variants, stock, shipping, returns, and real identifiers; run the shared publication validator.
4. Publish one real product through explicit confirmation, then prove Google/Meta/TikTok feed inclusion and checkout/payment/receipt/fulfillment end to end.
5. Prove the same draft chain through MCP: link/photo input -> evidence preview -> ILWIR media plan -> approved attachment -> publish preview -> explicit confirmation. Generated images require a real product reference and owned/licensed rights.
6. AliExpress auto-fulfillment remains a later funded-account/LVG/reconciliation decision. Shopee remains affiliate link-out unless an official supported fulfillment path becomes real.

## 2026-07-18 05:25 MYT - Profile Truth + Security Hardening Pass
- Canonical active source remains `C:\Users\joo\Downloads\last soruce codes\ILWIRSPORTS.APP (2) lovable thing` and auto-sync reached `origin/main` during the pass.
- Profile identity: the main profile portrait and shareable Player Card now use the canonical circular `AvatarTier`/`PlayerAvatar` contract with membership ring, level chip, verified state, cover crop, and stable dimensions.
- Progress truth: Personal Motivation now uses the same XP history depth as canonical identity, removing the Level 6 vs Level 9 contradiction. Reputation today-session logic now reads `start_at`, not the nonexistent `starts_at`.
- Activity truth: the heatmap/night/weekend signals count attended sessions, not joins. The fake "Ramadan Warrior" proxy based on any 5-7 PM activity was removed.
- Reward truth: player-card share XP now reports failure when `award_xp` fails; the Player Card labels the MVP-backed metric as MVPs, not wins.
- Guidance: the visible OVR control opens its real breakdown; the lower CTA scrolls to and opens it. Reminder Companion is labelled `In-app` until an outside-push reminder delivery path exists. `RM OFF` is debug-only.
- Security migration `20260718033000_profile_and_analytics_security_hardening.sql`: restores public-profile column whitelists; moves self phone/gender reads behind `get_my_profile_sensitive_fields()`; prevents client-set phone verification; removes direct analytics INSERT policies; pins reported function search paths.
- Dependency: `websocket-driver` is overridden to patched `0.7.5` in npm + Bun lockfiles. Production audit has no critical advisory; remaining high/moderate advisories require coordinated TanStack/Cloudflare upgrades, not a blind forced update.
- Evidence: full TypeScript passed twice; profile/security suite 53 passed + 1 intentional skip; RLS/backend suite 15/15 passed; database-access audit command completed but live DB verification was unavailable because no database connection environment was loaded.
- Deploy proof still required: confirm the migration applied in Supabase/Lovable, rerun the Lovable security scanner, and perform authenticated 320/372/390 px visual QA on `/profile`.
- Next product chain: Store feed truth -> Agentic Import draft proof -> product media/variants -> storefront preview -> publish validator -> channel feed recheck. Play install polish and Clubs/Compete/Tournaments follow after Store truth is closed.

## 2026-07-18 Home Reliability Pass (verified and synchronized)
- Canonical active source: `C:\Users\joo\Downloads\last soruce codes\ILWIRSPORTS.APP (2) lovable thing`.
- Push fixed at the source: guests no longer see registration UI; auth is confirmed before refresh; the duplicate six-attempt UI loop is gone; Firebase Messaging is the sole root-scope service worker; stale Arena root workers unregister.
- Location fixed at the source: cached coordinates remain usable, a 2.5-second UX deadline falls back to the real regional/full session feed, and a slower precise GPS fix may replace it later. No permanent "Finding" card.
- Mobile copy fixed: Personal Motivation and verification journey sentences no longer truncate.
- Floating controls fixed: Playbook sits bottom-left and Ask ILWIR bottom-right; legacy Playbook completion migrates into the signed-in user ledger.
- Evidence: full TypeScript compile passed; focused lint has zero errors; 57 focused tests passed and 1 skipped; git `main` and `origin/main` verified `0 / 0`.
- Push remains deploy-gated: prove real delivery on installed Android PWA, installed iOS Home Screen app, desktop Chrome/Edge, and an admin campaign before calling it 100% cross-device.
- Commercial policy: use a separately labelled, admin-managed `Partner Spotlight`; never disguise advertising as personal `For you` motivation.
- Next chain: Store production truth (feed inclusion/skips -> URL/photo import -> media/variants -> draft preview -> publish validation) -> Play install/performance -> Clubs/Compete/Tournaments integrity and premium locks.

# ILWIR Sports — roadmap position (2026-06-18)

## 2026-07-18 11:05 MYT - STORE IMPORT PREVIEW + LIVE FEED TRUTH

- AdSense is externally `Review requested / Getting ready`; ownership is verified. Do not disturb the review or claim approval. The ads.txt dashboard may lag the public file.
- Added Yandex verification file `yandex_281a259ff2e273e1.html`; verification remains deployment-gated.
- Post-sync production proof still served the app shell at the Yandex path, confirming that source sync is not yet a production deploy. Do not click Yandex Verify yet.
- Corrected the earlier feed claim with fresh production evidence: Google, Meta, and TikTok feed endpoints are HTTP-healthy but currently emit zero product rows. Current source contains the inclusion fix and catalog-truth fields; production deployment/reproof remains required.
- Single-URL Agentic Import no longer saves immediately. It now builds an editable preview with title, description, price/currency, product type, GTIN, MPN, source brand, source URL, and removable real images before an explicit draft-only save.
- Import honesty locks: bot-block warnings are visible; missing price/media is visible; variants are never fabricated; `is_active=false`; no auto-publish or fulfillment changes.
- Evidence: full TypeScript clean and focused Store feed tests 6/6. Full legacy product-editor lint still has pre-existing `no-explicit-any` debt and is not claimed clean.
- Next: deploy -> production feed body proof -> one real import proof -> real media/variants/shipping/returns -> publish validator -> phone preview -> publish one product -> platform catalog validation.

The canonical roadmap is `C:\Users\joo\Downloads\New folder\ILWIR-AUDIT\09-FINAL-PLAYBOOK.md` (24 steps across 8 stages, supersedes earlier docs).

## Proven and closed

- **Foundation (Stages 1–3):** RLS healed; checkout (HitPay + DuitNow) + reward-code bridge; XP system + curve retune; missions/streaks/badges/leaderboards.
- **Stage 5 Membership** — lifecycle E2E proven 2026-06-17: receipt email idempotent (real `messageId`), T-3 reminder latched, ended-state banner, reactivate flow; tier identity "Forged Ascension" (see [[ilwir-tier-forged-ascension]]) centralized + applied everywhere; Playbook completion is per-user permanent (survives membership reset/re-subscribe).
- **Chats + notifications** — unread fixes proven: GREATEST(last_read_at, my_last_message_at) cutoff for self-sent, `kind='system'` excluded from unread; notification bell refetches on focus/visibility/route change; session_chat_reads in supabase_realtime; staff `/notifications` query scoped to `user_id = me`; sender-name display_name not handle.
- **Stage 4 Store Step 9 (luxury storefront)** — shipped (sample seed, public stays flag-locked, admin preview renders). Steps 10–12b not done yet.
- **Stage 7 Step 17 (Clubs)** — closed 2026-06-18 with LIVE 2-account E2E proof: A creates paid plan → B joins via DuitNow + ref → A approves → active member + roster sync → renewal latch (function return 1 then 0, notification row, restored). 7-day pre-expiry cron scheduled at 03:15 UTC. Sport+city filters + Competitions/About tabs added.

## Built since (2026-06-18 → 06-21)
- **Step 18 Tournaments** — done: paid registration (both rails), organizer console, round-robin standings, matches-as-sessions, club linkage, RLS; live 2-account E2E proven.
- **Step 19 Team League** — done: DB+server fns+UI+perks+5 UI gaps; standings trigger; HitPay register; FEATURED chip; rank-up CompletionScene.
- **Step 19v2 Flex Individual League (tennis/padel/pickleball/badminton/TT) — FEATURE COMPLETE:**
  - B1 (DB: 7 tables, Glicko-1 trigger, Honours/Kotam-weighted standings, anti-grind cap singles=2/doubles=4) — proven.
  - B2 (13 server fns + Glicko TS + cron + notifications) — full lifecycle proven (join→propose→attend→report→confirm→auto-confirm→dispute→closeSeason→tournament).
  - B3 (UI: FlexLeagueShell 5 tabs, propose+match detail, 3-step join w/ conduct gate, /u/$handle/flex, /compete hub + Home card) — built + screenshotted.
  - B4 (celebrations CompletionScene, activity feed + share-to-story, organizer Disputes tab, playoffs bracket) — code-complete (live screenshots are deploy-env, parked).
  - Money: HitPay DROP-IN renders IN-APP (no redirect); order→payment→webhook→flex_players active proven; payment hardening done (idempotency table+vitest 3/3, failure/abandon states, sweeper cron). Live row-dump = post-deploy only (HITPAY_SALT deploy-only).
- **Admin "Mission Control" Phase 1** — /admin hub + /admin/leagues (create league, set season ENTRY PRICE via existing entry_fee_cents, divisions, close→playoff) built. Kotam→**Honours** UI rebrand done. Confirmed reuse of existing `leagues.format` + `entry_fee_cents` (no dup columns). Old /admin kept at /admin/legacy. Test-data clean = dry-run approved (confirm executed).

## Built in session 2026-06-25 (this session)
- Premium home visual pass: aurora hero, Islamic star geometry, stat tiles glassmorphism, 5-pillars footer, SponsorDock, SEO JSON-LD
- Store drops feature flag (`home_store_drops`) + admin toggle at /admin/features
- Tournament duplicate card deleted from home page
- HomeCompeteCard → arena entry redesign (Leagues·Tournaments·Ladder)
- Compete tab → bento hub with personal "Your Next Match" / "Your Division" cards + getMyCompeteSnapshot server fn
- Stat tiles → global all-time counts (sessions_total all-time, clubs global, mvps global) + guidance copy + social proof
- Tier badge fix on /u/$handle (display_tier), clubs tab SQL flag, "communities"→"clubs" x5, BackButton x7 routes, admin league sport dropdown, blog sticky back header
- QR Trust Gate prompt written (awaiting Lovable execution) — see below

## QR Trust Gate — status: ✅ SHIPPED FULL-STACK 2026-06-25 (5 successive prompts, all green)
**Core (Prompt 1):**
- Migration 20260624230639_*.sql: qr_token + side_a_scanned_at + side_b_scanned_at + unique partial index
- acceptFlexMatch: crypto.randomUUID() token at accept (line 547)
- scanFlexMatchQR server fn (line 1136): per-side scan + auto-flip to attended + notify both
- flexmatch.$leagueId.$matchId.tsx: SELECT widened, QR trust section rendered for status='accepted'
- /match/$matchId/verify route: sign-in guard, success/already-done/error states, 5-pillars footer
- Uses existing qrcode package (NOT qrcode.react — Lovable chose fewer deps)

**Polish (Prompt 2 — live polling & deeplinks):**
- Realtime subscription + 3s conditional polling (only while accepted & not both-scanned) on both routes
- Strict score gate: ReportScoreCard requires attended && side_a_scanned_at && side_b_scanned_at
- Verify route auto-fires scanFlexMatchQR on mount (deep-link = zero-tap verify)
- Inline recovery cards for every error code + "Try again"/"Back to Compete" escape
- Motion-safe pulse on waiting chips, "Verified" overlay, motion-reduce fallbacks

**Hardening (Prompt 3 — audit trail & expiry):**
- qr_token_expires_at column, 24h TTL set in acceptFlexMatch; throws qr_token_expired past TTL
- Verify route shows amber recovery card for expired ("Ask opponent to re-accept")
- flex_match_scan_audit table (match_id, user_id, side, outcome, ip_address, user_agent, created_at) + RLS for own rows
- Every scan outcome audited: match_not_found, match_not_ready, invalid_qr_token, qr_token_expired, not_participant, already_scanned, scan_recorded, update_error
- A11y full: <main aria-labelledby>, role="status" aria-live="polite", role="alert", focus-visible:ring-2 ring-emerald-glow, aria-hidden on deco icons

**Abuse + admin (Prompt 4):**
- Rate limit in scanFlexMatchQR: ≥5 invalid_qr_token in 10min → {code:"rate_limited", retry_after_seconds}
- Cooldown UI in verify route: live countdown card, auto-scan suppressed during cooldown
- /match/$matchId/scan-audit participant viewer + listMyFlexMatchScanAudit server fn (deep-link under Attendance)
- /admin/flex-disputes/$matchId admin route + getFlexMatchDisputeTimeline (both sides, IP, user_agent, profile)

**Final polish (Prompt 5):**
- CSV export + outcome/sort filters on participant scan-audit
- Search + side/outcome filters + pagination on admin dispute timeline
- Help modal on verify page: surfaces failure reason + retry_after_seconds + next steps

All 5 prompts: bunx tsgo --noEmit clean. ZERO follow-ups needed.

## Queued (priority order, user-confirmed)
1. **Phase 2 — public UI premium + mobile polish** (user's explicit "then polish"; they were frustrated the flex tabs overflow + not premium). All flex/compete/league screens → obsidian/emerald/gold, mobile-fit, energetic micro-motion (reduced-motion safe), AvatarTier everywhere, teaching empty-states. PUBLIC only — admin stays functional/plain.
2. ~~Persist flex activity-feed reactions to DB~~ — **ALREADY DONE** (verified 2026-06-25). `flex_feed_reactions` table exists (migration 20260620180037, RLS + indexes), FlexActivityFeed.tsx reads/writes it, realtime subscription wired for cross-user live updates. Only the stale docstring at top of FlexActivityFeed.tsx still claims localStorage — cosmetic only.
3. **Admin Mission Control Phase 2** (unified-everything): /admin/{users,sessions,venues,payments(+refund),reports,feature-flags,emails,audit} + **Organizer Approvals** + **Commission/Payouts** sections (the third-party-league money model — 5–10% cut).
4. **Deploy-env verification batch** (post-deploy): HitPay replay row-dump + Batch-4 live screenshots (takeover/feed/playoffs) + add division-promotion/season-champion takeovers.
5. **Store Steps 10–12b** · **Performance Leaderboard** (running/cycling) · growth/AI/weather (trial, Founding-100, gift memberships; AI-1; WX-1).

## 2026-07-08 Current Chain Update
- Venue Prompt B is closed per Lovable reply: nested venue picker z-scale, Leaflet active-map freeze exception, focus/a11y audit helpers, and live announcements are shipped as presentation-only changes.
- Store channel feeds, Store Brain, and Power-Ups are closed per Lovable replies. Power-Ups = paid-order XP boosts, live banner/profile/admin, no `award_xp` edits. Current store chain shifts to **post-pass verification + product setup**.
- Admin store mobile/phone-preview comfort pass is closed per Lovable replies, but founder screenshot QA shows the next store pass must focus on the **customer product page + product builder + feed/import readiness**: fix cramped mobile product sections, replace raw homepage JSON editing with friendly structured section controls, verify product imports fetch images/copy/prices, and make production catalog feeds use/communicate canonical `https://ilwirsports.app` while explaining and resolving skipped products.
- MCP server is live at `/mcp` with OAuth via Supabase and initial signed-in-user tools (`echo`, `get_my_profile`, `list_my_upcoming_sessions`) per Lovable reply. Founder now wants the next MCP phase to become an ILWIR "control tower" for user/admin operations, store/product/page-builder, diagnostics/error resolver, marketing/video/Canva workflows, and premium 5-pillar content generation. Guardrail: build MCP in permission tiers with read-only first, write/resolve tools gated by role + confirmation + dry-run + audit log; never expose one broad admin god-tool.
- Ask ILWIR user tools are shipping as player-first MCP: profile/session/session-brief/join-leave-confirmation/checklist/progress/competitions/clubs/orders/QR status. Next user-experience layer requested: an in-app **Ask ILWIR Companion** that is contextual per page, multilingual, text-first with optional voice/talking-avatar mode, premium but non-intrusive. Placement principle: do not clutter every screen; use a small floating "Ask" pill on high-value pages plus contextual cards in empty/error/onboarding states. Voice/avatar must be opt-in, reduced-motion/accessibility safe, and never block core flows.
- Lovable shipped Ask ILWIR companion + shared action registry + `/ask-ilwir/connect`: floating pill mounted in AppShell, route guards for admin/auth/onboarding/checkout/arena/QR/scan, SSR/hydration guards, native speech input/output with text fallback, unified `run_ask_action` MCP wrapper, `runAskActionFn` server action bridge, reduced-motion voice behavior, and premium connect page for ChatGPT/Claude with live connection status listeners. Current founder-visible follow-up: fix remaining hydration console warning on `/`, expose clear user access paths to `/ask-ilwir/connect`, add feature flags for companion/connect/voice/walkthrough, and make entry UI feel ILWIR-luxury without clutter.
- Founder priority added 2026-07-10: **notification + MCP ops control pass**. Source already has FCM web/PWA stack (`fcm.ts`, `fcm.server.ts`, `fcm.functions.ts`), `notify.server`, admin notification monitoring/test/campaign routes, session manage push+branded email broadcasts, and participant moderation/audit paths. Anas Tawfiq case showed Android PWA FCM registration failures (`AbortError`, `PushManager failed: no active Service Worker`) so next pass should harden service-worker readiness before `getToken`, add notification health/self-heal, store promo notification preferences/topics/campaigns, MCP admin/host notification tools, and precise session ops tools (cancel, player note, remove/block player, notify affected users) with confirm/audit/dry-run.
- Home card host/location clarity, player prayer + nearest mosque, host-count validation, F1 mosque map layer, F2/F3 Qibla + prayer-aware sessions, and F4 Golden Week are closed per Lovable replies. Current queue should move to post-pass verification, admin mobile/phone-preview comfort, or the next founder-priority slice.
- Current content chain: Canva Golden Session candidates regenerated with the modest kit/knees-covered lock; founder needs to pick the preferred candidate before converting/exporting.

## Design docs

- **10-COMPETITION-SYSTEM.md / ILWIR-Competition-System.pdf** (written 2026-06-18, in ILWIR-AUDIT) — the canonical plain-language reference for leagues/tournaments/ratings: the 3 formats (Team / Flex Ladder / Performance Leaderboard), Tier≠Division untangle, the auto-registration model, per-sport→format map, full Kotam-based Flex spec (divisions E/A/B/C/V, scoring, Glicko, QR trust, winner-reports+48h), conduct + tier perks + access layer. Build new PDFs with `make_pdf_competition.py` (a reusable variant of make_pdf.py — change the file list + output name + header).
- **11-COMPETITION-EXPLAINED-AND-PROMO-KIT** + **12-PROMO-PRE-LAUNCH** + **13-PROMO-POST-LAUNCH** (.md in ILWIR-AUDIT) — plain-language explainers + the content vaults. 12 = pre-launch hype/movement videos+posts; 13 = post-launch feature-by-feature (all 7 tabs: sessions, QR/XP, golden session/week, levels/rewards, streaks/leaderboards, player card, tiers, Barakah, clubs, leagues+ladder, tournaments, store/power-ups, deen, AI companion). Both follow the user's Seedance 2.0 template (`ILWIR_AI_CONTENT_TEMPLATES.md`): YAML + scene breakdown + Seedance prompt <480 chars + WhatsApp/IG/YouTube captions. Build PDFs via `make_pdf_promo.py`.
- **CONTENT RULES (from user's template):** brand-lock Obsidian/Emerald/Gold, 5 pillars, "No Ego. Just ILWIR.", short sentences, no corporate speak, respect the Deen, WhatsApp is the ONLY caption with raw URLs. Seedance prompts must include: Muslim athlete, black+gold kit, emerald lighting, wet/dark environment, <480 chars. Real links: IG ilwirsports + WhatsApp invite + ilwirsports.app + /play.
- **UI COPY RULE:** never show "Kotam" to users (competitor name). League points are branded **"Honours"** (singular "Honour"); scoring system = **"ILWIR Honours scoring"**; standings = **"Honours Board"**. Chosen 2026-06-18 after research (premium + earned + on-brand for No-Ego/Respect, beats "ILWIR Points"/"Crowns"/"Merit"). e.g. "Win = 3 Honours · +1 Honour per set". Numbers/rules unchanged, label only.
- **DECISION (2026-06-18):** Performance Leaderboard (running/cycling/athletics — log distance/time, ranked, no opponent) is the 3rd league format — deferred to AFTER the Flex Ladder ships. Outlined in §9 of the doc.
- **DECISION (2026-06-18) — Organizer model:** a league organizer = whoever creates the league. Allowed = ILWIR (admin) + Clubs + **approved community leaders** (apply → admin approves; gate via `profiles.can_organize` or an applications table). Entry fee goes to the organizer; ILWIR earns from memberships.
- **DECISION (2026-06-18) — Platform commission:** ILWIR takes a **5–10% cut** of THIRD-PARTY (club/community-leader) organizer entry fees only. Not applicable to ILWIR's own platform leagues (ILWIR keeps 100%). Deferred until third-party paid leagues are built.
- **DECISION (2026-06-18) — RAIL RESOLVED:** ILWIR platform leagues use **HitPay ONLY** for entry fees. HitPay has **DuitNow QR built in** (+ card/FPX/e-wallets), so no separate manual-DuitNow rail is needed for platform leagues — it's automatic, ILWIR collects, instant confirm, no admin approval, no split. The existing **manual receipt-upload + admin-approve rail** (`payments-flow.functions.ts` submitReceipt→decidePayment, hash-dedup + OCR) is kept ONLY for club/community-leader leagues where the organizer collects to their own account. Build flex/league entry on HitPay; don't wire the manual rail for platform leagues.

## Operational facts to reuse

- **2-account E2E pattern (proven, reusable):** disable Supabase Auth email confirmation at turn start → run flow → re-enable AND read-back `mailer_autoconfirm: False` before turn end. Always include the read-back as the safety guard.
- **Lovable "honest gap" pattern:** when sandbox is SELECT-only, the function-return + ephemeral-insert path is acceptable for cron/notification latch proofs (e.g. Step 17 renewal). Real flow + real RLS for user-facing UI.
- **Notifications pipeline subtlety:** the club renewal cron writes to `public.notifications`, not `notification_history`. Whether the user-facing inbox + bell consume both needs verification per feature — added as Step 18's gatekeeper item G.

## PRE-LAUNCH PAYMENT HARDENING (deferred — do before going live, NOT now)
Money path is functionally proven (2026-06-20): HitPay drop-in renders IN-APP (no redirect, URL stays localhost), order+payment rows create, webhook→orders=paid+flex_players active proven (HMAC POST). The 422-on-every-checkout bug (hard-coded payment_methods[]) was found + fixed. Remaining items, all pre-launch:
1. **Live row-dump verification** — DONE AT CODE+UNIT LEVEL (idempotency vitest 3/3; chain proven via earlier HMAC POST). Final live dump is deploy-only (HITPAY_SALT exists only in deployed env). Post-deploy: from an admin session call `replayHitpayCompletedWebhook({ orderId })` (built, in src/lib/hitpay-replay.functions.ts) against a seeded paid order → dump orders=paid/payments=succeeded/flex_players=active/payment_audit_logs=flex_entry_confirmed/hitpay_webhook_events=1, fire again → "duplicate ignored". See docs/hitpay-deploy-checklist.md. DO NOT loop on this pre-deploy.
2. **Webhook idempotency** — `hitpay_webhook_events` table (payment_request_id+event_type unique), short-circuit duplicates before DB writes (HitPay retries → prevents double-activation). 30-min, do before real money.
3. **Failure UX + pending-order sweeper** — SDK load fail → retry; iframe error → mark order failed; user-close → abandoned; 10-min cron sweeps stale 'pending'.
4. **Membership embed parity** — currently redirect + SecureCheckoutHandoff overlay (650ms dwell, shipped). Full in-app needs HitPay card-tokenization (PCI scope) — deferred; overlay is the launch-acceptable answer.
5. **Receipt/confirmation screen** + **/admin/payments console** (orders+payments+webhook events, replay, refund stub).
6. **Refund + payout ledger** (refunds table + payouts view) — for paid-league organizer reconciliation + the 5–10% commission.

## 2026-07-10 Ask ILWIR / Identity Verification Update
- Live Lovable project: `30f83fcd-12f5-4c50-9ee3-df47d5332543`; observed commit `cc8e05beb5e95d81cd5e585148d0fb2a3f84ffae`. This is newer than the July 5 local export.
- Current manifest: 54 tools, including 22 player-facing tools/actions. Companion, connect page, notification expansion, avatar/profile polish, and MCP telemetry/control are source-shipped but not yet production-E2E-proven.
- P0 phone: replace loose 8-15 digit validation with country-aware libphonenumber. `+6017924` must be incomplete/invalid; `+60179242617` must normalize and store exactly.
- P0 avatar: reset crop state for every file, make previews match real surfaces, treat saved crop as final, and propagate membership tier/rings globally.
- P0 companion: wire the in-app sheet to authenticated shared actions instead of repeated canned guidance; curate voice choices per language; separate collapse, session-hide, and audio preference.
- P0 workflow truth: unify both join paths through canonical capacity/payment/gender/lock checks; build or remove the unimplemented walkthrough route.
- P0 provider proof: run real ChatGPT and Claude flows for find -> brief -> preview/confirm join -> QR status -> notifications; show honest plan/setup requirements.
- P1: durable Settings/Profile connection entry, feature flags, MCP output schemas, per-user/tool limits, and sanitized errors.

## 2026-07-18 07:10 MYT - SECURITY, SEO TRUTH, AND STORE FEED HEAD

- Pulled Lovable security commit `b79fd41de`: cron bearer auth, public-profile PII column restrictions plus owner-only sensitive RPC, analytics INSERT policy removal, pinned function search paths, and Firebase `12.16.0`.
- SEO implementation pushed in `57496f3ee`: real venue sitemap, `/store` in page sitemap, authenticated `/profile` and `/deen` marked `noindex`, validated `CollectionPage`, server-backed venue canonical/Open Graph/Twitter metadata, and real `LocalBusiness` plus breadcrumb JSON-LD.
- Verification: full TypeScript clean; focused SEO suite `17/17`. Profile/deen remain crawlable because Google must read `noindex`; they are excluded from sitemap rather than blocked in robots.txt.
- Honest deployment state at check time: GitHub/Lovable had the code, but production still served the previous sitemap. Recheck production before claiming the SEO pass live or requesting recrawl.
- Store channel-feed GET truth is live and emits real active products for Google, Meta, and TikTok with canonical `https://ilwirsports.app/product/<slug>` links.
- Root cause of blank admin ETag/Last-generated: feed routes had no explicit HEAD handler, so HEAD fell through to app HTML. Fixed all three routes in `fbadaf1da` with correct content type, ETag, Last-Modified, cache headers, conditional 304, and null body; TypeScript clean and focused tests `3/3`.
- Store quality gaps remain honest: incomplete product taxonomy/category/MPN, generic imagery, mechanical variant titles, and no production proof yet for the full photo/link -> branded draft -> review -> publish agentic workflow.
- Next store chain: production HEAD proof -> catalog enrichment diagnostics -> Agentic Import end-to-end proof -> media/variant editor -> draft preview/publish validator -> revalidate all three public feeds.
- Catalog-truth milestone pushed across commits `621e51242`, `b6264a795`, and `25b4e5e6f`: explicit product taxonomy/apparel metadata, per-variant GTIN/MPN columns, import extraction, Google/Meta/TikTok mapping, and variant-aware feed validation.
- Corrected a policy bug: internal SKU is no longer exported as MPN, and `identifier_exists=false` is emitted only after explicit admin confirmation. No identifier is guessed.
- Corrected a validator bug: variant title/price/availability are no longer compared incorrectly with the base product; every variant row is audited.
- Evidence: full TypeScript clean; focused Store feed tests `6/6`; new test file lint clean; Git branch clean at `25b4e5e6f`. Full legacy-file ESLint still has a pre-existing `no-explicit-any` backlog and is not claimed clean.

## 2026-07-18 13:05 MYT - STORE IMPORT + SHARED PDP MILESTONE

- Shipped a shared preview/live Store product presentation pass: cleaned imported titles, structured product intelligence, mobile-safe five-pillar cards, honest `Price pending`, and disabled purchase when price is not real.
- Hardened URL import with manual redirect validation at every hop and capped redirects. Added an honest zero-cost public reader fallback before the existing dataset/manual path; no login, CAPTCHA, paywall, or marketplace access-control bypass.
- Corrected error semantics: public DNS/timeouts and marketplace blocks no longer masquerade as private/internal SSRF failures.
- Removed the protected admin shell from public admin-auth routes and suppressed only expected login 401 diagnostics plus diagnostics-recursion requests. Genuine backend/RLS failures remain visible.
- Evidence: TypeScript clean; focused parser lint clean; Store parser/catalog/feed tests 9/9; 389px admin-login QA passed with no sidebar, no visible backend-error overlay, and no horizontal overflow. Production Store visual QA is still required because local preview lacks `SUPABASE_SERVICE_ROLE_KEY`.
- Source is synced to `origin/main` through commits `91c740ce1`, `0d282dcc9`, and `28baf8aea`.
- Next Store chain: authenticated production PDP QA -> deployed AliExpress/Shopee import proof -> media/variant editor -> draft publish validator/SEO -> feed inclusion -> real checkout/payment/receipt/fulfillment proof.

## 2026-07-18 15:00 MYT - AGENTIC IMPORT RELIABILITY + MCP MEDIA PLAN

- Provider-aware marketplace URL normalization, staged import diagnostics, reader recovery, and honest manual/Apify recovery are source-shipped.
- Real AliExpress public-reader response proved title + media availability; parser now rejects marketplace chrome and prioritizes high-resolution product images.
- Admin notification bell is a real `/admin/notifications` link with no invented unread indicator.
- Admin MCP gained a draft-only, rights-aware ILWIR SPORTS product media planner with five-pillar tone, truth locks, approval gate, and knees-covered athlete modesty lock.
- Full TypeScript clean; focused tests 7/7 including CAPTCHA rejection; source synced through `a549d497a`.
- Honest next gate: wait for Lovable deployment, then run the same AliExpress URL in production and verify stage report, editable draft, stored product image, mobile preview, publish validator, feed inclusion, and real checkout proof in that order.

## 2026-07-18 15:30 MYT - MCP PRODUCT MEDIA ATTACHMENT

- Shipped the confirmation-gated bridge from ChatGPT/generated public image URL to an inactive ILWIR product draft.
- Rights, live-product, duplicate, audit, and rollback guards are enforced. No auto-publish exists.
- Focused touched-file lint clean; full TypeScript clean; commits `8e18457b5` + `248b9a95e` synced to `origin/main`.
- Next Store gate remains deployed production proof: import -> edit -> attach approved media -> phone preview -> publish validator -> channel feeds -> checkout/payment/receipt/fulfillment.

## 2026-07-18 16:05 MYT - SERVER CATALOG TRUTH + MCP PUBLISH CONFIRMATION

- Store publication is now server-authoritative. A product cannot be active without a real title/slug, 40+ character description, positive verified price, stored media/poster, valid GTIN when supplied, and required apparel fields.
- New products default inactive. ChatGPT/MCP publication is preview -> explicit confirmation -> audited activation; audit failure rolls activation back.
- Canonical five-pillar drift in the legacy MCP content publisher was corrected.
- Proof: TypeScript clean; focused lint clean; Store truth/import/copy tests 9/9; source commit `bbf97c40c`.
- Honest remaining chain: Lovable application deployment -> authenticated production URL import proof -> attach approved media -> phone preview -> explicit MCP/admin publish -> Google/Meta/TikTok inclusion -> checkout/payment/receipt/fulfillment proof.

## 2026-07-18 16:38 MYT - MCP SUPPLIER URL IMPORT COMPLETE IN SOURCE

- MCP now has a guarded `import_product_url_as_draft` entrypoint using the same extraction core as the Store admin UI.
- The complete source chain is supplier URL preview -> explicit draft confirmation -> truth edit -> rights-aware media plan/attachment -> phone preview -> explicit publish confirmation -> channel feeds.
- MCP manifest corrected from 54 to 58 tools so all four Store agent tools are discoverable.
- Verification: focused MCP lint clean, Store tests 9/9, full TypeScript clean.
- Honest next gate: Lovable application deployment, then one authenticated production proof through import, stored media, publish validator, feed inclusion, checkout, payment, receipt, and fulfillment. No marketplace access-control bypass and no AliExpress auto-fulfillment claim.

## Honest known gaps not yet closed

## 2026-07-19 08:45 MYT - STORE MEDIA CONTROL + IDENTITY/REGION CORRECTIONS

- Store ProductDialog now exposes direct upload for owned/licensed media when a marketplace blocks image recovery.
- Incomplete imports may be saved as inactive drafts with title + slug. Publication still requires verified positive price, 40+ character description, stored media, and complete FAQ.
- Region inference is timezone-first: `Asia/Kuala_Lumpur` and `Asia/Kuching` resolve to Malaysia even when browser language is `en-US`.
- Locale changes apply `html.lang` and `html.dir` atomically before state propagation, reducing RTL/LTR inversion.
- Player Card ring, name, and frame now use the real membership tier instead of silently falling back to Free.
- Existing over-cropped avatar pixels cannot be reconstructed. Re-upload the original with Fit to restore the full composition.
- Evidence: region tests 3/3; avatar/profile tests 10/10; TypeScript clean; production Vite build clean (5,698 modules). Synced through `34d70a6ae`.
- Production gate: Lovable deployment, then prove upload -> inactive draft -> phone preview -> publish truth gate -> feed inclusion, plus profile tier frame and Malaysia suggestion.

## 2026-07-19 10:20 MYT - LIGHT THEME + STABLE LOCALE CHROME

- Light mode now uses semantic pearl, graphite, border, and surface roles with a compatibility layer for legacy dark utility classes; theme changes apply immediately and respect reduced motion.
- TopBar and BottomNav keep one permanent LTR product order. Arabic and Urdu change translated text direction without moving Home or the other persistent tabs.
- Navigation and Theme Settings now have real copy for English, Malay, Arabic, Indonesian, Turkish, Urdu, and French.
- Honest boundary: the whole application is not yet translated in all seven languages. Uncovered route copy still falls back to English and remains a route-by-route localization backlog.
- Evidence: locale/theme tests 11/11, TypeScript clean, focused lint has 0 errors, production Vite build clean (5,698 modules). Source synced through `b24a5129c`.
- Build debt observed but not introduced: large 625 kB CSS output, two 2.6 MB logo sources, dependency `use client` warnings, and a stale PWA `dist` glob warning.
- Production gate: deploy, then authenticated visual QA of Day/Night/Auto at 320/390/desktop plus EN/MS/AR/ID/TR/UR/FR navigation and Arabic/Urdu text direction.

## 2026-07-19 13:32 MYT - HOME / SESSIONS / STORE LOCALIZATION BATCH

- Added complete EN/MS/AR/ID/TR/UR/FR domain copy for Home degraded/drop states, Sessions header/history/loading, Cart, Checkout shipping fields, and Product detail sizing/reviews/FAQ.
- Wired shared live + admin-preview Store components, so Cart, Checkout, and PDP do not fork by surface.
- Repaired locale regressions introduced by the Urdu expansion: restored Canada cities/sports and added Urdu SEO fallbacks.
- Evidence: domain localization tests 3/3, TypeScript clean, Vite production build clean (5,699 modules).
- Synced checkpoints: `2906831c8`, `ea37baac6`, followed by unrelated MCP formatting `84ab97d57`.
- Honest remaining scope: this is not whole-app translation. A broad literal scan still finds 2,196 candidate visible literals across the five audited high-traffic files, including rare payment states, staff/debug copy, offer helpers, and authored product content. Continue domain-by-domain with visual RTL/LTR QA.

- Membership trial (7-day), Founding Member first-100 pricing, gift memberships — backlogged (Stage 5 growth layer, prompt 13c).
- AI Companion server wiring (still localStorage shell) — prompt AI-1.
- Weather accuracy upgrade (15-min nowcast under 2h, worst-hour) — prompt WX-1.

**How to apply:** read this before proposing the "what's next" prompt; the user's explicit priority order is Tournaments → Leagues → polish pass → Store completion → growth/AI/weather.
# 2026-07-19 - Checkout Seven-Language Completion

- Shared Store checkout now translates shipping, trust labels, reward states, totals, payment methods, HitPay embed guidance, DuitNow QR/receipt flow, sandbox terminal, success/failure states, and safe fallback errors in EN/MS/AR/ID/TR/UR/FR.
- Live and Store Preview use the same translated component; payment, webhook, order, and receipt logic were not changed.
- Fixed a concurrent Profile localization type blocker by restoring the missing `useUserId` import.
- Evidence: domain coverage 3/3, TypeScript clean, production Vite build passed with 5,699 modules. Source commit: `fbcd23513`.
- Next localization chain: remaining Profile reminder/legal/share copy -> Home diagnostic/staff copy -> club/league details -> Store admin interiors -> public/SEO routes -> authenticated 320/390/desktop LTR/RTL QA.

## 2026-07-20 02:05 MYT - HOME KIT FOUNDATION + SHELL/DAY CORRECTION

- Audited the full 99-second language/theme recording. Root cause confirmed: Arabic/Urdu document RTL was reversing unguarded page geometry; Day mode had insufficient canvas/card/control separation and incomplete legacy text normalization.
- Added an LTR boundary to AppShell so permanent product geometry stays stable while localized leaf content can retain its own language direction. TopBar and BottomNav were already independently locked.
- Strengthened Day mode pearl/graphite contrast, borders, text compatibility, and depth without changing Night mode.
- Removed the live PDP dead end (`Live cart coming in Phase 2`) and wired the existing authenticated cart server function.
- Added first-class `product_packages`, package-linked variants, and immutable `package_snapshot` order data. The Home Kit is 3 packages x 10 sizes, with truthful Black / Emerald / Gold color rather than abusing the color field for package names.
- Seeded one canonical `ILWIR Home Kit` preorder product with the four supplied images, honest package contents/prices, authored FAQs, five-pillar copy, and the exact Founding Player disclaimer. Other products are soft-archived, never hard-deleted.
- HitPay remains sandbox. Stock remains zero/preorder until verified. Channel feeds intentionally skip preorder without a verified availability date instead of claiming in-stock.
- Product SEO now exposes the truthful package range as an `AggregateOffer` and reports `PreOrder` instead of falsely calling zero stock `InStock`. Draft, archived, and future-published rows are excluded from public SEO.
- Evidence: TypeScript clean; 15/15 focused locale/theme/Store/feed tests pass; production Vite build clean with 5,699 modules.
- Final source checkpoint `14feedd9e` is synchronized to `origin/main`. Local preview responds at `http://127.0.0.1:5174/`.
- Remaining launch gates: apply migration/deploy assets; enter real stock and availability date; verify size chart, materials, shipping/returns and media rights; prove HitPay production credentials/webhook only when founder explicitly switches live; then feed and structured-data live QA.

## 2026-07-20 08:30 MYT - HOME KIT PUBLIC LAUNCH LOCK + REAL COUNTER

- Public Store catalog and PDP access are now source-locked to `ilwir-home-kit`; old product URLs return not found and related products are empty during the one-product launch.
- Frozen Store versions, old published homepage sections/collections, and the Reward Ladder can no longer revive unrelated catalog items. A reversible migration moves old authored content to draft and clears the frozen deployment pointer; it does not delete content.
- Founding Player progress is a public aggregate computed only from paid/shipped/delivered orders for campaign-eligible Match Kit / Complete Player System packages between 20 July and 31 August 2026. No buyer identity leaves the server. The UI hides the count if the launch schema is unavailable.
- Store SEO now describes the ILWIR Home Kit and its three packages instead of a generic marketplace.
- Evidence: full TypeScript clean; focused Store tests 15/15; launch-lock regression 4/4; production Vite build clean with 5,697 modules; source synchronized to `origin/main` through `67b7cbca8` plus the pending test-only sync.
- Production truth: live assets are deployed, but production database probes show `product_packages` and `product_variants.package_id` do not exist. Migrations `20260720123000_ilwir_home_kit_launch.sql` and `20260720144500_ilwir_home_kit_storefront_lock.sql` still require Lovable Cloud or authorized Supabase deployment. HitPay remains sandbox.
- Launch cannot be called complete until migrations apply, verified stock/availability/shipping/returns/material/media rights are entered, and authenticated phone-preview -> cart -> sandbox checkout -> order -> counter -> channel-feed proof is captured.
- Mobile media pass: four Home Kit WebP delivery assets total 963,256 bytes versus 9,752,633 bytes for the retained PNG masters (about 90% smaller). Follow-up migration `20260720153000_ilwir_home_kit_webp_media.sql` switches stored gallery URLs without rewriting migration history. Regression suite is 5/5; commit `05ce35e15` is on `origin/main`.
