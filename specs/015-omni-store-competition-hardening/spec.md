# Spec 015 — Omni-Store, Proof-of-Presence & Competition Hardening

**Status:** SPECIFIED · **Created:** 2026-10-03 · **Owner:** Yusuf (ILWIR SPORTS)
**Supersedes the unbuilt remainder of:** Spec 013 (T104, T113, T120–T125, T130–T136,
T140–T145, T150–T152, T160–T163, T199) — 013 stays as history; its open work moves here.
**Builds on (does not redo):** Spec 014 store-first release (S01–S32), Phase C/D 2026-09-30 → 2026-10-02.
**Constitution:** `.specify/memory/constitution.md` v1.2.0 (Principles I–XV are binding).

## 0. Why this spec exists

On 2026-10-02 the store was proven end-to-end in **SANDBOX** for one product shape (a
personalised physical jersey, order `26624c92`, paid → printing → delivered → slip).
The owner's standing requirements go further and he is tired of repeating them:

1. The store must be an **omni-store**: physical, **free physical**, **free digital**,
   **paid digital (download)** — "like Gumroad" — and new product types must be addable
   "without re-engineering" (DELTA D-STR-01..03).
2. Products are added **three ways**: admin manually, the **ILWIR MCP connector**, and
   **from chat** (D-STR-04/05).
3. **Sessions are the core**; any future session feature must plug in without breaking
   create / join / leave / check-in (D-SES-07, D-PRC-08).
4. Attendance must be **real and in-person**: QR scans must be checked for freshness
   **and distance** automatically, so a WhatsApp screenshot cannot fake presence
   (owner 2026-10-03; research `phase-c-review-0929/research-qr-proximity-2026-10-03.md`).
5. Flex League, Team League and Tournaments must be journeys a player can follow
   start-to-finish, staff-controlled, with no dead ends (D-FLX-02, D-TLG-01/02, D-TRN-01).
6. **Premium, trustworthy, high-converting UI** with **zero fabricated signals**
   (UI audit `research-uiux-audit-2026-10-03.md`).
7. **No customer or user ever hits an error.**

Verified starting truth (2026-10-03, live DB `mvsmlwgemeyhdeaecimf`, main `c3fad8c6c`):

| Fact | Evidence |
|---|---|
| Live product kinds: `physical`, `power_up` only; 4 active, 4 catalog-visible | live SQL |
| No private bucket for digital assets; `store-assets` is public | `storage.buckets` |
| Publish requires price > 0; payment refuses total 0 | `store-product-truth.ts:90`, `commerce-payment.server.ts:19` |
| Capability atoms already declared (fulfilment/billing/inventory/delivery/payment) but **no columns** | `src/lib/product-capabilities.ts:49-71` |
| No app path sets `catalog_visible=true`; import/duplicate/restore set it false | `import-draft.server.ts:55`, `admin.functions.ts:1845`, `product-lifecycle.ts:60,70` |
| MCP: 72 tools; no "create product from scratch", no variant/stock/price editing; `publish_product_page` unconfirmed; `draft_edit_product_fields` patch never applied | `src/lib/mcp/tools/*` |
| Ask ILWIR has 6 actions, none for the store | `src/lib/ask-ilwir/registry.ts` |
| Static `sessions.qr_token` never rotates; `checkin_with_qr_self` lets any participant self-check-in remotely | `20260918090000_attendance_qr_challenge_authority.sql:314-347` |
| Flex QR = UUID valid 24 h, reusable, no location | `flex-leagues.functions.ts:892` |
| No geolocation at scan time anywhere | research §1 |
| `sessions.$sessionId.tsx` 1657 lines, arena 3956, payments 2142 — no session feature registry | Explore report |
| Test tournament `klklkk` and junk club `klllll` are public | live SQL |
| Intro splash covers `/membership`, `/sessions`, `/leagues`, `/tournaments`, `/clubs` > 6 s | UI audit P0-1 |
| HitPay = SANDBOX; owner holds live keys | Constitution VI |

## 1. Scope

### 1.1 In scope
- **A. Omni-store catalogue model** — product kinds + derived capability set; free and paid
  digital; free physical; admin-defined custom input blocks generalised beyond the jersey.
- **B. Three product-creation channels** with one shared server authority: admin UI,
  MCP connector tools, chat (Ask ILWIR) — all draft-first, staff-gated, confirmation-gated.
- **C. Digital fulfilment** — private asset storage, entitlement on durable payment
  truth only, authorised time-limited downloads, library, resend, revoke.
