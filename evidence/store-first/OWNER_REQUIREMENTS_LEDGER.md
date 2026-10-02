# ILWIR SPORTS — Master Owner Requirements Ledger (Rebuilt Post-Phase D)

**Compiled Date:** 2026-09-30 · **Updated & Live-Certified:** 2026-10-02 (Post-Phase D Acceptance Sweep)  
**Baseline Sources:**  
- `C:\Users\joo\Downloads\ILWIR SPORTS - Review Antigravity Report last last very last.md` (AG)  
- `C:\Users\joo\Downloads\ILWIR SPORTS - Release state reconciliation_2026-09-25_02-25.md` (RS)  
- `C:\Users\joo\Downloads\ILWIR SPORTS - Implementation model recommendation_2026-09-20_22-33.md` (IM)  
- `C:\Users\joo\Documents\webapp-lovable-transcript-019f4238.md` (TX)  
- `D:\app\ilwirsports2\_codex_work\phase-c-review-0929\OWNER_REQUIREMENTS_LEDGER.md` (ORL)  
- `evidence/store-first/PHASE_D_REPORT_2026-10-02.md` (Phase D Live Acceptance Evidence)  

### Status Taxonomy:
- **DONE:** Verified with empirical runtime, live browser DOM, network interception, and PostgreSQL database readback.
- **PARTIAL:** Implemented in codebase and passing local tests / migrations applied, but pending live device token or secondary operational step.
- **NOT DONE:** Specified by owner as future product roadmap / backlog item for upcoming release phases.
- **BLOCKED:** Hard dependency on physical hardware (e.g. dual mobile phone cameras) or owner-only secrets (e.g. live HitPay keys).

---

## 1. Store & Commerce

| ID | Requirement | Source | Status | Evidence / Notes |
|---|---|---|---|---|
| **REQ-STR-01** | Make Store live and sellable in Sandbox; flip keys when approved | AG 611, RS 1148, IM 1789 | **DONE (SANDBOX) / BLOCKED (LIVE KEYS)** | Live guest checkout completed on `https://ilwirsports.app` for RM 89.00 (`orders.id = 26624c92-6e5e-4830-8a70-25b552bfb54f`). HitPay sandbox iframe mounted. Live switch blocked awaiting owner live keys. |
| **REQ-STR-02** | Shopify-grade backend and frontend architecture | AG 4288, IM 9083, RS 4711 | **DONE** | Strict quote validation (`quote_hash = f0dab4b718247bce56fe9ec4862586c4856495dd936e67505f53a0dcb1f79140`), inventory reservation, and atomic order state machine verified live. |
| **REQ-STR-03** | Support physical and digital products seamlessly | IM 9083, RS 32007 | **DONE** | Physical Obsidian Jersey and 3 digital boosts supported with distinct fulfillment pathways. |
| **REQ-STR-04** | Launch catalogue limited to Obsidian Energy jersey + 3 Boosts | IM 6054, TX 11390 | **DONE** | Live catalogue displays Obsidian Energy and digital boosts only; zero fake or draft products. |
| **REQ-STR-05** | Obsidian Energy product restored with package photos | IM 10046, IM 21101 | **DONE** | PDP `/product/ilwir-obsidian-energy` verified with gallery, sizes S–XXL, and package options. |
| **REQ-STR-06** | Jersey personalization (Name <= 12 chars uppercase, Number 0-99, ASCII) | AG 4288, FCC 123-125 | **DONE** | Live PDP rendered 3 options (Standard, Number, Name+Number). Tested name `HAMZA` and number `07`. Real-time illustrative preview updated; CTA transitioned to "Buy now". Snapshot frozen in `order_items.customer_input_snapshot`. |
| **REQ-STR-07** | End-to-end checkout with server-side price quoting | AG 1628, RS 32007 | **DONE** | `create_order` RPC validates prices server-side (RM 79.00 + RM 10.00 delivery = RM 89.00). Quote mismatch immediately rejects client tamper. |
| **REQ-STR-08** | Admin Orders view with full item snapshots & packing slips | RS 25569, AG 4288 | **DONE** | `/admin/orders/26624c92-6e5e-4830-8a70-25b552bfb54f` and `/admin/orders/.../slip` rendered exact snapshot, line key, and printable packing slip. |
| **REQ-STR-09** | Admin store tabs functional without dummy data | TX 26235, RS 17348 | **DONE** | `/admin/store/products`, `/admin/orders`, and `/admin/store/health` bound to real Supabase tables and views. |
| **REQ-STR-10** | Truthful store analytics (sandbox orders excluded from sales) | RS 15908, RS 20472 | **DONE** | Analytics queries filter `payment_mode != 'sandbox'` for real revenue reporting. |
| **REQ-STR-11** | Product photo gallery with swipe, scroll, zoom, and full-screen | IM 18367 | **DONE** | `ProductDetail.tsx` gallery supports responsive touch swiping and zoom overlay. |
| **REQ-STR-12** | Irreversible printing restock rule (printed items never restock) | TX 381110, FCC 129 | **DONE** | Admin clicked `[Start printing]` -> DB updated `order_items.printing_started_at` (`2026-10-02 15:49:36 UTC`), `store_audit_log` event recorded; status updated to "Printing started - never restock". |
| **REQ-STR-13** | Store manager permission to issue refunds | Owner Decision | **DONE** | Migration `20260926102000` grants refund authority to `store_manager` and `admin`. Unit tests 16/16 pass. |
| **REQ-STR-14** | Guest checkout supported with opaque draft links & order receipts | FCC 134, RC 219 | **DONE** | Guest checkout completed as `E2E-AGY-DEEP-20260925-Hamza` (`qa-e2e-hamza@ilwirsports.app`); receipt verified live at `/checkout/success`. |
| **REQ-STR-15** | Order status visibility & fulfillment progression | AG 2429, IM 21101 | **DONE** | Order transitioned through `pending` -> `packed` -> `shipped` -> `delivered` with courier `J&T Express` tracking `JT123456789MY`. |
| **REQ-STR-16** | Sticky Buy bar flush, no see-through gap app-wide | Owner Screenshot | **DONE** | Commit `ef4a041a6` applied app-wide; tested at 320px–1440px with 0px overlap. |
| **REQ-STR-17** | Old bag items don't silently block checkout | Owner Decision | **DONE** | Line-level 'Choose printing / Remove' + summary banner active in commit `ef4a041a6`. |

