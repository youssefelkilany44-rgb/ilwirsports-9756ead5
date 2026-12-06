# Spec 028 — Tasks (for the Phase B implementer)

Format: `T### [P?] [Lane] [Pri] Title — path`. `[P]` = can run in parallel inside its lane. Fields absent → WORKER_PROMPT §Defaults. Every task starts with R0 (`git log --all --grep T###` + `rg`). Every UI task follows DESIGN_SYSTEM_LUXURY §3–§7. "Skills" are search keywords for the skills index; always also run auto-discovery.

---
## L0-VERIFY (single writer, runs first, blocks all lanes)

### T001 [L0] [P0] Inventory unpushed multi-rail WIP — `specs/028-unified-commerce-sessions-release/evidence/r0-inventory.md`
- Do: in `w-ms-1028`: `git status --porcelain`, `git log --oneline origin/main..HEAD`, `git diff --stat`, `git stash list`. For each path in plan.md file map, mark PRESENT / PARTIAL / ABSENT with 1-line proof (function names found via `rg -n`). List the 45+ dirty paths.
- Keep: every local change. Wrong: `git stash`, `reset`, `checkout --`, `clean`.
- Proof: SOURCE. Done when the table covers every plan.md row.
- Skills: git, verification-before-completion, deep-research.

### T002 [L0] [P0] Preserve WIP as commits — branch `work/028-l0-verify`
- Do: create the branch from local HEAD `a197987527`; commit the dirty paths grouped by lane (`git add <paths>`), message `chore(028): preserve multi-rail WIP <group>`. Run tsc. Then `git merge --no-ff origin/main` (bot commits `0d90beb8..9a387626`); resolve conflicts preferring origin for files outside plan.md; record conflicts.
- Wrong: `git add -A`, committing `skills-external.zip`, `.env*`, `.tmp/`.
- Proof: tsc 0 errors; `git log --oneline -15` in lane file. All lane worktrees branch from this result.
- Skills: git, receiving-code-review.

### T003 [L0] [P0] Reconcile 20261031000000 file vs live — `evidence/r0-migration-reconcile.md`
- Do: list every object in `supabase/migrations/20261031000000_multirail_payment_orchestration.sql`; run quickstart Q2–Q6, Q11–Q14 (SELECT only). Table: object · in file · live · match?. Paste Q8, Q9, Q13 outputs for L1/L4.
- Wrong: editing that migration. Proof: REAL_DB (read-only).
- Skills: database-migrations, supabase. Expert: database reviewer.

### T004 [L0] [P0] Drift dispositions for 9 unapplied migrations — `evidence/r0-migration-drift.md`
- Do: for each file in PIP G6: list objects, probe live (Q7 pattern), classify NO-OP-COMPATIBLE / NEEDS-APPLY / CONFLICT, note lock risk (tables touched, row counts via `select count(*)`).
- Proof: REAL_DB read-only. Output consumed by Phase C C2/C3.

### T005 [L0] [P1] Patch Supabase types to live — `src/integrations/supabase/types.ts`
- Do: add live columns/fns only (hitpay_settings 14 cols, public_payment_methods, payments.receipt_*, 3 admin RPCs, get_public_payment_methods) + M1/M2 columns marked as optional reads guarded in code. Never add objects from unapplied migrations except M1–M3.
- Proof: tsc 0. Negative: `rg "product_type" src/integrations` = 0.

### T006 [L0] [P2] Ledger recount — `evidence/r0-ledger.md`
- Do: `node scripts/build-task-ledger.mjs` (static script, allowed) or count `- [ ]` per spec 022–027 `tasks.md`; resolve "200 vs 364" with per-spec numbers; map 026/027 open rows to Spec 028 tasks or BACKLOG.

---
## L1-PAY (backend payments)

### T010 [L1] [P0] Settings functions finish — `src/lib/hitpay-settings.types.ts`, `.server.ts`, `.functions.ts`
- Purpose FR-001/009. Do: implement/verify every fn in contracts §Server functions with Zod `.strict()`, admin check, RPC calls, `active_mode` mapping, masks (last 4). Audits via RPC/`admin_audit_log` actions `payment.rail_mode_toggled`, `payment.hitpay_secrets_updated`, `payment.hitpay_mode_switch`, `payment.domain_rule_updated`, `payment.manual_rails_updated`.
- Wrong: returning secrets; writing to `payment_audit_logs`; calling service client from client code.
- Proof: tsc; `rg -n "api_key|salt" src/routes src/components` shows only masked fields. Negative: unknown key in input → `[invalid_input]`.
- Skills: hitpay, payments, security-review. Expert: payments-billing engineer.

### T011 [L1] [P0] Runtime selector — `src/lib/hitpay-runtime.server.ts`
- Do: `resolveHitpayRuntime()` → `{ mode, apiBase, apiKey, salts: [active, standby?] }`; bases `https://api.sandbox.hit-pay.com` / `https://api.hit-pay.com`; missing key/salt → throw `[hitpay_not_configured]`; `resolveDomainRails(domain)` from projection. Keep `hitpay-mode.ts` pure.
- Negative: mode=live with no live key → error, never sandbox fallback.

### T012 [L1] [P0] Webhook dual-salt verify — HitPay webhook route
- Do: verify HMAC with active salt, then standby; `crypto.timingSafeEqual` on equal-length buffers; dedupe via `webhook_events`; keep paid CAS `639feb1e` untouched; log `salt_slot: active|standby` only.
- Negative: wrong signature → 401, no state change. Proof: SOURCE + read-only `webhook_events` sample.

### T013 [L1] [P0] Migration M1 rail readiness — `supabase/migrations/20261101090000_payment_rail_effective_availability.sql`
- Do: data-model §M1 exactly; fill VERIFY spots from T003 outputs. Proof: SOURCE (Phase C applies). Negative documented: has_qr=false ⇒ duitnow_ready=false.
- Skills: database-migrations, security-review.

### T014 [L1] [P0] DuitNow proof + OCR — `src/lib/duitnow-ocr.functions.ts`
- Do: `submitDuitNowProof` (contracts): verify order ownership or guest token; file in private bucket; `payments.provider_ref`=path; set payment+order `pending_review`; OCR via the AI-vision pattern in `payments-flow.functions.ts` (8 s timeout, failure → `receipt_status='ocr_failed'`, still reviewable). Never set paid.
- Wrong: public bucket; trusting OCR amount for payment.

### T015 [L1] [P0] Approve / Reject manual — `src/lib/payments-flow.functions.ts`
- Do: approve → call the same paid-CAS function the webhook uses; reject → note ≥ 5 chars, order back to `pending` or `failed` per existing flow; confirm token; audit `payment.manual_approved|rejected`; queue sort Elite, Pro, others, oldest (`member_tier_snapshot`).
- Negative: approving twice → second returns `[already_paid]`, no duplicate entitlement.

### T016 [L1] [P0] GO LIVE gate — `switchHitpayMode`
- Do: live requires `confirm_phrase === 'GO LIVE REAL MONEY'` + live probe (authenticated GET to a harmless HitPay endpoint with 8 s timeout; non-2xx → `[hitpay_live_probe_failed]`). Code only — executing the switch is OWNER-GATED.

---
## L2-ADMIN-PAY (UI)

### T020 [L2] [P1] PaymentCommandCenter shell + Telemetry Header — `src/components/admin/payments/PaymentCommandCenter.tsx`, `TelemetryHeader.tsx`; mount in `src/routes/admin.store.settings.tsx` replacing `PaymentMethodsPanel`
- UI: title "HitPay Payment Architecture"; badge `[ ACTIVE: SANDBOX ]` amber pulse / `[ ACTIVE: LIVE (REAL MONEY) ]` emerald; counters today: payments, pending review, webhook failures (tabular); "updated N s ago".
- Proof: tsc; `rg PaymentMethodsPanel src` = only the old file or 0. Skills: react-patterns, frontend-design, accessibility.

### T021 [L2] [P1] Domain Flexibility Matrix — `DomainMatrix.tsx`
- UI: rows = domains from `domain_rules` keys (do not hardcode; R0 shows them), cols HitPay / DuitNow / WhatsApp; cell switch with optimistic toggle + rollback; tile states Ready (emerald) / "Enabled · Not configured" (amber) / Off (muted); digital row HitPay locked on with tooltip "Digital items are paid online only".

### T022 [L2] [P0] Dual secret cards — `SecretCards.tsx`
- UI: Sandbox and Live cards, fields API key / Salt / Standby salt (password inputs, show-once), "Saved Key: ****xxxx | Saved Salt: ****xxxx", toast "Saved to encrypted vault", webhook URL with "Copy URL" (`https://ilwirsports.app/api/public/webhooks/hitpay`). Mode switch button opens confirm dialog requiring the typed phrase.
- Wrong: echoing secrets back into inputs after save.

### T023 [L2] [P1] WhatsApp & DuitNow setup — `ManualRailsCard.tsx`
- UI: WhatsApp number (E.164 hint "+60…"), DuitNow account name/number, QR upload with preview (image only, ≤ 5 MB), readiness checklist with ticks.

### T024 [L2] [P1] Live Transaction & Webhook Stream — `TransactionStream.tsx`
- UI: columns Time · Rail · Mode · Entity · Status · Amount · Action; realtime `admin:payments`; row-flash on new; 50 rows, "Load more"; mobile = stacked cards.

### T025 [L2] [P0] Manual review queue — `ManualReviewQueue.tsx` in `src/routes/admin.payments.tsx`
- UI: Elite/Pro gold badge first; receipt via signed URL (zoom); OCR fields with confidence chip; buttons "Approve & Fulfil" (emerald) / "Reject with Note" (danger, note required); AsyncButton lifecycle.

---
## L3-STOREFRONT (buyer journey)