- **D. Free-claim rail** — MYR 0 claims that never touch HitPay, idempotent, inventory-safe.
- **E. Store trust & conversion** — delivery/returns truth, honest badges, PDP sticky
  bar, membership honesty, cart trust row, catalogue visibility correctness.
- **F. Session extensibility** — a session feature registry + lifecycle hooks so new
  features attach without editing core create/join/leave/check-in code.
- **G. Proof-of-presence attendance** — rotating codes, distance checks, confidence
  decision (accept / review / reject), anomaly agent, legacy static-token retirement,
  Flex QR hardening; privacy-preserving (distance only, no stored coordinates).
- **H. Competition journeys** — Flex withdraw, season-end auto-qualifier tournament,
  staff controls (cancel/postpone/void/notify), dispute list, Team League result proof,
  tournament list hygiene.
- **I. App-wide UX defects from the owner/audit** — splash scope, hydration error,
  FAB collisions, 0/0 guest counts, share-link stability, raw DB error text, chat "LIVE".
- **J. Release gates** — diff check, typecheck, full tests, build, security/data tests,
  critical-journey live checks, Git integration, remote SHA.

### 1.2 Out of scope (explicit non-goals)
- Flipping HitPay to LIVE (owner action, Constitution VI).
- Subscriptions for store products (memberships already exist separately).
- WooCommerce/headless migration (owner OPEN-01 — not decided).
- Native app store submission; native-only signals (ML Kit, Play Integrity, BLE) are
  **designed for** but only the web/PWA path is required to ship.
- Tax engine (MY SST) — `tax_cents` stays 0 with an explicit "prices include tax" line;
  recorded as a known gap.
- Changing, renaming, or re-photographing **any existing product** (owner NOT-02).

### 1.3 Backward compatibility (mandatory)
- The live jersey (`ilwir-obsidian-energy`, personalisation rev `cbab8f2b`) and the 3
  power-ups must keep working byte-for-byte through every task; their checkout, receipt,
  admin order, slip, refund and restock behaviour is a regression gate.
- Existing orders, entitlements, memberships, sessions, attendance rows and XP are never
  rewritten. Migrations are forward-only and additive.

## 2. User scenarios & acceptance

### US-1 (P0) Owner adds a free digital product
Owner opens Admin → Store → New product → kind "Digital download", price "Free", uploads a
PDF, publishes. **Then** a signed-out visitor sees it with "Get it free", enters an email,
receives a library link, downloads the file; a second claim with the same email returns the
same entitlement (no duplicate); the file URL expires and cannot be shared publicly.

### US-2 (P0) Shopper buys a paid digital product
Signed-in member buys a RM 15 guide → HitPay SANDBOX → webhook paid → entitlement created →
"Your library" shows Download; receipt email has the library link; no shipping asked or
charged. Before the webhook, nothing is downloadable even if the success page is open.

### US-3 (P0) Free physical item
Owner publishes a free physical keychain with stock 20. A member claims it, enters a shipping
address, pays RM 0 product + shipping (or MYR 0 if free-shipping is configured) — if total is
0 the claim never calls HitPay; stock decrements atomically; the 21st claim is refused.

### US-4 (P0) Staff adds a product from the MCP connector or chat
Staff in ChatGPT/Claude: "create a draft for a gold water bottle RM 39, stock 50, these
photos". The connector creates a **draft** (never live), returns a preview link, and only
publishes after an explicit confirm call that re-runs the publish truth checks. In Ask ILWIR
the same intent produces the same draft through the same server authority.

### US-5 (P0) Host runs a session with real attendance
Player opens their pass at the court; it shows a rotating code with a countdown; the app
asks for location once with a plain-language reason. Host scans → **Accepted** with reason
("At the venue · 40 m"). A friend who receives a screenshot on WhatsApp 20 km away is
**Rejected** ("Code expired" or "Too far from the court"). Location denied → **Needs host
review**; host taps Confirm. No host can mark attendance without a player proof.

### US-6 (P0) A future session feature plugs in safely
A developer adds a "Kit colour" session feature by registering it in the session feature
registry (schema, defaults, server validation, UI slot). The session-core contract suite
stays green with **no edits** to create/join/leave/check-in code.

### US-7 (P1) Flex player journey end-to-end
Join season (discount shown = charged) → challenged/challenge → opponent accepts → at the
venue the opposing side scans the issuer's rotating code → both attended → report result →
confirm/dispute → standings update once → season end: top N auto-qualify to a playoff
tournament with notifications. A player can withdraw before their first match.