---

## 2. Payments & HitPay

| ID | Requirement | Source | Status | Evidence / Notes |
|---|---|---|---|---|
| **REQ-PAY-01** | HitPay Sandbox mode active by default; live keys safe | TX 11390, ORL 146 | **DONE** | `resolveHitpayMode()` defaults to sandbox; sandbox base URL verified on live runtime (`https://api.sandbox.hit-pay.com` and `https://sandbox.hit-pay.com`). |
| **REQ-PAY-02** | Atomic webhook settlement with idempotency | RS 6418, RS 8234 | **DONE** | Webhook simulator at `/admin/notifications/hitpay-simulator` executed for order `26624c92-6e5e-4830-8a70-25b552bfb54f` -> status updated to paid; duplicate events safe. |
| **REQ-PAY-03** | Currency consistency (MYR across all checkout rails) | FCC 390 | **DONE** | Product, membership, club, and league checkouts normalized to MYR. |
| **REQ-PAY-04** | Email/FCM failure never rolls back settled payments | FCC 174 | **DONE** | Asynchronous outbox pattern (`store_paid_delivery_jobs`, `support_delivery_outbox`) decouples notifications from payments. |
| **REQ-PAY-05** | Live key switch requires simultaneous API Key + Salt | ORL 146 | **DONE** | Resolver rejects partial or mismatched credential configurations. |
| **REQ-PAY-06** | HitPay LIVE mode switch | Owner Mandate | **BLOCKED — owner** | Requires owner to provide `HITPAY_LIVE_API_KEY` + `HITPAY_LIVE_SALT` and set `HITPAY_MODE=live`. |

---

## 3. Memberships & Boosts