### T030 [L3] [P0] Realtime rails hook — `src/lib/use-realtime-payment-methods.ts`; shim `src/lib/store-payment-settings.ts`
- Do: TanStack Query on `getPublicPaymentMethods({domain})` + channel `rails:public` → invalidate; 15 s polling on channel error; returns `{ rails: Array<{id, ready, label}>, isLive, isReconnecting }`. Old module re-exports the new hook (LZ deletes it if 0 refs).
- Proof: tsc; `rg "store-payment-settings" src` lists only the shim. Negative: all rails not ready → checkout shows "Payments are being set up — message us on WhatsApp" only if whatsapp_ready, else "Checkout is paused, please try again shortly".
- Skills: supabase-realtime, react-query, react-patterns.

### T031 [L3] [P1] Catalog chips + search — `src/components/store/Storefront.tsx`, `src/routes/_tabs.store.tsx`
- UI: horizontal chip rail (snap scroll, 44 px) All / Physical Gear / Digital Drills / Community Free / Member Exclusive; filters: kind from `metadata.product_kind` (verify key in R0), Free = price_cents 0, Member Exclusive = `metadata.tier_restriction` not none; 250 ms debounced search on title; URL params `?c=&q=` (back button works); empty state "Nothing here yet — explore All gear" + CTA; skeleton grid 2 cols at 375.
- Wrong: fetching all products client-side when a server filter already exists (check first).

### T032 [L3] [P1] PDP upgrade — `src/components/store/ProductDetail.tsx`, `ProductGallery.tsx`, new `PillarGuaranteeCard.tsx`, `src/routes/_tabs.product.$slug.tsx`
- UI: swipe gallery (aspect 4:5, dots, pinch zoom optional), video tile (poster, muted, playsinline, lazy) from `video_url`; variant chips S M L XL Custom (Custom → WhatsApp click-to-chat with prefilled product); "Notify Me" at stock 0 only via the existing restock mechanism (`rg -n restock`; if none → hide button and file BACKLOG); price block shows server tier price for signed-in tiers; Pillar card only when `metadata.pillar_guarantee_approved === true`; FAQ accordion from `metadata.faq` if present; JSON-LD Product + Offer (MYR, availability) without AggregateRating; OG title/description/image in route head.
- Proof: tsc; view-source JSON-LD valid (Phase D Rich Results). Skills: seo, structured-data, frontend-design.

### T033 [L3] [P0] CartDrawer with server quote — new `src/components/store/CartDrawer.tsx`, `Cart.tsx`
- UI: right drawer 320 ms; lines with qty stepper (optimistic, server re-quote debounced 300 ms); totals ONLY from `calculateCommerceQuote` response; free-shipping meter (meter-fill) using quote's threshold; tier line e.g. "Pro Member 15% Savings Applied + 50 Honours Points Earned" composed from quote fields (never literals); sticky "Checkout" CTA with safe area.
- Wrong: summing prices in the client. Negative: quote fails → totals hidden, "Recalculating…" + retry, Checkout disabled.

### T034 [L3] [P0] Checkout rails + rules — `src/components/store/Checkout.tsx`, `src/routes/checkout.tsx`, `checkout.guest.tsx`
- Do: rails from T030 filtered by domain `store`; digital-only cart → HitPay only (server also enforces; reject `[rail_not_allowed]`); guest path collects email+phone+address; client sends only `{items:[{variant_id,quantity}], promo_code?}`; idempotency key per attempt; AsyncButton.
- Negative: tamper payload with price → server ignores (quote hash).

### T035 [L3] [P1] Confirmation page — `src/routes/checkout.success.tsx`, `orders.tsx`
- UI: order number large tabular, status chip live (realtime orders), tracking QR (existing QR lib), downloads list from `order_entitlements`, WhatsApp support button (click-to-chat with order number), guest "Create account to keep this order" claim CTA; DuitNow path shows "In review — usually within <owner SLA> " (text from settings, else omit time).

### T036 [L3] [P1] Memberships + league entry rails — memberships route and league-entry checkout route (find via `rg -n "store-payment-settings|getPublicPaymentMethods" src/routes`)
- Do: switch to T030 hook with domains `memberships` / `league_entry` (verify domain keys).

### T037 [L3] [P1] AsyncButton lifecycle — reuse existing if `rg -n "AsyncButton|LoadingButton" src/components` finds one; else `src/components/ui/async-button.tsx`
- States idle → pending (spinner, `aria-busy`, disabled) → success (check 600 ms) → error (shake + message, retry). Prevent double submit. Use in T022, T025, T033–T035, T041.

---
## L4-ADMIN-OPS

### T040 [L4] [P0] Migration M2 production lock — `supabase/migrations/20261101091000_order_production_lock.sql`
- Do: data-model §M2; fill audit insert from T003 Q13 output. Proof SOURCE.

### T041 [L4] [P0] Order transitions — `src/lib/store-admin.functions.ts`, `src/routes/admin.orders.$id.tsx`
- Do: `transitionOrder` with allowed map (spec FR-031), SQL CAS `where status = <from>`; shipped requires carrier + tracking_number, builds `tracking_url` from the official J&T Malaysia URL (verify on jtexpress.my, record the URL in lane file); `setOrderProductionLock` → M2 RPC (guard: if RPC missing, return `[feature_pending_migration]`); notifications via existing senders (T045).
- UI: horizontal stepper Pending → Paid → Production Locked → Packed → Shipped → Delivered with current step emerald; next-action primary button only.

### T042 [L4] [P1] Realtime orders list — `src/routes/admin.orders.tsx`
- UI: channel `admin:orders`; INSERT → ding (short local audio asset, only after a user gesture), row-flash, title badge "(n) new"; mute toggle persisted in `localStorage`; reduced motion → badge only; filters by status chips; mobile cards.

### T043 [L4] [P2] Packing slip — `src/routes/admin.orders_.$id.slip.tsx`
- UI: print CSS for A4 and 80 mm (`@page` + toggle), SKU table, QR (order id), address, notes, signature line, ILWIR mark (existing asset).

### T044 [L4] [P1] Live SQL analytics — `getStoreAnalytics` in `store-admin.functions.ts`, `src/routes/admin.store.analytics.tsx`
- Do: one server fn, ranges 24h/7d/30d/all with previous-period deltas; GMV = sum total_cents of paid/packed/shipped/delivered; net subtracts refunds; AOV; UPT from order_items; funnel counts from `analytics_events.name` (list distinct names first; map views/cart/checkout/payment); top 10 and low stock (stock ≤ 3); guest→registered = guest orders whose email later has a user.
- UI: KPI cards with number-tick, sparkline (existing chart lib only), "updated N s ago", auto refresh 60 s.
- Wrong: new tracking SDK.

### T045 [L4] [P1] Buyer notifications — existing email/push senders
- Do: on paid/shipped/delivered send once (idempotency key `order:<id>:<status>`); respect consent for non-transactional only.

---
## L5-MCP

### T050–T054 [L5] [P1] Five tools — `src/lib/mcp/tools/admin-create-advanced-product.ts`, `admin-attach-product-video.ts`, `admin-generate-pillar-copy.ts`, `admin-broadcast-product-launch.ts`, `admin-get-store-analytics.ts`
- Do: contracts §MCP tools mapping; copy the structure of an existing store tool (`rg -n "store_create_product_from_json" src/lib/mcp`); mutations use `mutation-protocol.server.ts` + `_confirm-token.ts` + `store_audit_log`; pillar copy never writes and flags `requires_owner_approval`.
- Proof: tsc; registry count script or `rg -c "name:" src/lib/mcp/index.ts` → 155. Skills: mcp-server-patterns, security-review.

### T055 [L5] [P1] Registry + parity audit — `src/lib/mcp/index.ts`, `evidence/mcp-parity.md`
- Do: register 5 tools; write session control parity matrix (contracts §Session control) host/player/admin/staff + staff links; gaps → BACKLOG rows with proposed tool names.

---
## L6-SESSIONS-ARENA

### T060 [L6] [P0] R1 service-role crash — `src/routes/sessions.$sessionId.tsx` + offending import chain
- Do: find why the public path reads `SUPABASE_SERVICE_ROLE_KEY` (`rg -n "SUPABASE_SERVICE_ROLE_KEY|supabaseAdmin" src`); move to `*.server.ts` behind a server fn; wrap each section in its own error boundary with retry.
- Negative: unset key in a local env read → page still renders public sections.

### T061 [L6] [P0] R2 anon match-state — `use-session-detail-realtime.ts`, `ArenaLiveStrip`
- Do: anon → no authenticated `session_match_state` query/subscription; render static snapshot from public data + "Sign in to follow live" (D7).

### T062 [L6] [P1] Migration M3 + lineup realtime — `supabase/migrations/20261101092000_realtime_session_lineup_spots.sql`, `use-session-detail-realtime.ts`
- Do: data-model §M3; subscribe lineup spots on `session:<id>:detail`, invalidate lineup query; DELETE checks `old.session_id`.

### T063 [L6] [P1] Bench SUB — `src/components/sessions/LineupPitch.tsx`
- UI: bench row under pitch, quick toggle "Move to bench"/"Bring on", counts vs `view.positionLimits.SUB`, full → disabled with "Bench full (n/n)".

### T064 [L6] [P1] Hide host guide on public — recap/payment surfaces
- Do: `rg -n HostSurfaceGuideSlot src`; render only for host role on host surfaces.

### T065 [L6] [P1] Review link + share — session recap
- UI: "Rate this session" card linking `/session/<slug>/review`; WhatsApp share via `openWhatsAppShare` (`@/lib/external-open`) context `session_review_share`.

### T066 [L6] [P2] TeamSheetDrawer + spectator mirror — new `src/components/sessions/TeamSheetDrawer.tsx`
- UI: bottom drawer listing teams (`session_teams` name/color), players by display_name, captains; read-only mirror for spectators.