### US-8 (P1) Staff controls competition
Staff can cancel, postpone, void a fixture, close a season and notify players from admin
and from the MCP connector, every action audited; disputes have a list view.

### US-9 (P0) First impression is premium and honest
Store/membership/competition routes load content without a > 1.2 s splash; no fabricated
"Most popular"/"Popular this month"/scarcity; PDP shows real delivery window and returns
rule; sticky buy bar ≤ 80 px; no element overlaps another at 320–430 px.

### Edge cases (all must have a defined outcome)
Free claim race on last unit · same email claims twice · claim while signed out then signs
in (merge) · digital asset replaced after purchase (buyer keeps access to latest) · refund
of digital (revokes entitlement) · download limit reached · bucket object deleted (clear
error + admin alert) · MCP draft with missing price/variant (publish refused with reasons) ·
chat intent ambiguous (asks one question, never guesses price) · rotating code at clock
skew ±30 s · GPS accuracy 500 m indoors · location permission revoked mid-session · same
phone two accounts · session cancelled after check-in (no XP) · Flex opponent never scans
(dispute path) · season ends with ties · tournament with 0 qualifiers.

## 3. Functional requirements

### A. Catalogue model
- **FR-A01** Product kinds: `physical`, `power_up` (existing), `digital_download`,
  `external_link`. "Free" is a **price policy** (`billing_model = free`) that composes with
  any kind (013 D-4), not a separate kind.
- **FR-A02** Each product has a derived capability set (fulfilment, billing, inventory,
  delivery, payment) from `product-capabilities.ts`; overrides are stored only when they
  differ, validated against the closed atom sets; unknown atoms are refused.
- **FR-A03** Publish truth checks are capability-aware: physical requires ≥1 variant with
  price and stock policy; digital requires an attached private asset; free requires
  `billing_model=free` and price 0; external requires a validated https URL; every kind
  requires title, slug, ≥1 image with alt text, and description.
- **FR-A04** Publishing sets `is_active`, `status='published'` **and** `catalog_visible`
  atomically; unpublishing clears them atomically. No other path may leave a published
  product invisible or an invisible product purchasable.
- **FR-A05** Generic **custom input blocks** (text, digit_text, choice, conditional) are
  available to any product through the existing personalisation config, not only the
  jersey; the jersey's approved preset stays locked.
- **FR-A06** Product-specific rules keyed to a slug (`ilwir-obsidian-energy`) are replaced
  by product configuration (package requirement flag) without changing jersey behaviour.

### B. Creation channels
- **FR-B01** One server authority creates/edits products; admin UI, MCP and chat call it.
- **FR-B02** MCP adds: create draft from scratch, edit variants/price/stock, attach
  digital asset, set capability/billing, publish-with-confirmation; all staff-only, all
  audited, drafts never public; `publish_product_page` requires confirmation;
  `draft_edit_product_fields` patches are applied on publish.
- **FR-B03** Ask ILWIR (chat) gains staff-only store actions: "draft product", "update
  price/stock", "publish (confirm)"; non-staff never see them; ambiguity → one question.
- **FR-B04** Imported/AI-generated drafts never invent price, stock, reviews or claims;
  price/stock default to empty and block publish until set by staff.
- **FR-B05** Product photo standard (sizes, ratios, alt text) is documented once and
  enforced by the publish gate and surfaced to MCP/chat (D-STR-08).

### C. Digital fulfilment
- **FR-C01** Digital assets live in a **private** bucket; never a permanent public URL.
- **FR-C02** Paid entitlement is created **only** from durable payment truth (webhook /
  settled payment), idempotent per order line.
- **FR-C03** Downloads go through an authorised endpoint that verifies the caller owns an
  active entitlement and returns a short-lived signed URL; every attempt is audited;
  configurable download limit; refund revokes.
- **FR-C04** Buyer reaches downloads from "My library", order history and the receipt
  email; admin can resend and revoke.
- **FR-C05** Digital-only carts never ask for or charge shipping.

### D. Free claim
- **FR-D01** Total MYR 0 orders complete through a free-claim rail that never calls
  HitPay; server recomputes price; client "0" is not trusted.
- **FR-D02** Claims are idempotent per (product, user|email); finite stock decrements
  atomically; per-user/per-email limit configurable (default 1).
- **FR-D03** Free physical still collects a shipping address; free digital fulfils via FR-C.
- **FR-D04** Guests claim with email (passwordless account link as for paid guests).