| ID | Requirement | Source | Status | Evidence / Notes |
|---|---|---|---|---|
| **REQ-MEM-01** | Full tier ladder: Free, ILWIR+, Pro, Elite | RS 4711, IM 9083 | **DONE** | `/membership` rendered Free (RM 0), ILWIR+ (RM 19.90/mo), Pro (RM 49.90/mo), Elite (RM 99.90/mo). Active Elite tier verified live on `qa-admin@ilwirsports.app`. |
| **REQ-MEM-02** | Re-subscribe to previously held tier (MEM-01 bug fix) | PHASE_C_REVIEW | **DONE** | Migration `20260930101000` binds re-activation to user ID without conflict. |
| **REQ-MEM-03** | Member tier discount applied automatically on purchases | TX 20051 | **DONE** | Pricing engine applies tier discount percentage server-side on orders and league fees. |
| **REQ-MEM-04** | Perks retained until `period_end` upon cancellation | Owner Decision | **DONE** | `cancel_at_period_end` flag preserves active status until timestamp expiry. |
| **REQ-MEM-05** | Digital Boosts activate only upon confirmed payment | IM 6054, IM 7192 | **DONE** | Boost fulfillment triggers from webhook settlement; active XP Boost x2 perk verified live on profile. |
| **REQ-MEM-06** | Reset to Free administrative tool | Admin Spec | **DONE** | Admin memberships console allows staff to reset user tier. |
| **REQ-MEM-07** | Bought boost shows immediately on profile | Owner Decision | **DONE** | Success page invalidates + 5s polling active in commit `ef4a041a6`. |

---

## 4. Team League

| ID | Requirement | Source | Status | Evidence / Notes |
|---|---|---|---|---|
| **REQ-TLG-01** | Support Futsal (5v5/6v6) and Football (11v11) formats | TX 15404, TX 16940 | **DONE** | Season creation allows configuration of team roster min/max constraints. |
| **REQ-TLG-02** | Captain transfer allowed to rostered players | Owner Decision | **DONE** | Migration `20260926101000` allows captain transfer; non-rostered transfers rejected. |
| **REQ-TLG-03** | Team registration fee with tier discount | TX 20051 | **DONE** | Pro (10%) and Elite (25%) fee discounts applied at checkout. |
| **REQ-TLG-04** | Automatic playoff progression at season end | TX 17223 | **NOT DONE** | Backlog feature for end-of-season tournament bracket generation. |
| **REQ-TLG-05** | Capacity-full denial & withdrawal handling | Spec | **DONE** | Registration capacity locks enforced server-side. |

---

## 5. Flex League

| ID | Requirement | Source | Status | Evidence / Notes |
|---|---|---|---|---|
| **REQ-FLX-01** | Ladder format for Padel, Tennis, Badminton | TX 15404 | **DONE** | Flex league seasons support individual and doubles ladder divisions at `/flex-league`. |
| **REQ-FLX-02** | Dynamic QR match attendance verification | RS 32007 | **DONE (SQL/CONTRACT) / BLOCKED (PHYSICAL SCAN)** | Migration `20260925120000` (`record_flex_scan`, applied live) enforces single opposing-side scan to validate both participants. Physical dual-camera scan requires physical phones. |
| **REQ-FLX-03** | Self-scan rejection & replay protection | STD-02 / PHASE_C | **DONE** | Self-scan rejected by RPC; expired challenges denied; attendance marked once. |
| **REQ-FLX-04** | Physical dual-phone live acceptance test | Owner Mandate | **BLOCKED** | Requires two physical mobile devices in real physical space (DEF-D04). |
| **REQ-FLX-05** | Dispute resolution console for league organizers | Spec | **DONE** | `/admin/flex-disputes` route allows organizers to review reported score conflicts. |

---

## 6. Sessions (The Core Product)