### T067 [L6] [P1] Arena layout — `src/routes/sessions_.$sessionId.arena.tsx`, `src/lib/arena-engine.tsx`
- UI: portrait stacked / landscape 3-col (`@media (orientation: landscape)`), `ArenaDigits` clamp, 56 px control bar [+1 Goal] [Pause] [-1], safe areas, 320 px; keep 250 ms tick and `fireBuzzer`; wake lock if supported.

### T068 [L6] [P2] QuickKickoffCard — new `src/components/sessions/QuickKickoffCard.tsx` in host route
- UI: "3 of 10 checked in · Kickoff in 20 mins" (live counts/time), [Launch Arena] [Scan Player QR], progress ring.

### T069 [L6] [P2] Poll share — new `src/lib/poll-share.ts`
- Do: `sharePollToWhatsApp({slug, pollId, sessionTitle, question})` lines exactly: "📊 *ILWIR SQUAD POLL*", "⚽ *${sessionTitle}*", "❓ *${question}*", "👉 *Vote live in 1 tap:*", `https://ilwirsports.app/sessions/${slug}?tab=polls#poll-${pollId}`, "_No ego. Just ILWIR._"; context `session_poll_share`; URL-encode via existing helper.

### T070 [L6] [P2] Chat delivery states — `src/routes/sessions_.$sessionId.chat.tsx`
- UI: sending (clock, 60 % opacity) → sent (tick) → failed (red, "Tap to retry"); client id dedupe; keep `safeSubscribe`.

### T071 [L6] [P0] QR nonce + host_attested + XP — check-in path, `rsvp.functions.ts`
- Do: verify nonce single-use + expiry; `host_attested` badge when host marks manually; XP awarded only where `attended_at is not null`. ESCALATE if RLS change needed.

### T072 [L6] [P1] Prayer / Overpass hardening — `rg -n "overpass|prayer" src`
- Do: 8 s timeout, AbortController, cache last good (localStorage, 24 h), 429 back-off, auth check on any server proxy, friendly empty state.

---
## L7-MARKETPLACE + FEEDS

### T080 [L7] [P1] Template assets — `src/assets/marketplaces/tiktok-20261024.xlsx`, `shopee-2026-10-29.xlsx`
- Do: copy from `C:\Users\joo\Downloads\Tiktoksellercenter_batchupload_20261024_template.xlsx` and `Shopee_mass_upload_2026-10-29_basic_template.xlsx` (owner file; if missing → ESCALATE). Ensure `.gitattributes` binary.

### T081–T082 [L7] [P1] TikTok + Shopee parity — `src/lib/store/marketplace-template.ts`, `template-xlsx.ts`
- Do: read sheet names + header rows from the template at export time; fill rows by header name; image columns = public 1200 px URLs (main + up to 8); category/HS/tax codes from `products.metadata`; `templateStatus` `tiktok.v2`/`shopee.v2`; write `evidence/marketplace-template-parity.md` (sheet · header count · match).

### T083 [L7] [P1] Parcels — `parcel-export*.ts`
- Do: `getParcel(product)` reads `product_parcels` when table exists (`to_regclass` via server fn) else `metadata.parcel {weight_g,length_cm,width_cm,height_cm}`; missing → preflight reject.

### T084 [L7] [P1] Preflight panel — `admin.store.products` route
- UI: per product checks (image 4:5 ≥ 1200, price > 0, SKU, parcel, category code) with chips; "Rejected" sheet in workbook with reasons.

### T085 [L7] [P1] Feed filters — `/api/public/store-feed/google.xml`, `meta.csv`, `tiktok.csv`
- Do: exclude inactive, zero price, deleted variants, missing 4:5 1200 px main image.

---
## L8-COMMS

### T090 [L8] [P0] WhatsApp transactional flag — `src/lib/whatsapp/*`
- Do: flag `whatsapp_transactional_enabled` (existing settings/flags mechanism; default false); send only with opt-in record (tables from 20261028100000 once applied; until then return `[feature_pending_migration]`) + approved template name + daily cap.

### T091 [L8] [P1] Auto review links — `src/lib/whatsapp/*`, session end hook in `automation.server.ts`
- Do: after session ends, for attended + opted-in participants enqueue one review-link message (idempotent `review:<session>:<user>`); quiet hours.

### T092 [L8] [P0] Campaign compliance — campaign send fns (`admin_send_promo_campaign`, email campaigns)
- Do: recipients = consented only (`marketing_email_consent`), opt-out link + header, quiet hours 22:00–08:00 MYT defer, preview step → confirm token → send, per-user cap (1/day), log to `notification_campaigns`.

### T093 [L8] [P1] Push path check — FCM registration + `fcm_tokens`, `fcm_sw_failures`
- Do: read-only review; fix only proven defects; prepare Phase D emulator steps in lane file.

### T094 [L8] [P2] Reminders — `reminders.server.ts`
- Do: idempotency keys + quiet hours.

---
## LZ (last)

### T099 [LZ] [P0] Self-audit — `evidence/lz-self-audit.md`
- Do: every T### has DONE/ESCALATED with proof; tsc 0; `git diff --check`; `review-diff.cjs`; grep bans (`console.log` new, `any`, `@ts-ignore`, secrets, `.test.`); write-set violations; shim removal; FR→T coverage from analyze.md. Print `BUILD CONVERGED — READY FOR REVIEW`.

---
## Phase C carry-over (executed by PHASE_C_PROMPT, not Phase B)
| Row | Action | Disposition |
|---|---|---|
| C0 | Fetch main `9a387626`; bot-sync 4 commits; re-check `previewAuthStorage.ts` A-B-A guard | SHIP |
| C1 | Branch triage: L0–L8 branches + `work/ms-1028` `08fb7f5a` + local `work/p2-*` (merge order p2-02→p2-03→p2-07→p2-01→p2-06→p2-08) | SHIP |
| C2 | Migration dispositions from T004 | SHIP |
| C3 | Apply migrations chronologically (plan.md order) with dry run, lock_timeout, read-back, record rows | OWNER-GATED (production SQL) |
| C4 | Regenerate/patch types after C3 | SHIP |
| C5 | Review diffs by lane (P0 lanes first: L1, L4, L6, L8) | SHIP |
| C6 | Marketplace parity verify | SHIP |
| C7 | Build identity check (`bump-version.mjs`, `REQUIRE_BUILD_SHA=1`) | SHIP |
| C8 | Gates: tsc, review-diff, verify-repo-info, diff --check, CI workflows green or RUNNER_DEAD proven | SHIP |
| C9 | Push to main through guard, Lovable sync, Publish | OWNER-GATED |
| C10 | Bus snapshot to `SPEC_DIR/bus-snapshot/`, handoff, Phase D trigger | SHIP |
| Spec 014 items | P1 attendance nonce → T071; XP attended_at → T071; session_chat RLS → C5 review; `apply_membership_event` guard → C5; CLS re-measure → Phase D; PR #10/#11 → close as superseded after Phase D GO | PHASE D / BACKLOG-OBSOLETE |
| 026 T027 Mapbox, T057 WhatsApp connector | owner tokens | OWNER-GATED |


---
## Amendment A1 tasks (2026-10-31 17:28) — read `amendments/A1-rail-scoping-digital-qr.md` first
Same format and rules as above. These tasks are part of Phase B. They run in the lane shown, after that lane's existing tasks unless marked BEFORE.

### T100 [L0] [P0] A1 evidence (read-only) — `evidence/a1-rails-evidence.md`
- Do: Q18–Q21 (A1 §Quickstart). `rg -n "domain_rules|resolveDomainRails|getPublicPaymentMethods" src` on local WIP (main has 0 hits: matrix code is only in local WIP). Find the payment entry for each of memberships, power_up/boosts, flex league and **team league** (`rg -n "hitpay|createPayment|checkout" src/lib/*league* src/lib/*membership* src/lib/*boost* src/lib/*power*`). Record file:function for each, and whether it can reach DuitNow or WhatsApp today.
- Proof: SOURCE + REAL_DB read-only.

### T101 [L1] [P0] Migration M4 — `supabase/migrations/20261101093000_rail_scoping_and_product_rails.sql`
- Do: A1 §M4 exactly. Domain lock, `products.payment_rails`, the power_up check, `store_duitnow_qr_history`, and the `duitnow_ready` amendment to M1. Phase C applies it.
- Negative: `update products set payment_rails='{"hitpay":false,"whatsapp":true,"duitnow":false}' where product_kind='power_up'` must fail the check.

### T102 [L1] [P0] Server rail resolver + enforcement — `src/lib/payment-rails.server.ts` (new); call sites from T100
- Do: `resolveCheckoutRails({ domain, items })` per FR-102. Enforce it inside every create-payment path (store checkout, guest checkout, memberships, boosts, flex entry, team-league entry): the selected rail must be in the result, else `[rail_not_allowed_for_domain]` / `[no_common_payment_rail]`. Total 0 → free-claim path only.
- Wrong: trusting a client-sent rail list; duplicating the rule in UI code.

### T103 [L1] [P0] Store DuitNow QR studio backend — `src/lib/hitpay-settings.functions.ts` (+ `.server.ts`)
- Do: `uploadStoreDuitNowQr` (preview: decode via `payment-qr-verify.server.ts`, return merchant name + checks + diff_hash) → `confirmStoreDuitNowQr` (writes `hitpay_settings.duitnow_qr_image_url`, `duitnow_account_name` = decoded merchant name unless owner overrides, `duitnow_qr_verified_at`, history row) → `restoreStoreDuitNowQr(history_id)` → `removeStoreDuitNowQr`. Audit `payment.duitnow_qr_uploaded|restored|removed`.
- Negative: non-MY or bad-checksum QR → `[duitnow_qr_invalid] <reason> — upload a clear, uncropped DuitNow QR`.