### E. Store trust & conversion
- **FR-E01** PDP shows a real delivery window and returns rule (printed kits final-sale,
  defects exchange) sourced from store settings; a `/shipping-returns` page exists.
- **FR-E02** No hard-coded "Most popular"/"Popular this month"/"Limited"/"most players";
  badges render only when a real threshold from data is met (configurable minimum).
- **FR-E03** PDP sticky buy bar ≤ 80 px at 375 px; title and price visible above the fold.
- **FR-E04** Cart shows payment methods, delivery and returns link; empty reviews and 0/N
  progress bars are hidden instead of shown as zero.
- **FR-E05** Zero-total, mixed-currency and missing-shipping-rate carts show a specific,
  actionable message — never a generic failure; a single misconfigured offer can never
  block every checkout.
- **FR-E06** Guests cannot buy account-bound power-ups (CTA: "Sign in to activate").

### F. Session extensibility
- **FR-F01** A typed **session feature registry** lets a feature declare: id, settings
  schema (validated server-side), defaults, which lifecycle hooks it uses, and UI slots
  (detail, host console, create wizard step).
- **FR-F02** Lifecycle hooks: `beforeCreate`, `afterCreate`, `beforeJoin`, `afterJoin`,
  `afterLeave`, `afterCheckIn`, `afterEnd` — hooks can veto with a user-safe reason, never
  throw raw errors, and are timeout-bounded.
- **FR-F03** Existing features (sport settings, payments, chat, arena) register through
  it without behaviour change; core create/join/leave/check-in code no longer branches on
  feature-specific logic.
- **FR-F04** `join_session` itself enforces cancelled/ended (not only the app path);
  user-facing errors are mapped codes, never raw DB text.
- **FR-F05** Guests never see "0/0"; share links stay stable after edits.

### G. Proof-of-presence
- **FR-G01** Player pass uses rotating single-use codes (≤ 30 s validity, re-minted
  ~12 s), server time only, replay-proof.
- **FR-G02** At pass open, the app requests location with a one-line reason; the server
  computes distance to the venue and to the scanning host; **only distance, accuracy and
  result are stored, never raw coordinates**; presence pings are purged after 24 h.
- **FR-G03** Each scan yields a decision **accept / review / reject** with plain-language
  reasons and a confidence score; thresholds configurable; default geofence 150 m
  (owner-adjustable 50–500 m per session).
- **FR-G04** Location denied/unavailable → never auto-accept; host review allowed unless an
  anomaly is flagged (then admin-only).
- **FR-G05** An automated **attendance agent** (scheduled) flags anomalies: same device
  multiple accounts, impossible travel, scans outside the session window, repeated
  rejects; flags notify staff and can downgrade a proof to review before XP settles.
- **FR-G06** Legacy static `qr_token` self-check-in can no longer auto-accept and is
  retired once unused; `get_session_qr_token` is host/co-host only.
- **FR-G07** Flex match QR uses the same rotating-code + distance model; one consumption
  per scanning side; the issuer still cannot self-scan; 24 h UUID retired.
- **FR-G08** Accessible fallback: a 6-character rotating backup code the host can type.

### H. Competition
- **FR-H01** Flex: withdraw before first match; dispute **list**; auto-confirm cron is
  registered and observable; season close auto-creates a qualifier tournament for top N
  (configurable) with notifications.
- **FR-H02** Team League: results require attendance proof or sheet sign-off by both
  captains; void fixture and auto-confirm stale sheets reachable by staff.
- **FR-H03** Staff controls (admin + MCP): cancel/postpone/void/close/notify, all audited.
- **FR-H04** Public lists show only real, open/upcoming items ordered by start date;
  test data removed through an audited admin action.
- **FR-H05** Paid registrations never strand in `pending_payment`: a resume/cancel path
  exists and abandoned ones expire.

### I. App-wide UX defects
- **FR-I01** Intro splash only on `/` and PWA launch, ≤ 1.2 s, never on store, product,
  membership, cart or competition routes; no duplicate H1.
- **FR-I02** `/sessions` renders without hydration errors and with a single empty state.
- **FR-I03** No floating button overlaps another control at 320–430 px.
- **FR-I04** Signed-out pages make no authenticated calls that return 401.
- **FR-I05** Chats show an "active" state, never a "LIVE" label.
- **FR-I06** Every route has distinct loading, empty, restricted, failed and success states.