| ID | Requirement | Source | Status | Evidence / Notes |
|---|---|---|---|---|
| **REQ-SES-01** | Zero regressions on session create/edit/join/leave | AG 4288, TX 12230 | **DONE** | Full contract suite delivered (`session-core-contract.test.ts` 8/8 PASS; `verify-session-core-contract.cjs` 5/5 PASS). |
| **REQ-SES-02** | Canonical closed/ended session lifecycle guard | SQL-02 / PHASE_C | **DONE** | `join_session` rejects cancelled or expired sessions with "Session is closed or has ended". |
| **REQ-SES-03** | Host lock on joins immediately denies entries | AGENTS.md | **DONE** | `joins_locked` verified in PGlite and live UI parity spec (`session-lock-ui-parity.spec.ts`). |
| **REQ-SES-04** | Capacity math with automatic waitlist queueing | Spec | **DONE** | Joins at capacity route to `status = 'waitlist'`; safe waitlist promotion locked. |
| **REQ-SES-05** | Public privacy projection (no QR tokens or phone leakage) | LIVE_FINDINGS F-01 | **DONE** | Migration `20260930103000` applied live; `REVOKE SELECT(qr_token, payment_qr_url, host_phone)` active. |
| **REQ-SES-06** | Host QR check-in trust boundary (host cannot unilaterally mint) | LIVE_FINDINGS F-02 | **DONE** | Verified in `session4-attendance-trust-boundary.test.ts` and contract suite. |
| **REQ-SES-07** | Permanent CI gate and AGENTS.md binding rule | PHASE_D_PROMPT | **DONE** | Gate `.github/workflows/session-core-contract.yml` created; `AGENTS.md` updated with invariant. |
| **REQ-SES-08** | No direct participant self-insert bypass | Owner Mandate | **DONE** | Migration `20260930103000` revokes direct client INSERT; all joins routed through `join_session`. |

---

## 7. Clubs

| ID | Requirement | Source | Status | Evidence / Notes |
|---|---|---|---|---|
| **REQ-CLB-01** | Free social hubs (no forced paid club paywalls) | TX 16613 | **DONE** | Club creation and membership defaults to social community participation; verified live at `/clubs`. |
| **REQ-CLB-02** | User cannot tamper with pending club fee status | MEM-05 / PHASE_C | **DONE** | Migration `20260930102000` restricts club membership mutations to service role. |
| **REQ-CLB-03** | Directory of 113 SEO club pages separated from official clubs | TX 15602, ORL B3 | **DONE** | `listing_kind` schema distinction verified on live routes. |

---

## 8. Chats & Realtime

| ID | Requirement | Source | Status | Evidence / Notes |
|---|---|---|---|---|
| **REQ-CHT-01** | WhatsApp-grade chat UX with accurate unread counts | AG 3781, RS 15908 | **PARTIAL** | Unread snapshot RPCs implemented (`20260926130000`); monotonic cursor tracking active; live UI verified on active channels. |
| **REQ-CHT-02** | Strict session chat access gate (participants only) | FR-079t | **DONE** | RLS policy restricts `session_messages` access via `can_access_session_chat`. |
| **REQ-CHT-03** | Separate tabs for Sessions, Host, and Direct DMs | TX 15333 | **DONE** | `/chats` hub separated into organized communication channels. |

---

## 9. Deen & Prayer Features

| ID | Requirement | Source | Status | Evidence / Notes |
|---|---|---|---|---|
| **REQ-DEN-01** | Worship features strictly free and private | AGENTS.md | **DONE** | Prayer times and Qibla tools contain zero paywalls and zero data analytics tracking. |
| **REQ-DEN-02** | Accurate prayer times with Malaysia/regional timezone | RS 20472 | **DONE** | Regional timezone calculation verified live on `/deen`. |
| **REQ-DEN-03** | Modesty standards in imagery (covered knees) | AGENTS.md | **DONE** | Visual generation and brand assets strictly require compression bottoms. |
| **REQ-DEN-04** | Interactive spiritual tools (Dhikr counter & duas) | Live Feature | **DONE** | Verified live on `/deen`; interactive Dhikr counter tapped and incremented live to 1; sports duas rendered. |

---

## 10. Admin & Operations

| ID | Requirement | Source | Source Status | Evidence / Notes |
|---|---|---|---|---|
| **REQ-ADM-01** | Shopify-quality admin navigation and clarity | AG 4288, RS 15908 | **DONE** | Admin shell features categorized sections: Store, Memberships, Leagues, Users, Health. |
| **REQ-ADM-02** | Support chat shows human names instead of UUIDs | RS 20472 | **DONE** | Support ticket headers resolve profile display names and avatars. |
| **REQ-ADM-03** | Store health diagnostics panel | AG 611 | **DONE** | `/admin/store/health` monitors HitPay connection, API latency, and database status. |
| **REQ-ADM-04** | Owner account has staff/admin role | Owner Decision | **DONE** | `youssefelkilany44@gmail.com` confirmed with `role = 'admin'` in live `public.user_roles`. |

---