### T104 [L1] [P1] Migration M5 + code delivery — `supabase/migrations/20261101094000_product_license_codes.sql`, paid-CAS fulfilment
- Do: A1 §M5. Assign codes inside the same transaction as entitlement creation (`for update skip locked`). Out of codes → the order stays paid, entitlement `status='awaiting_code'`, admin alert. Never oversell silently.

### T105 [L1] [P1] Digital types + upload allow-list — `store_create_digital_upload` / `store_attach_digital_asset` server paths
- Do: allow-list A1 §Digital types; magic-byte sniff (`file-type` pattern or manual signatures) must match the extension; 200 MB cap kept; `metadata.digital_type` written.
- Negative: `.exe/.apk/.js/.html/.svg` → `[file_type_not_allowed]`.

### T106 [L2] [P0] Domain matrix lock + QR studio UI — `DomainMatrix.tsx`, `ManualRailsCard.tsx`
- Do: locked cells for the four HitPay-only domains (lock icon, tooltip "HitPay only · owner rule", not clickable). QR studio: drop zone → decoded preview card (merchant name, checks ✓/✗) → "Use this QR" → live QR thumbnail + history list with Restore. Follow DESIGN_SYSTEM_LUXURY §3–§7 (emerald success pulse, reduced motion respected).

### T107 [L4] [P0] Per-product rail toggles — product editor (find via `rg -n "ProductEditor|admin.store.products" src`), `updateProductPaymentRails` in `store-admin.functions.ts`
- Do: three toggles (HitPay / WhatsApp / DuitNow QR + OCR), each showing global readiness (amber "Enabled · Not configured" if the rail is not ready). Power_up products show HitPay locked on. Price 0 → toggles hidden, with the text "Free claim". Save via the server fn (audit `store.product_payment_rails_updated`). Also add a bulk action on the products list.
- L7 must not edit these files; send a REQUEST on the bus if needed.

### T108 [L3] [P0] Storefront rail rendering + digital delivery UI — `ProductDetail.tsx`, `CartDrawer.tsx`, `Checkout.tsx`, `checkout.success.tsx`, `orders.tsx`
- Do: PDP payment chips per product; checkout tiles = server result only; `[no_common_payment_rail]` → elegant card listing limiting items + "Split order". Delivery per type: download button (signed URL), "Open link" (after paid), code reveal with copy and blur-until-tap, photo gallery download. "In review" state for WhatsApp/DuitNow.

### T109 [L3] [P0] HitPay-only domains in UI — amends T036; memberships, boosts, flex and team-league entry screens
- Do: show only HitPay; no DuitNow/WhatsApp tiles even when globally enabled. Copy: "Secure checkout by HitPay".

### T110 [L5] [P1] MCP A1 tools — `src/lib/mcp/tools/admin-set-product-payment-rails.ts`, `admin-set-store-duitnow-qr.ts`; params added to `admin-create-advanced-product.ts`
- Do: contracts in A1 §Contracts; registry 155 → 157; parity table rows.

### T111 [LZ] [P0] A1 audit — inside T099
- Do: FR-100…107 → T100…T110 all DONE/ESCALATED with proof; negative checks above recorded.


---
## Amendment A2 tasks (2026-10-31 17:49) — read `amendments/A2-league-rails-instant-sync.md`
A2 notes on earlier tasks (kept): T101/T106/T109 lock ONLY memberships + boosts; flex/team are open with standalone toggles. T100 also checks `public_payment_methods` columns + realtime publication membership.

### T112 [L1] [P0] M4 edit + narrowed lock — `supabase/migrations/20261101093000_rail_scoping_and_product_rails.sql`
- Do: A2 §M4 changes. Negative: enabling DuitNow on `boosts` → `[rail_not_allowed_for_domain]`; on `team_league` → ok.

### T113 [L1] [P0] League manual payments — league entry payment fns (from T100), `duitnow-ocr.functions.ts`, `payments-flow.functions.ts`
- Do: FR-110. `submitDuitNowProof` + WhatsApp path accept domain `flex_league|team_league`; approve → paid CAS → activate entry once (idempotency key `league_entry:<id>`); 24 h hold (D14).

### T114 [L2] [P0] Standalone domain toggles — `DomainMatrix.tsx`
- Do: flex_league + team_league rows: 3 live switches each with readiness chip; memberships + boosts rows locked. Optimistic + rollback + "Live ✓" on Realtime echo.

### T115 [L3] [P0] League entry checkout rails — flex + team entry screens
- Do: tiles from `resolveCheckoutRails({domain})` + T030 hook; "In review" state for manual rails.

### T116 [L1+L3] [P0] Instant sync — `sync_public_payment_methods`, `use-realtime-payment-methods.ts`, product query hook
- Do: FR-111 bullets. Proof: CP14 timed ≤ 2 s (DEPLOYED_BROWSER, 2 devices); kill channel → polling recovers ≤ 15 s.

### T117 [LZ] [P0] A2 audit — inside T099: FR-108…111 → T112…T116 DONE/ESCALATED with proof.

## Phase R — scoped review repairs (owner approved 2026-11-01)

- [x] R028-01 [P1] Fail closed for required order/item/variant/product read errors and unresolved references; preserve valid discovery/free/mixed-cart behavior. Owner: server; evidence: focused positive and negative regressions.
- [x] R028-02 [P1] Atomic paid competition activation, recoverable retries and shared manual/webhook authority; confirmed audited admin/MCP recovery. Owner: server + UI; evidence: transaction rollback, replay and authorization tests.
- [x] R028-03 [P1] Wire the existing WhatsApp claim into checkout with transactional idempotency, owner/guest authorization, truthful pending state and blocked-chat recovery. Owner: server + UI; evidence: executable claim and UI regressions.
- [x] R028-04 [P2] Render server-resolved product rails on PDP/CTA with realtime invalidation and loading/error/no-method states. Owner: UI; evidence: rendered interaction tests.

These repair checkboxes describe source/local acceptance only; SQL application and deployed/provider Phase D proof remain separate gates. Coordination: evidence/phase-c/repair-state.md.
- [x] R028-05 [P1] Add the live-missing WhatsApp payment-provider enum in a separate forward migration, with commit-before-use instructions and real-enum fixtures. Owner: server; linked R028-03.
- [x] R028-06 [P1] Resolve checkout rails through the authorized order API and its verified persisted commerce_quote lines when the returned order has no joined order_items; never send an accidental empty discovery request. Owner: UI; linked R028-04.

- [x] R028-07 [P1] Unify checkout display and payment enforcement behind an owner/valid-guest order resolver using verified frozen quote prices, identities and delivery capabilities; current-catalog edits must not alter quoted boost/digital payment semantics. Owner: server + UI; evidence: real hashed quote and owner/guest negative controls.

### Phase R continuation — review findings (2026-11-01)