### J. Release gates
- **FR-J01** Diff check clean, typecheck 0, full test suite green except documented
  pre-existing failures, production build 0, all PGlite harnesses pass, security/data
  negative suite passes, critical journeys pass on the published URL, remote SHA equals
  Lovable `latest_commit_sha`.

## 4. Success criteria (measurable)
- **SC-1** A new free digital, paid digital, free physical and physical product can each be
  created and published by staff in ≤ 5 minutes through the admin UI, and the same via MCP.
- **SC-2** 0 entitlements exist without a matching paid or free-claim record (audit query).
- **SC-3** 0 HitPay calls for MYR 0 orders (log assertion).
- **SC-4** Screenshot-replay, expired-code, far-away and same-device negative tests: 100%
  rejected or sent to review; 0 auto-accepts.
- **SC-5** A sample new session feature is added with 0 edits to core lifecycle files and
  the session-core contract stays green.
- **SC-6** Live journeys (store 4 kinds, membership, session with attendance, Flex, Team
  League, tournament) complete on the published URL with 0 console errors and 0 failed
  requests attributable to the app.
- **SC-7** At 320/375/430/768/1440 px: 0 horizontal overflow, 0 overlapping controls,
  primary CTA visible without scrolling on PDP and checkout.
- **SC-8** 0 fabricated signals (grep + review checklist).
- **SC-9** Store/membership/competition first content visible in ≤ 1.5 s on a mid-range
  phone over 4G (lab measurement).

## 5. Key entities
Product (+ capability overrides, billing model, input config) · DigitalAsset (private
object, version) · Entitlement (product, order line or claim, holder, status, downloads) ·
DownloadEvent (audit) · FreeClaim (product, holder, idempotency key) · SessionFeature
(registry entry) · AttendancePresence (distance, accuracy, device hash, 24 h TTL) ·
AttendanceProof (decision, confidence, reasons, signals) · AttendanceAnomaly ·
CheckinSecret (server-only) · FlexMatchSecret · QualifierRule.

## 6. Assumptions
- Default geofence 150 m (research: indoor GPS 30–150 m); owner may change per session.
- Free claim default limit 1 per user/email per product.
- Digital download link validity 10 minutes, default limit 5 downloads per entitlement.
- Flex qualifier default: top 8 per division, single elimination.
- Delivery window and returns text are configured by staff; until configured the PDP shows
  "Delivery estimate shown at checkout" (no invented promise).
- All work keeps HitPay in SANDBOX; live flip is the owner's step after Phase D.

## 7. Owner gates
- **OG-1** Apply forward-only migrations (Phase C does this with owner approval).
- **OG-2** Publish in Lovable.
- **OG-3** Two physical phones for the in-person Flex/session scan acceptance.
- **OG-4** HitPay LIVE keys + `HITPAY_MODE=live` (after Phase D only).
- **OG-5** Rotate the QA admin password exposed in commit `cec57111f` (redacted in `c3fad8c6c`).

## Clarifications

### Session 2026-10-03
Owner policy NOT-12 ("do not ask option menus") and C-12 ("agents stall and ask") apply, so
the planner resolved each item with the evidence-backed default; the owner may override any
line, and the override is a one-field config change, not a re-plan.

- Q: What happens when a player denies location at check-in? → A: Never auto-accept; the
  proof is `review` and the host may confirm unless an anomaly is flagged (then admin-only).
  Applied in FR-G04. Source: research §5, AGENTS.md "host alone never validates" still holds
  because a player proof (rotating code) is always required.
- Q: What is the default venue radius? → A: 150 m, editable per session 50–500 m. Applied in
  FR-G03/§6. Source: research §2 (indoor accuracy 30–150 m); DELTA D-QR-01/OPEN-04 had no
  owner figure, and the 200 m in the drift registry was never implemented.
- Q: Can signed-out visitors claim free digital products? → A: Yes, with an email; a
  passwordless account is linked exactly like paid guest checkout. Applied in FR-D04.
  Source: MSTORE:65-66 ("no signup wall"), D-STR-14.
- Q: Which "chat" adds products? → A: Both the in-app Ask ILWIR chat (staff-only actions)
  and external ChatGPT/Claude through the ILWIR MCP connector; both call the same server
  authority. Applied in FR-B01–B03. Source: D-STR-04, D-ADM-05/07.
- Q: How many Flex players qualify at season end? → A: Top 8 per division into single
  elimination, configurable per season; "Kotam" is a reference model only and never
  appears in copy (NOT-15). Applied in FR-H01/§6.
