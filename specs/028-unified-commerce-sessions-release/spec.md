# Spec 028 — Feature Specification

Severity: P0 money/security/crash · P1 core journey · P2 polish. Source tags per OWNER_INPUT.md.

## A. Multi-rail payment engine
- **FR-028-001 (P0, UP)** Settings authority is `hitpay_settings` + `hitpay_secret_meta` + Vault. API exposes `active_mode` (DB column `mode`). Secrets are write-only; reads return only masked last-4 ("Saved Key: ****da95").
- **FR-028-002 (P0, UP)** Runtime selector fails closed: missing key/salt for the active mode → HitPay rail unavailable, never falls back to the other mode. Webhook verifies active salt, then standby salt (cutover), constant-time compare.
- **FR-028-003 (P0, live defect G4)** A rail is offered only when enabled AND configured: `hitpay_ready`, `duitnow_ready`, `whatsapp_ready` computed in the DB projection. Admin shows amber "Enabled · Not configured".
- **FR-028-004 (P1)** Checkout, memberships and league-entry rails update via realtime ≤ 2 s; on channel error the hook refetches every 15 s until resubscribed.
- **FR-028-005 (P0)** DuitNow proof: upload to private storage, OCR (reuse existing AI-vision pattern), status `pending_review`; never auto-paid; queue sorts Elite, Pro, then others, then oldest first.
- **FR-028-006 (P0)** Approve uses the same paid compare-and-set path as the webhook (stock, entitlements, Honours identical). Reject requires a note ≥ 5 chars. Both need a confirm token and are audited.
- **FR-028-007 (P1)** Payment Command Center: Master Telemetry Header, Domain Flexibility Matrix 3×3, dual 3-secret cards, WhatsApp & DuitNow setup, Live Transaction & Webhook Stream.
- **FR-028-008 (P0)** Live switch owner-gated: typed phrase `GO LIVE REAL MONEY` + successful live credential probe; otherwise refused with `[hitpay_live_probe_failed]`.
- **FR-028-009 (P0)** Every rail/secret/mode/domain mutation writes `admin_audit_log` action `payment.*` (not `payment_audit_logs`, whose `payment_id` is NOT NULL).

## B. Buyer journey
- **FR-028-010 (P1)** Catalog chips All / Physical Gear / Digital Drills / Community Free / Member Exclusive, 250 ms debounced search, designed empty state.
- **FR-028-011 (P1)** PDP: gallery + optional video (poster, muted, playsinline), variant chips, "Notify Me" at zero stock (existing restock mechanism only), tier price from server, FAQ, JSON-LD Product/Offer, OG tags.
- **FR-028-012 (P1)** Pillar Guarantee card only if `metadata.pillar_guarantee_approved = true` (D5). No AggregateRating without real reviews.
- **FR-028-013 (P1)** Cart drawer shows server quote: subtotal, tier discount, shipping, free-shipping meter, Honours earned line. No client arithmetic for money.
- **FR-028-014 (P0)** Checkout: guest or signed-in; rails filtered by `*_ready` AND domain rules; digital-only carts → HitPay only.
- **FR-028-015 (P1)** Confirmation: order number, tracking QR, downloads (entitlements), WhatsApp support, guest claim CTA.
- **FR-028-016 (P1)** Universal async button lifecycle (idle → pending → success / error) with idempotency key; no double submit.
- **FR-028-017 (P0)** No client-side money truth: totals = `calculateCommerceQuote` + `hashCommerceQuote`; client sends only `{ items: [{ variant_id, quantity }], promo_code? }`.

## C. MCP
- **FR-028-020 (P1)** Five tools: `admin_create_advanced_product`, `admin_attach_product_video`, `admin_generate_pillar_copy`, `admin_broadcast_product_launch`, `admin_get_store_analytics` (schemas in contracts).
- **FR-028-021 (P1)** Registry 150 → 155; parity: every tool maps to an existing server function; no duplicate logic.
- **FR-028-022 (P0)** Every MCP mutation: plan hash + 15-min single-use confirm token + `store_audit_log` row (actor, timestamp, diff hash).
- **FR-028-023 (P1)** Session control parity matrix host / player / admin / staff (incl. staff links); missing tools become BACKLOG rows with exact names, not silent gaps.

## D. Admin operations
- **FR-028-030 (P1)** Realtime orders: new order → ding + row flash; mute toggle persisted; reduced motion → no flash animation, badge only.
- **FR-028-031 (P0)** Server-enforced transitions: pending→paid (payment path only), paid→production lock (optional step), paid/locked→packed, packed→shipped (requires carrier + tracking_number), shipped→delivered; cancel/refund via existing paths.
- **FR-028-032 (P1)** J&T tracking: `carrier='jnt'`, `tracking_url` built from the verified official J&T Malaysia tracking URL pattern.
- **FR-028-033 (P1)** Buyer notified (existing email/push) on paid, shipped, delivered; idempotent per transition.
- **FR-028-034 (P2)** Packing slip A4 + 80 mm thermal: SKUs, QR, address, notes, signature line.
- **FR-028-035 (P1)** Live SQL analytics: GMV/net vs previous period, AOV, UPT, funnel from `analytics_events.name`, top + low stock, guest→registered.
- **FR-028-036 (P2)** Mission Control feel: live counters, skeletons, timestamps "updated 3 s ago".