- [x] R028-08 [P1] Repair truthful anonymous arena scores and current, active, realtime team sheets with recoverable error states. Owner: sessions_cfix; evidence: RED/GREEN behavioral tests and session-core checks; local commit `3df884e59`.
- [x] R028-09 [P1] Reconcile existing webhook regression tests with atomic fulfilment and classify/fix the two baseline credential-test failures without weakening their intent. Owner: regression_cfix; local commit `ceb182e29`.
- [x] R028-10 [P1] Block generic `refunded` order transitions that bypass the provider refund workflow; direct server negative tests required. Source/local evidence: `028-cfix-money-server.test.ts` 19/19, including both authorized roles and cancelled/refunded replay.
- [x] R028-11 [P1] Serve the verified active DuitNow QR across checkout and league paths; close generic verification bypass and surface failed QR activation/restore/removal. Source/local evidence: 63 focused QR/settings/MCP/UI tests plus server resolver cases; M4 migrations applied/read back. Deployed payment proof remains separate.
- [x] R028-12 [P1] Enforce advertised product tier restrictions through authoritative quote and claim paths or safely refuse unsupported configurations. Source/local evidence: quote 24/24, claim 34/34, independent PostgreSQL claim race; migration `20261101104000` applied and independently read back.
- [ ] R028-13 [P1] Repair product-launch audience mapping and report only channels actually queued by a supported dispatcher. Owner: launch_audience_fix; source commit `f7d886115` plus atomic-queue/strict-opt-in follow-up (see latest handoff), LOCAL_TESTED 21/21 handler, 8/8 PGlite migration contract, and 167/167 twelve-file focused regression set. The 24-hour cap is serialized only among confirmations through this MCP tool; other promo writers bypass it, and push dispatch has no per-recipient daily frequency enforcement. Product-publish direct push has no frequency cap/quiet-hour deferral; its generic email fallback is suppressed pending compliant marketing consent dispatch. Its one-time claim returns a structured delivery outcome and suppresses retries after uncertain sends or audit failure. Deployed behavior remains unverified.
- [x] R028-14 [P2] Repair guest digital receipt QR and replace the nonexistent account-link CTA with truthful guidance to the existing receipt sign-in action. Local commit `75fbfca6e`; coordinator 3/3 focused tests passed.
- [ ] R028-15 [P2] Correct historical payment-mode labels, double-subtracted refund analytics and unsupported deterministic product-copy claims. Owner: pending.
- [ ] R028-16 [P1] Repair and review required p2 carry-over before integration, with compatibility, authorization and concurrency proof. Owner: pending.
- [ ] R028-17 [P1] Complete and record seven-day candidate review, cross-spec task dispositions, migration reconciliation and remaining Phase C/D evidence. Owner: coordinator and independent reviewers.
- [x] R028-18 [P1] Allow legitimate QR-attended players to claim their guest review while preserving the existing joined-without-QR review-attendance XP rule; never award both QR and review attendance XP. Test ownership, payment, moderation, and idempotency before applying the guest-review migration. Source/local evidence: integrated guest-claim 20/20 and review-attendance 37/37; migrations previously applied/reconciled and read back.
- [x] R028-19 [P2] Serialize free-claim limits by holder and product across distinct idempotency keys; preserve authorized replay and prove concurrency with separate PostgreSQL connections. Source/local evidence: independent PostgreSQL 17 distinct-key lock, limit rejection and authorized replay; migration `20261101104000` applied and read back.
- [x] R028-20 [P1] Make per-product rail updates and required store audit atomic across admin and MCP paths; reject failed audit writes and preserve scoped authorization under concurrent changes. Source/local evidence: 26 SQL cases, direct server regressions and independent PostgreSQL parent-first/variant-first contention proof; migration applied/read back.
- [x] R028-21 [P1] Reconcile pending host-seat RPC with canonical join capacity/lifecycle checks and waitlist promotion triggers, preserving QR attendance and session-core invariants before application. Source/local evidence: focused tests, session-core 39 assertions and independent PostgreSQL seat/promotion proof; ordered migrations applied and read back.
- [x] R028-22 [P1] Repair staff-authorized parcel export reads without exposing private product metadata; surface non-missing-table parcel override errors before applying the parcel migration. Source/local evidence: integrated parcel authorization, export and marketplace tests 41/41; parcel migration applied/read back.
- [ ] R028-23 [P1] Bound remote digital-asset reads before allocating the complete response, preserving URL safety and published-size validation. The first capped-buffer repair passed 12 focused tests but can still exceed Cloudflare's 128 MB Worker memory limit with a valid 200 MiB file. A streaming repair is in progress; Worker/runtime proof remains separate.
- [x] R028-24 [P1] Preserve the full-session waitlist path when a lineup is enabled; do not demand a free lineup spot or roll back a legitimate waitlist join. Prove free and paid behavior, stale capacity and existing join authorization. Source/local evidence: integrated 44-case picker/join regression.
- [x] R028-25 [P1] Fail closed on session-creation host-limit lookup errors and distinguish pre-write membership/cap refusal from an unknown post-write outcome; preserve duplicate-creation safety. Source/local evidence: integrated host-cap and session-creation recovery regressions.
- [x] R028-26 [P2] Support the existing private-approval access option in MCP session creation with confirmation, authorization and browser-parity tests. Source/local evidence: 7-case MCP confirmation suite and session-creation regressions.
- [x] R028-27 [P1] Enforce the existing free-host active-session cap at the actual database insertion boundary, including direct authenticated RPC/table paths, and serialize concurrent attempts; preserve valid premium, recurring and service flows with explicit tests. Source/local evidence: 36 focused tests and independent PostgreSQL contention/retry; migration applied and triggers read back.
- [ ] R028-28 [P1] Reconcile the live membership-tier getter's anonymous/arbitrary-user access with owner-only app access while preserving trusted internal membership synchronization and reward callers. LIVE_DB_PROVEN 2026-11-03: exact-source `20261103030000` applied and tracked once after published compatibility, rollback rehearsal and Q16=0; readback and synthetic owner/cross-user/service controls passed. Deployed privacy and Arena journey verification remains open.
- [ ] R028-29 [P2] Reconcile lineup realtime DELETE handling and privacy with the actual RLS/publication behavior; establish a safe fallback and deployed two-device evidence before relying on instant updates. Owner: pending.
- [x] R028-30 [P1] Repair pending production-lock RPC audit/transition validation: never invent a zero-UUID actor or treat a NULL lock choice as an unlock; preserve authorized callers and atomic audit. Source/local evidence: M2 source PGlite suite 9/9, exact live migration and grants read back.
- [x] R028-31 [P1] Repair pending digital-license entitlement authorization so NULL ownership/token predicates fail closed; cover signed-in and guest ownership, invalid/expired tokens and nonowners before any decryption or migration apply. Source/local evidence: license suite and M5 readback in evidence/phase-c/repair-state.md.
- [x] R028-32 [P2] Tell hosts when a recurring session's parent was created but additional occurrences failed; keep the parent link and do not invite duplicate parent creation. Classify confirmed database quota/contention rollbacks accurately. Source/local evidence: integrated 20-case session-creation recovery and 16-case host-cap suites.
- [x] R028-33 [P1] Make purchased license-code reveal reachable from real authorized buyer/guest order or library data, including valid linked guest receipts; never fabricate entitlement IDs or expose another buyer's codes. Source/local evidence: `2cc69a21c`, six focused files, 104 tests.
- [x] R028-34 [P1] Allocate one license code per purchased unit atomically and idempotently, including depleted-pool recovery and concurrent retries; expose every authorized code truthfully. Source/local evidence: M5 license tests plus independent PostgreSQL shortage/retry/refund proof; M5 applied and read back.
- [x] R028-35 [P1] Reconcile atomic paid tournament fulfillment with the live capacity trigger: never mark an entry fulfilled/confirmed when the database waitlists it; preserve an auditable retry and test the real trigger. Source/local evidence: 39 focused tests and independent PostgreSQL concurrency proof; M6 applied and read back.
- [x] R028-36 [P1] Serialize first-time Vault key initialization for simultaneous license-code uploads; prove both use the same synthetic key using independent PostgreSQL connections before applying M5. Source/local evidence: `ed2cd9c03`, independent PostgreSQL proof and M5 readback.
- [x] R028-37 [P1] Allow a precisely bound paid legacy tournament entry already on the waitlist to retry safely when capacity opens; preserve the capacity guard, audit and idempotence. Source/local evidence: `7f7b0033a`, 39 focused tests and independent PostgreSQL proof; M6 applied and read back.
- [x] R028-38 [P1] Make license-code stocking reachable from the staff product editor without exposing codes, preserve existing product metadata and distinguish license delivery from downloadable files. Source/local evidence: `7c419c9c5`, worker tests and 131 combined league/license tests.
- [x] R028-39 [P1] Prevent league fixture regeneration from silently deleting squad, media, event or MVP-vote data created before or after preview. Preserve the fixture authorization and confirmation boundary, and prove concurrent safety on separate PostgreSQL connections. Source/local evidence: `58e72a1d1`, 116 focused tests and independent PostgreSQL child-insert/update races. Migration `20261102142902` was applied and independently read back; see the Phase C handoff.
- [ ] R028-40 [P1] Make product-launch promotions honor explicit per-channel consent, quiet hours and a durable per-recipient frequency cap across queued and direct delivery paths. LOCAL_TESTED: worker 72/72 focused tests and independent review; final SQL passed two-connection PostgreSQL 17 proof. LIVE_DB_PROVEN: migration `20261102170000` applied and independently read back with exact SHA `38eee847a988123d0d4847d42b29791526b91cad2686190618bd637e66fe6c32`. Old deployed code can bypass the new authority until Publish. Provider/deployed proof and compliant marketing email remain open.
- [x] R028-41 [P1] Prevent raw DuitNow account digits in anonymous and realtime payment projections while preserving the private admin setting. Source/local evidence: `f2a34cca8`, 49 combined payment tests and anonymous/service-role/constraint controls. LIVE_DB_PROVEN: migration `20261103050000` applied with exact-source tracking and independently read back; no live account value was changed. Deployed Realtime/browser behavior remains unverified.
- [ ] R028-42 [P1] Fail closed when public payment availability is loading, unavailable, offline or stale after a failed refresh. Show retry controls and preserve free league registration. LOCAL_TESTED: 48 focused payment, checkout, WhatsApp, product-rail and league-route checks, plus independent source review. Final compiler and deployed behavior remain open.
- [ ] R028-43 [P1] Repair session join, leave, host lineup tick, position presentation and post-join sharing without weakening attendance, authorization, payment or waitlist authority. Owner: coordinator; base `18116a513`. Source integrated from isolated worktree after review; the combined join, realtime and session-core Vitest 3 group passed 153/153, including flagged/OCR-failed receipts and pay-at-venue without falsely claiming paid. Deployed journey evidence remains open.
- [ ] R028-44 [P1] Reconcile permitted session, lineup and host/payment console updates across UI and MCP, including disconnect and DELETE recovery, without exposing private payment data. Owner: coordinator; base `18116a513`. LOCAL_TESTED: participant subscription, reconnect, bounded coalescing and empty DELETE payload are covered in the 153/153 combined Vitest 3 group; session-core script passed 39 assertions. Deployed two-client proof remains open; filtered DELETE fallback timing remains a runtime check.
- [x] R028-45 [P2] Improve venue, prayer and Qibla presentation with truthful data provenance, safe sensor permissions, accessible recovery and mobile layouts. Owner: coordinator; base `18116a513`. LOCAL_TESTED: source-labelled prayer results distinguish official timetable from approximate zone, preserve source freshness and offer host retry; a 54/54 prayer/privacy group passed. Missing venue signals no longer fabricate a New venue claim; 0,0 does not trigger a mosque lookup. Both compass components now require explicit activation, clean up sensors and ignore non-absolute readings; map weather rejects incomplete provider data, offers retry and only presents a matching session forecast. A 51/51 map/compass/prayer/UI group passed. The cohesive venue surfaces, real 320/375px layout and deployed sensor/provider behavior remain open; partial worker files remain in `w-028-session-venue-1103`.
- [ ] R028-46 [P1] Remove unsupported session motivation claims and repair session back navigation using safe in-app destinations; serialize shared route changes after R028-43. Owner: coordinator; base `18116a513`. LOCAL_TESTED: curated-only motivation labels, pin-route back navigation, prayer-estimate copy and the existing AI-cost guard passed in the integrated 64/64 Vitest 3 group. Payment, scan and check-in route fallback destinations now point to the session detail; safe in-app referrer behavior is preserved. Final compiler and deployed back-navigation checks remain open.
- [ ] R028-47 [P1] Enforce existing session visibility before `getVenuePrayerContext` reads its session-only cache or uses the service role. Source review found no viewer access check; live `sessions` SELECT requires `can_view_session(id,auth.uid())` or admin. LOCAL_TESTED: 9 mocked RLS and warm-cache cases passed in the integrated 64/64 Vitest 3 group; real-role and deployed verification remain open.
- [ ] R028-48 [P1] Prevent the player prayer card's session-only localStorage fallback from showing stale private venue/prayer context after access is lost, the actor changes, or venue coordinates change. LOCAL_TESTED: the cache is now scoped by actor, session, coordinates and kickoff, legacy session-only entries are discarded, stale prayer is shown only after current access was revalidated and is labelled saved, and nearby mosque data is suppressed after a denied visibility check. Privacy/venue tests passed 40/40 and worship-analytics passed in the earlier 23/23 group with Vitest 3. Final compiler, real-RLS and deployed revocation checks remain open.