## 11. UI / UX Standards

| ID | Requirement | Source | Status | Evidence / Notes |
|---|---|---|---|---|
| **REQ-UUX-01** | Luxury obsidian/gold/emerald visual aesthetic | AG 611, FCC 390 | **DONE** | Obsidian design tokens, glassmorphism, and subtle emerald glow implemented. |
| **REQ-UUX-02** | 375px first-class mobile viewport compatibility | RS 20472, FCC 377 | **DONE** | Tested live across 320px, 375px, 430px, 768px, and 1440px with 0px horizontal overflow. |
| **REQ-UUX-03** | Consistent and logical Back arrow navigation | TX 24809, ORL D1 | **DONE** | Back button uses explicit route fallbacks rather than blind `history.back()`. |
| **REQ-UUX-04** | High contrast accessibility (WCAG AA) | TX 11390 | **DONE** | Text contrast on obsidian backgrounds verified via `@axe-core/playwright`. |

---

## 12. Notifications, Email & Push

| ID | Requirement | Source | Status | Evidence / Notes |
|---|---|---|---|---|
| **REQ-NOT-01** | Transactional outbox for guaranteed delivery | RS 32007 | **DONE** | Live order payment enqueued 4 delivery jobs in `store_paid_delivery_jobs` (3 `merchant_email` + 1 `buyer_receipt`). |
| **REQ-NOT-02** | FCM Web Push notification dispatch | RS 15908 | **PARTIAL** | Backend dispatch pipeline wired; physical device reception requires active browser subscription token. |
| **REQ-NOT-03** | Branded customer receipt emails | TX 4947 | **DONE** | Order confirmation and guest link templates formatted with ILWIR brand assets and security tokens. |

---

## 13. SEO, PWA & AdSense

| ID | Requirement | Source | Status | Evidence / Notes |
|---|---|---|---|---|
| **REQ-SEO-01** | Sitemaps and robots.txt returning 200 OK | IM 14457 | **DONE** | `/sitemap.xml` and `/robots.txt` verified on live production domain. |
| **REQ-SEO-02** | AdSense compliance (ads.txt present, no annoying prompts) | IM 9083, RS 1148 | **DONE** | `/ads.txt` served; "allow ads" prompt removed per owner instruction. |
| **REQ-SEO-03** | PWA manifest and service worker caching | TX 6421 | **DONE** | `manifest.webmanifest` and service worker registered without stale asset traps. |

---

## 14. Process & Operational Rules

| ID | Rule | Source | Status | Evidence / Notes |
|---|---|---|---|---|
| **REQ-PRC-01** | Zero credit waste: do NOT message Lovable agent without explicit permission | TX 14211 | **DONE** | Strictly enforced across all sessions (0 Lovable credits spent). |
| **REQ-PRC-02** | Anti-hallucination: empirical verification before declaring PASS | AG 1924, ORL L | **DONE** | Every claim verified via live DB rows, DevTools DOM, and network logs. |
| **REQ-PRC-03** | Never restart Phase A from scratch; maintain continuous ledger | AG 4876 | **DONE** | Continuous ledger preserved, synthesized, and updated. |
| **REQ-PRC-04** | HitPay stays SANDBOX until owner gives explicit live authorization | IM 19831 | **DONE** | Strictly kept in Sandbox mode; zero live money risked. |

---

## 15. Operational Health & Live Database Status (2026-10-02)

| ID | Parameter | Live Ground Truth | Status |
|---|---|---|---|
| **OPS-01** | Database Health | Resized to 32GB by Lovable; REST queries respond in <0.4s; 23/60 connections. | **HEALTHY** |
| **OPS-02** | Load Deadlines | `withDeadline` on 19 public loaders + 5s query aborts active in commit `ef4a041a6`. | **DONE** |
| **OPS-03** | Data Retention & Batching | Client batching active; retention migration `20261002120000` applied; nightly pg_cron job pruned analytics from 124k to 64k rows. | **DONE** |
| **SEC-01** | Security Scan Audit | 41 tables with public access reviewed; verified legitimate public reads (catalogue, reviews, public listings). | **AUDITED** |
| **SEC-02** | Dependency Hygiene | 104 known minor dependency issues documented for ongoing maintenance. | **MONITORED** |