## E. Sessions / Arena
- **FR-028-040 (P0, R1)** Public session detail never requires `SUPABASE_SERVICE_ROLE_KEY` on the client path; failures are section-scoped, never whole-page.
- **FR-028-041 (P0, R2)** Signed-out views never call authenticated-only `session_match_state` reads (D7).
- **FR-028-042 (P1)** `session_lineup_spots` realtime (M3); roster + lineup update ≤ 2 s.
- **FR-028-043 (P1)** Bench SUB control + quick toggle obeying `view.positionLimits.SUB`.
- **FR-028-044 (P1)** `HostSurfaceGuideSlot` not rendered on public recap/payment surfaces.
- **FR-028-045 (P1)** Review link `/session/<slug>/review` + WhatsApp click-to-chat share.
- **FR-028-046 (P2)** Team-sheet drawer + read-only spectator mirror.
- **FR-028-047 (P1)** Arena layout portrait stacked / landscape 3-col, safe areas, 44 px targets, 320 px minimum, `ArenaDigits` clamp.
- **FR-028-048 (P2)** Quick Kickoff card on host page.
- **FR-028-049 (P2)** Poll → WhatsApp share util `sharePollToWhatsApp`.
- **FR-028-050 (P2)** Chat delivery states: sending / sent / failed + retry.
- **FR-028-051 (P0)** QR check-in nonce, `host_attested` badge, XP only from `attended_at`.
- **FR-028-052 (P1)** Prayer times / Overpass calls: auth where required, timeout 8 s, cached fallback, 429 back-off, friendly empty state.

## F. Comms compliance
- **FR-028-060 (P0)** WhatsApp transactional module behind flag (default OFF), requires opt-in record + Meta template + daily cap.
- **FR-028-061 (P1)** Auto review link to session participants' opted-in numbers after session end (gated by FR-060).
- **FR-028-062 (P0)** Campaigns: documented opt-in, opt-out link honoured within one send, quiet hours 22:00–08:00 MYT, preview + confirm token approval, per-user frequency cap.
- **FR-028-063 (P1)** Push/FCM path verified (D6); defects only.
- **FR-028-064 (P2)** Reminders idempotent, respect quiet hours.

## G. Marketplace exports
- **FR-028-070/071 (P1)** TikTok and Shopee workbooks match owner templates exactly (sheet names, header rows, column order, required fields).
- **FR-028-072 (P1)** Photos as public 1200 px links in image columns.
- **FR-028-073 (P1)** Parcel weight/dimensions from `product_parcels` when applied, else `products.metadata.parcel`.
- **FR-028-074 (P1)** Preflight panel + "Rejected" sheet with reasons; `templateStatus` `tiktok.v2` / `shopee.v2`.
- **FR-028-075 (P1)** Feeds exclude inactive, zero-price, deleted variants and products without a 4:5 ≥ 1200 px main image.

## H. Phase C carry-over
- **FR-028-080** Bot-sync 4 Lovable commits first. **FR-028-081** Dispose + apply 9 unapplied + 3 new migrations chronologically with read-back. **FR-028-082** Review diffs by lane. **FR-028-083** Push via guard, Lovable sync, owner publish.

## I/J. Verification
- **FR-028-090** FCM plan (D6). **FR-028-091** Phase D lanes + Mission Control score + EXIT rule. **FR-028-092** T038 live half + prayer/Overpass bug calls.

## NFRs
- NFR-1 Mobile-first 375 px; CLS ≤ 0.1 at 375/390/430/768; LCP ≤ 2.5 s on live mobile profile.
- NFR-2 WCAG 2.2 AA; 44 px targets; focus rings; `prefers-reduced-motion` honoured.
- NFR-3 Security: RLS + explicit GRANTs; SECURITY DEFINER with `set search_path = ''`; service_role-only admin RPCs; secrets never in client bundles or logs.
- NFR-4 Resilience ("live 24/7"): realtime reconnect with back-off, section-level error boundaries, idempotent mutations, no unhandled promise.
- NFR-5 Error contract `[code] message — hint` everywhere.
- NFR-6 Vocabulary: Honours, clubs, display_name, features.

## Success criteria
SC-1 0 unusable rails (REAL_DB+DEPLOYED). SC-2 rail toggle ≤ 2 s. SC-3 0 whole-page boundaries on sessions. SC-4 155 MCP tools, 100 % audited. SC-5 workbook parity 100 %. SC-6 Mission Control ≥ 80, P0/P1 = 0.

## Out of scope
See PRD non-goals.