### Two-release continuation — 2026-11-04

Release 1 is R028-43 through R028-48. Owner: coordinator. Base source SHA `18116a5137cb045db8a59f257546d39310799f7c`; Release 1 commit `d278a31e88953e6418e5bdc859bd8888c3022be5` passed the full guard and was pushed to `origin/main` on 2026-11-04 (GitHub readback matched). LOCAL_TESTED: final TypeScript exited 0, combined session regressions passed 153/153, map/compass/prayer passed 51/51, and the session-core script passed 39 disposable assertions. Targeted lint remains red with 34 errors and 5 warnings matching baseline. Remaining proof: actual dirty-tree review, cohesive presentation and 320/375px checks, migration reconciliation, full push guard, GitHub/Lovable SHA match and deployed Phase D journeys. Next: resolve review findings and complete the guarded Release 1 sequence.

- [x] R028-49 [P1] Release 2 — implement authorized atomic bench and booking-capacity changes, with accessible creation/host controls, before/after preview, tier and protected-seat validation, concurrent UI/MCP parity and no eviction. Include a safe explicit Leagues Hall Back destination. LOCAL_TESTED (2026-11-04, branch `codex/028-release2-1104`): the host editor now has 44px +/− steppers (role=group, aria-labelledby, aria-live output) and a "Capacity: before → after" line; only bench, team-count and formation saves carry a capacity, so a name, link or on/off save never rewrites the host's booking capacity. Forward migration `20261104090000_session_lineup_capacity_atomic.sql` adds `host_set_lineup_settings_with_capacity`: it locks the session row first (the same lock `join_session` takes before counting), re-checks host/admin and session state, refuses any capacity below the joined+attended count (no eviction), then delegates to the shipped `host_set_lineup_settings` and writes `sessions.capacity` in one transaction. MCP `host_set_lineup` previews and returns `capacity_after` and sends the same value; `get_session_lineup` no longer returns a user id in `my_spot`. Proof: new PGlite suite 7 passed / 1 todo (occupied-seat refusal, equal-to-occupied allowed, waitlist/left/kicked not counted, a settings refusal leaves capacity untouched, non-host, ended session, 1..999), lineup group 168 passed / 1 todo, `tsc` exit 0. Remaining: the two-connection race proof needs a disposable multi-connection Postgres (recorded as `it.todo`); no tier-specific capacity rule exists in code; the Leagues console already has `BackButton fallbackTo="/compete"` and the leaders page links back to its league; deployed checks still open.
- [ ] R028-50 [P1] Release 2 — trace payment credential save through secure storage, runtime resolution and health; verify sandbox/live separation, Flex effective rails and per-product physical/digital admin/MCP controls. LOCAL_TESTED (2026-11-04, branch `codex/028-release2-1104`): the real cause of "Key absent" was that `getHitpayRailHealth` called the env-only boot check and ignored the Vault slot metadata. Added `mergeHitpayCredentialPresence` / `resolveHitpayCredentialPresence` (per-mode Vault pair, env pair fallback, `vaultPartial`, `source: vault | env | none`, per-environment presence), pointed the health RPC at it, relabelled the salt "API Salt" and printed the source plus "Vault pair incomplete". `FlexJoinSheet` renders `allowedRails` for platform leagues instead of one hardcoded HitPay branch; memberships and boosts stay HitPay-only per Amendment A2. Proof: `028-payments-health-vault` 4/4 (vault live pair, partial vault, env sandbox pair, fail-closed), the money/QR UI suite passed, `tsc` exit 0. Remaining: masked-storage and unauthorized-access proof against the deployed database, a sandbox runtime round-trip, per-product physical/digital admin and MCP controls, and the deployed health readback.
- [ ] R028-51 [P1] Release 2 — reproduce the supplied DuitNow image decoding failure; validate payload integrity, country/currency and supported merchant structures, reject ambiguous multiple codes, and add crop assistance only if necessary. OCR/upload never confirms payment. Owner: unassigned; source SHA: not implemented. Tests/proof: real supplied fixture, invalid and multiple-code controls, authorized checkout. Next: locate and safely inspect the fixture and existing validator.
- [ ] R028-52 [P2] Release 2 — prevent public display of internal article markers while retaining update idempotency; verify real sport/country/author relationships, links, approved images and factual readiness. LOCAL_TESTED (2026-11-04, branch `codex/028-release2-1104`): the public reader escaped `<` before any tag was added, so `<!-- session-facts:start -->` rendered as visible text. `renderMd` moved to `src/lib/article-markdown.ts` and now strips HTML comments before escaping; the marker stays in `body_md`, so `automation.server.ts` still updates the same block in place. Proof: `028-article-marker-leak` 4/4 (markers absent, wrapped facts kept, single/multi-line comments, escaping and link rules unchanged), `tsc` exit 0. Remaining: real sport/country/author relationships, approved images and article-engine readiness were not re-checked against the deployed data.
- [ ] R028-53 [P1] Release 2 — audit Store Brain and the existing abandonment scheduler for consent, purchase suppression, quiet hours, retries, idempotency, delivery and attribution. Keep current one-hour push and 24-hour email unless approved evidence supports a separate experiment; no unapproved discount or channel. Owner: unassigned; source SHA: audit pending. Tests/proof: synthetic recipient and provider/queue evidence. Next: map actual scheduling and send authority; do not add another scheduler.
- [ ] R028-54 [P2] Release 2 — inventory and preserve QA personas for required roles/tiers including Plus and a truly unauthenticated guest. Owner: coordinator; source SHA: not applicable. Tests/proof: redacted role/tier inventory and preview-first cleanup. Next: identify only necessary fixtures; delete nothing on name alone.
- [ ] R028-55 [P1] Release 1 — keep lineup and order-inquiry text, private links and phone numbers out of blocked WhatsApp-launch analytics while retaining the retry and clipboard behavior. Owner: coordinator; base `18116a513`, repair uncommitted. Reproduction: the blocked-launch pin failed because telemetry included the encoded caption URL; the shared launcher now omits that URL. LOCAL_TESTED: share, chat and joined-lineup regressions passed 27/27, including blocked and successful-handoff controls. Next: integrate with the reviewed tree and run the full guard; deployed handoff remains unverified.
- [ ] R028-56 [P1] Release 1 — reconcile host and payment consoles when RLS-filtered DELETE events are missed, without background full-session reads or false view counts for unidentified payment deletes. Owner: session_realtime and coordinator; base `18116a513`, repair in progress. Proof required: behavioral timer, hidden-tab, cleanup and unidentified-delete controls, plus deployed two-client verification. Next: reproduce and review the scoped patch.
- [ ] R028-57 [P2] Release 1 — distinguish unavailable mosque-directory lookups from a genuine empty result, use a short failure cache and provide truthful retry; preserve old ambiguous cached rows without asserting they prove no results. Owner: session_join and coordinator; base `18116a513`, repair in progress. Proof required: failure, empty, retry and cache controls; deployed provider evidence remains open. Next: reproduce and review server/UI changes.
- [ ] R028-58 [P1] Release 1 — do not claim a WhatsApp caption or order inquiry was copied until the clipboard operation succeeds; preserve a usable retry and recoverable text on denial. Owner: coordinator; base `18116a513`, source inspection found an unawaited clipboard promise in the shared fallback. Proof required: rejected/missing clipboard and successful copy with launch denial, and browser handoff. Next: write a behavioral reproducer and repair the fallback.
- [ ] R028-59 [P1] Release 1 — invalidate or key the server prayer cache by the current authorized session's kickoff and venue inputs so edits do not return the prior venue/time for 15 minutes. Owner: coordinator; base `18116a513`, existing session-id-only cache found during review. Proof required: warm cache followed by venue/kickoff edit and an unauthorized viewer control; live RLS remains Phase D. Next: trace the visibility projection and add a focused reproduction.

- [ ] R028-60 [P1] Preserve the private link-invite flow when an authenticated existence probe is RLS-hidden before token redemption. Owner: coordinator. LOCAL_TESTED: invite decision and access-state tests 16/16; no RLS widening. Still required: route-level browser/RLS proof on the published SHA.
- [x] R028-61 [P1] Restore the preview-auth A-B-A broker revision guard removed by the later Lovable change and fail closed for stale/failed checkout rail and DuitNow QR refreshes without making background checks flicker. Owner: coordinator. LOCAL_TESTED: integrated auth, checkout QR and WhatsApp regressions passed 4 files / 38 tests. Final guard and sandbox/browser proof remain open.

## Phase R evidence — 2026-11-05

Only the repairs actually verified in this session are ticked. LOCAL_TESTED / LIVE_DB_PROVEN, never deployed proof.

| Task | Proof | Evidence |
|---|---|---|
| R028-45 | LOCAL_TESTED | map lane: venue/location 1/1, prayer-window pills 6/6, weather+AQI 6/6; prayer pills mounted role-guarded (029-session-prayer-mount 5/5) |
| R028-49 | LOCAL_TESTED + LIVE_DB_PROVEN | PGlite 17/17, real-PG17 two-connection 2/2, 023/027 lineup suites 157/157; `20261104090000` + `20261104110000` applied and tracked live |
| R028-61 | LOCAL_TESTED | preview-auth A–B–A guard restored at `2f6493083`; `preview-auth-storage-race` 5/5; guard output reports the guard intact |

Still open, with their real gate: the remaining R028 rows are separate repairs not implemented this session, or Phase C/D live proof that needs a confirmed deployed SHA. None is claimed.

## R99 — 2026-11-28 owner browser annotations (Spec028 + staged Spec038)

- [x] R028-62 [P1] **Kit price / authenticated quote** — Verify missing 038 welcome-view/reward-RPC production dependencies, reuse the installed 028 eligibility rule only on explicit missing view, and prove no issued reward can be silently lost by missing-RPC fallback. SOURCE_TESTED (R99, 6 targeted new tests + existing quote resolver and reward tests); LIVE_ACCOUNT_VERIFY still open. Evidence: `evidence/r99-three-browser-annotations-20261128.md`. SQL 038 migration cutover remains separate and blocked on independent review.
- [x] R028-63 [P1] **PDP product payment methods** — Render real saved+globally selected methods separately from server-authorized payment rails, remove the large checkout pause banner at all breakpoints, never use informational selections to authorize checkout or invent provider readiness. SOURCE_TESTED (R99 payment UI and authority tests); DEPLOYED_PUBLIC_VERIFY remains open. Evidence: `evidence/r99-three-browser-annotations-20261128.md`.
- [x] R028-64 [P1] **Admin payment controls Sandbox/Live + realtime** — Show server-derived mode, same audited preview→confirm source, clean up Realtime channel, fallback to 15-second read after disconnect; keep global vs product vs provider state distinct. SOURCE_TESTED (R99 admin event and existing saved-toggles tests); DEPLOYED_ADMIN_TWO_CLIENT_VERIFY remains open. Evidence: `evidence/r99-three-browser-annotations-20261128.md`.
- [x] R028-65 <!-- SUPERSEDED 2026-12-06: retired per the sandbox acceptance plan; the publish #10 live sandbox chain (order fe70c4c3: RM35 checkout, payment webhooks 07:26/07:36 UTC, RM10 partial refund 23:28 UTC, signature-verified partially_refunded webhook, refund_requests settled) replaces per-revision reproof. --> [P1] **R99 live acceptance** — Verify exact served commit fingerprint; signed-out+signed-in kit quote/discount, no visible pause-banner, correct product methods at 375/390/430/768/1280, Sandbox/Live status on authenticated admin, two-client DB-backed updates, console/network and payment acceptance remains false. Owner credential-based proof required to close authenticated-only checks.


## Phase 1: Convergence (R104 - 2026-11-28; payment scope)

Historical baseline: `6b9d4e53d` (2026-11-26), `3f45d4219` (R34 manual-mode restriction), `b7d22b509` (R100), `b78c91a2f` (R102), `fe32eb306` (R103). Preserve all existing tasks and release evidence; this focused audit does not certify the entire feature.

- [x] T118 [P0] FR-028-008 / T016: restore explicit typed `GO LIVE REAL MONEY` on the global mode preview, destructive styling and unchanged actor/revision/confirmation-token authority shared by UI and MCP. SOURCE_TESTED; owner browser acceptance open.
- [x] T119 <!-- SUPERSEDED 2026-12-06: retired per the sandbox acceptance plan; the publish #10 live sandbox chain (order fe70c4c3: RM35 checkout, payment webhooks 07:26/07:36 UTC, RM10 partial refund 23:28 UTC, signature-verified partially_refunded webhook, refund_requests settled) replaces per-revision reproof. --> [P0] FR-028-003 / FR-028-101: restore enabled/configured manual payment rails in Sandbox using isolated test destinations, receipt/OCR and approval evidence; do not expose real bank or WhatsApp destinations, fulfil live stock, grant live entitlements, or weaken pending-attempt exclusivity. Cover paid physical/digital carts, guest and signed-in paths, replay, failed proof, mode switch and duplicate provider events. Current R102 runtime explicitly holds both manual rails.
- [x] T120 <!-- SUPERSEDED 2026-12-06: retired per the sandbox acceptance plan; the publish #10 live sandbox chain (order fe70c4c3: RM35 checkout, payment webhooks 07:26/07:36 UTC, RM10 partial refund 23:28 UTC, signature-verified partially_refunded webhook, refund_requests settled) replaces per-revision reproof. --> [P0] Reconcile the platform-wide Live release authority with the existing owner-confirmed mode command. Require provider and native DB evidence for each released rail/domain, exact order mode binding, and no release of unresolved membership/boost/competition paths. Do not activate real payments during an automated audit.
- [x] T121 [P1] FR-028-111 / T116: retain verified checkout controls during background revalidation, silently disable stale actions, keep initial skeleton and actionable failure/retry, immediately clear stale bank QR when authority changes. SOURCE_TESTED; two-client browser and reconnect proof open.
- [x] T122 [P1] Expose control-plane configuration and effective readiness separately in the admin and shared MCP read model; never misreport an existing configured rail as missing configuration or claim it is transactable while held. SOURCE_TESTED; native production config/readiness comparison recorded.
- [x] T123 <!-- SUPERSEDED 2026-12-06: retired per the sandbox acceptance plan; the publish #10 live sandbox chain (order fe70c4c3: RM35 checkout, payment webhooks 07:26/07:36 UTC, RM10 partial refund 23:28 UTC, signature-verified partially_refunded webhook, refund_requests settled) replaces per-revision reproof. --> [P0] Verify exact served fingerprint and perform authenticated two-client checkout/admin/MCP sync, mode switch and manual review in a properly isolated rehearsal; close only on real evidence. Preserve historical orders and existing R103 recovery behavior.


## R105 - Store payment parity continuation

- [x] T119a [P0] Native Store rail authorization and isolated manual claim/approval for both environments; guest and member checkout integration. NATIVE_ROLLBACK_PROVEN; migration 20261128161000 installed. See evidence/r105-store-payment-mode-parity-20261128.md.
- [x] T119b/T120/T123 <!-- SUPERSEDED 2026-12-06: retired per the sandbox acceptance plan; the publish #10 live sandbox chain (order fe70c4c3: RM35 checkout, payment webhooks 07:26/07:36 UTC, RM10 partial refund 23:28 UTC, signature-verified partially_refunded webhook, refund_requests settled) replaces per-revision reproof. -->: Exact served R105 source, actual authenticated browser and provider acceptance, failed receipt retry and other-domain parity remain separately tracked. Never claim real provider settlement from synthetic rollback proof.


## Phase 2: Convergence (R107 - payment product controls and synchronization)

- [x] T124 [P1] FR-028-004/111: distinguish healthy background revalidation from real read failure; quiet admin control updates and preserve revision-bound authority. SOURCE_TESTED.
- [x] T125 [P0] FR-028-101/103/111: one-click single-product rail control, exact audited confirmation, true runtime readiness and last-method UI protection; subscribe to all quoted product updates on guest/member checkout. SOURCE_TESTED (52 targeted tests). Evidence: evidence/r107-product-realtime-20261128.md.
- [x] T126 <!-- SUPERSEDED 2026-12-06: retired per the sandbox acceptance plan; the publish #10 live sandbox chain (order fe70c4c3: RM35 checkout, payment webhooks 07:26/07:36 UTC, RM10 partial refund 23:28 UTC, signature-verified partially_refunded webhook, refund_requests settled) replaces per-revision reproof. --> [P1] Confirm exact deployed R107 build and actual authenticated two-client on/off and checkout propagation; measure p95 against FR-028-111. Other-domain and provider acceptance remain T120/T123.


## Phase 3: Convergence (R108 - previous checkout lifecycle)

- [x] T127 [P0] FR-028-014/101/102: distinguish closed isolated Sandbox test orders with historical pending provider records from active payable attempts; retire only the exact local identity and reopen normal checkout. Preserve historical ledger and unresolved live holds. SOURCE_TESTED.
- [x] T128 [P1] Completed previous order: explicit new checkout path, no automatic redirect or duplicate payment, concise customer recovery wording. SOURCE_TESTED. Evidence: evidence/r108-checkout-recovery-20261128.md.
- [x] T129 <!-- SUPERSEDED 2026-12-06: retired per the sandbox acceptance plan; the publish #10 live sandbox chain (order fe70c4c3: RM35 checkout, payment webhooks 07:26/07:36 UTC, RM10 partial refund 23:28 UTC, signature-verified partially_refunded webhook, refund_requests settled) replaces per-revision reproof. --> [P0] Exact served R108 and authenticated real browser new-checkout/recovery/payment-option acceptance; live terminal provider reconciliation remains separate from Sandbox isolation.


## Phase 4: Convergence (R109 - cart quantity and server synchronization)

- [x] T130 [P0] Owner cart quantity exact acknowledgement, optimistic update/rollback, mutation and quote fences, quantity limits, aligned bag badge. SOURCE_TESTED; native authenticated quantity rollback proof. Evidence: evidence/r109-cart-quantity-20261128.md.
- [x] T131 [P1] Existing owner-only realtime change hint includes cart and shipping checkout; native trigger rehearsal rollback proven. SOURCE_TESTED; deployment and real two-client acceptance remain open.
- [x] T132 <!-- SUPERSEDED 2026-12-06: retired per the sandbox acceptance plan; the publish #10 live sandbox chain (order fe70c4c3: RM35 checkout, payment webhooks 07:26/07:36 UTC, RM10 partial refund 23:28 UTC, signature-verified partially_refunded webhook, refund_requests settled) replaces per-revision reproof. --> [P0] Verify R109 served fingerprint, installed trigger and real authenticated cart +/- and badge/checkout across all buyer types; resolve seven baseline failing suites before declaring full store readiness.