## K. Amendment A1 (2026-10-31 17:28) — rail scoping, per-product rails, all digital types, DuitNow QR control
Append-only. Where A1 conflicts with an earlier line, A1 wins and the earlier line is marked SUPERSEDED here (text above is kept).
- **SUPERSEDED in FR-028-014:** "digital-only carts → HitPay only". New rule: digital store products may use HitPay, WhatsApp and DuitNow QR + OCR, per FR-028-101.
- **FR-028-100 (P0)** HitPay-only domains: **memberships, boosts (Boost XP = `product_kind='power_up'`), flex_league, team_league**. The server refuses any other rail with `[rail_not_allowed_for_domain]`, even if `domain_rules` says otherwise. The admin matrix shows these cells locked ("HitPay only · owner rule"). Live today (2026-10-31): `domain_rules` has only `store`, `memberships`, `flex_league`; memberships allows DuitNow and flex_league allows DuitNow and WhatsApp. That is a DEFECT that M4 fixes.
- **FR-028-101 (P0)** Store products = physical, digital (any type) and free. Each paid store product has three toggles: HitPay, WhatsApp, DuitNow QR + OCR (`products.payment_rails`, default all on). Rails are saved server-side, audited, and change in realtime on the PDP and checkout.
- **FR-028-102 (P0)** Effective rails for a cart = ready rails (FR-003) ∩ the domain rule ∩ every item's `payment_rails` ∩ (HitPay only if any item is `power_up`). If the result is empty, checkout is refused with `[no_common_payment_rail]`, and the UI lists the items that limit it and offers "split into two orders". Computed only on the server; the client only renders.
- **FR-028-103 (P0)** A paid, active product cannot have all three rails off (`[product_needs_a_rail]`). A product with price 0 has no rails and uses the free-claim flow (`free_claim_limit`).
- **FR-028-104 (P1)** Every digital type, delivered only after "paid" (HitPay webhook or admin Approve & Fulfil):
  - file: PDF, ebook, photo/photo pack, audio, video, template, zip;
  - link: `external_link`, revealed only after paid;
  - code: license key, voucher or redeem code, one code per unit, assigned atomically;
  - bundle of the above.
  The digital type is stored in `products.metadata.digital_type`. Executables and scripts are never allowed.
- **FR-028-105 (P0)** WhatsApp and DuitNow orders for digital products stay `pending_review`. Nothing is downloaded, revealed or assigned before approval. Approval uses the same paid compare-and-set path (FR-006).
- **FR-028-106 (P0)** Owner has full control of the store DuitNow QR. Upload any DuitNow QR image (PNG/JPG/WEBP ≤ 5 MB). The server decodes and verifies it with the existing `src/lib/payment-qr-verify.server.ts` (checksum, Malaysia, real provider). Preview shows the decoded merchant name, then the owner confirms. Replace any time; old QRs are kept in history with one-click restore; removing the QR makes `duitnow_ready=false` instantly. Audited as `payment.duitnow_qr_*`.
- **FR-028-107 (P1)** MCP parity: `admin_create_advanced_product` accepts `payment_rails` and `digital_type`. New tools `admin_set_product_payment_rails` and `admin_set_store_duitnow_qr` (preview → confirm token → audit). The registry target changes from 155 to **157** (SC-4 amended).


---
## §L Amendment A2 (2026-10-31 17:49) — see `amendments/A2-league-rails-instant-sync.md`
- FR-028-108 Flex + Team League: HitPay · WhatsApp · DuitNow QR+OCR with standalone domain toggles (SUPERSEDES FR-028-100 for these two domains).
- FR-028-109 Memberships + Boost XP: HitPay only (locked).
- FR-028-110 League manual payments: pending_review → Approve & Fulfil via paid CAS → entry active.
- FR-028-111 Instant sync ≤ 2 s p95 for every payment toggle, backend + frontend; server re-validates.


## R111 clarification — Sandbox/Live checkout continuity and OCR
- FR-028-004/111: server events and reconnect/focus reconciliation remain authoritative (R101 owner-selected no fixed configuration poll); recover from transport errors locally, never crash the whole checkout, measure p95 separately.
- FR-028-005/106/101/102: a checkout remains bound to its original environment. Global mode mismatch must deny new payment attempts and show explicit recovery instead of a generic pause. Sandbox repeats receipt capture, advisory OCR feedback and review UX, without real settlement. A verified administrator who owns a Sandbox order may explicitly preview the exact verified Live QR separately; it cannot be the Sandbox payment destination or be returned to ordinary customers/guests. Clear stale QR/preview on authority change. OCR confidence is advisory, not payment approval; an already-settled proof directs to the saved order.

## R112 clarification - checkout continuity
An active, untouched Sandbox Store draft follows server-authorized Live settings in place without recreating the order or requiring a page reload. Preserve creation evidence, quote and order ID, fence payment actions by mode/revision and refuse reclassification once a payment or proof exists. Remove customer-facing standalone environment chips and technical mode-change copy; retain truthful test-payment disclosure and administrator mode controls. Existing Live obligations must never be converted to simulated obligations. Validate both customer surfaces and admin/customer synchronization before production certification.