## Phase 5: Convergence (R110 - quiet commerce and validation)

- [x] T133 [P0] Cart and guest checkout retain confirmed pricing during same-request background refresh; show truthful provisional item subtotal during new quote, no mixed-currency sum. Shared MY/SG postal-format validation before member/guest creation identity and server write. SOURCE_TESTED.
- [x] T134 [P1] Concurrent independent cart/quote reads; positive admin order acknowledgement and exact detail response; maintain authoritative final quote, entitlement guards, CAS and retry safety. SOURCE_TESTED.
- [x] T135 <!-- SUPERSEDED 2026-12-06: retired per the sandbox acceptance plan; the publish #10 live sandbox chain (order fe70c4c3: RM35 checkout, payment webhooks 07:26/07:36 UTC, RM10 partial refund 23:28 UTC, signature-verified partially_refunded webhook, refund_requests settled) replaces per-revision reproof. --> [P0] Close remaining membership/catalogue baseline failures; verify R110 served source, measure p75 INP/p95 request and synchronization, exercise all buyer types and admin on isolated Sandbox, verify Live provider credentials/rails without unauthorized real charges. Evidence: evidence/r110-quiet-commerce-20261128.md.


## Phase 6: Convergence (R111 - mode transition, QR and OCR parity)

- [x] T136 [P0] FR-028-004/101/102/111: reproduce production QR route error and implement order-bound mode-change hold with local retry/recovery, stale destination suppression, both direction and guest/member coverage; shared competition QR query containment. SOURCE_TESTED.
- [x] T137 [P0] FR-028-005/106: exact verified configured merchant QR as separate authenticated administrator-only Sandbox preview; keep synthetic payment destination isolated. Shared receipt guidance, bounded OCR status/confidence, no automatic approval, exact settled receipt recovery. SOURCE_TESTED (225/225 selected tests; 25 files). Evidence: evidence/r111-payment-mode-ocr-recovery-20261128.md.
- [x] T138 <!-- SUPERSEDED 2026-12-06: retired per the sandbox acceptance plan; the publish #10 live sandbox chain (order fe70c4c3: RM35 checkout, payment webhooks 07:26/07:36 UTC, RM10 partial refund 23:28 UTC, signature-verified partially_refunded webhook, refund_requests settled) replaces per-revision reproof. --> [P0] Verify exact served R111 revision, authenticated owner/member/guest Sandbox checkout and two-client switch in both directions, configured QR replacement/revocation, real OCR provider acceptance, full domain matrix and p95 sync. Preserve R101 owner-selected realtime-only configuration and reconnect/focus reconciliation. Resolve T120/T123/T126/T129/T135 before full release certification.

## Phase 6: R112 - automatic untouched-checkout continuity
- [x] T139 [P0] Source implement server-authorized Sandbox-to-Live draft rebinding and member/guest realtime rail UX; preserve original creation receipt and order identity. SOURCE_TESTED.
- [x] T140 [P0] Rehearse migration rollback, verify binding/ACL/duplicate/receipt protections and selected component regressions (49/49). SOURCE_TESTED; native target behavior not certified.
- [x] T141 <!-- SUPERSEDED 2026-12-06: retired per the sandbox acceptance plan; the publish #10 live sandbox chain (order fe70c4c3: RM35 checkout, payment webhooks 07:26/07:36 UTC, RM10 partial refund 23:28 UTC, signature-verified partially_refunded webhook, refund_requests settled) replaces per-revision reproof. --> [P0] Obtain explicit migration approval, complete full protected gate and independent review, apply/verify migration before application deployment, certify authenticated two-client and all five customer journeys/admin sync, provider acceptance and p95 latency. Evidence: evidence/r112-checkout-mode-continuity-20261128.md.

## Phase 6: R113 - six annotations, stable payment controls
- [x] T142 [P0] Separate selected merchant rails from fresh authorized rails in member/guest checkout; product/global toggle invalidation, stable layout, compact hold, stale QR prevention, direct owner QR preview, receipt busy feedback. SOURCE_TESTED.
- [x] T143 [P0] Membership stable labels and current v2 provider mode/lease tests, scoped order invalidation. 153/153 selected regression tests; no new migration.
- [x] T144 <!-- SUPERSEDED 2026-12-06: retired per the sandbox acceptance plan; the publish #10 live sandbox chain (order fe70c4c3: RM35 checkout, payment webhooks 07:26/07:36 UTC, RM10 partial refund 23:28 UTC, signature-verified partially_refunded webhook, refund_requests settled) replaces per-revision reproof. --> [P0] Finish provider-confirmed started-test-order reconciliation and safe Live re-entry, independent review, guarded merge/publish/fingerprint, all five buyer journeys plus admin/two-client switch/toggles, real OCR, provider parity and p95. Evidence: evidence/r113-stable-checkout-20261128.md.

## Phase 6: R114 - receipt content, official branding and repeat purchase
- [x] T145 [P0] Server-validated store receipt before review claim, rejection/re-upload for guest/member and official provider payment logos/merchant partner disclosure. SOURCE_TESTED.
- [x] T146 [P0] Different-quote repeat purchase with preserved prior checkout and original identity recovery; 69/69 final focused tests, broad baseline failures separately reproduced. SOURCE_TESTED.
- [x] T147 <!-- SUPERSEDED 2026-12-06: retired per the sandbox acceptance plan; the publish #10 live sandbox chain (order fe70c4c3: RM35 checkout, payment webhooks 07:26/07:36 UTC, RM10 partial refund 23:28 UTC, signature-verified partially_refunded webhook, refund_requests settled) replaces per-revision reproof. --> [P0] Finish environment-scoped started payment group, webhook/settlement fences, genuine OCR and provider acceptance, baseline fixes, protected release and exact deployed proof, all buyer and admin journeys incl membership and two-client synchronization. Evidence: evidence/r114-receipt-branding-repeat-checkout-20261128.md.

## Phase 6: R115 - seven owner annotations, checkout UX and merchant order operations
- [x] T148 [P1] R115-01/02/03: premium checkout recovery, scoped commerce footer, route preload and stable skeleton; preserve exact identity and fresh server quote. Focused recovery, chrome and checkout tests.
- [x] T149 [P1] R115-04/05: staff-only actionable order count and storefront merchant shortcut, personal history separate, role/actor fenced realtime. Focused role and count tests.
- [x] T150 <!-- SUPERSEDED 2026-12-06: retired per the sandbox acceptance plan; the publish #10 live sandbox chain (order fe70c4c3: RM35 checkout, payment webhooks 07:26/07:36 UTC, RM10 partial refund 23:28 UTC, signature-verified partially_refunded webhook, refund_requests settled) replaces per-revision reproof. --> [P0] R115-06/07: reuse merchant order detail/actions across buyer/product types; truthful pending and receipt states; mobile controls, guest/free, contact authorization, no unverified settlement. Focused status and merchant tests.
- [x] T151 <!-- SUPERSEDED 2026-12-06: retired per the sandbox acceptance plan; the publish #10 live sandbox chain (order fe70c4c3: RM35 checkout, payment webhooks 07:26/07:36 UTC, RM10 partial refund 23:28 UTC, signature-verified partially_refunded webhook, refund_requests settled) replaces per-revision reproof. --> [P0] Protected merge/deploy and exact fingerprint, all five buyer and admin journeys, provider and OCR, cross-mode started-payment reconciliation, two-client realtime, conversion baseline/performance evidence; retain T147 and earlier open gates. Evidence: evidence/r115-seven-owner-annotations-20261128.md.

## Phase 6: R116 - payment authority regression convergence
- [x] T152 [P0] Reproduce and repair obsolete baseline authority tests with stronger current contracts, exact saved-order reconciliation link. 48/48 focused, 465 passed/7 skipped broad, 42/42 final UI. SOURCE_TESTED.
- [x] T153 <!-- SUPERSEDED 2026-12-06: retired per the sandbox acceptance plan; the publish #10 live sandbox chain (order fe70c4c3: RM35 checkout, payment webhooks 07:26/07:36 UTC, RM10 partial refund 23:28 UTC, signature-verified partially_refunded webhook, refund_requests settled) replaces per-revision reproof. --> [P0] R116 exact protected gate/merge and served fingerprint; R115 pending publish confirmation; real provider/OCR, skipped native DB proofs, all five buyer and admin, two-client synchronization and cross-mode successor from evidence/r116-payment-authority-regressions-20261129.md. Keep T147/T150/T151 open.

## Phase 6: R117 - merchant work-count parity and verified release continuation
- [x] T154 [P1] R115-04/06/07: shared authorized global live/free store work count and consistent local physical action statuses; red-green selected source tests 40/40. SOURCE_TESTED.
- [x] T155 <!-- SUPERSEDED 2026-12-06: retired per the sandbox acceptance plan; the publish #10 live sandbox chain (order fe70c4c3: RM35 checkout, payment webhooks 07:26/07:36 UTC, RM10 partial refund 23:28 UTC, signature-verified partially_refunded webhook, refund_requests settled) replaces per-revision reproof. --> [P0] Exact compiler, protected merge and runtime proof for R117; R116 runtime fingerprint; remaining QA fixtures, full buyer/admin write and two-client test matrix, native DB, provider/OCR, cross-mode architecture. R115 fingerprint verified; no blanket acceptance. Evidence: evidence/r117-merchant-work-count-parity-20261129.md.
