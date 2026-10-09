# Spec 019 — Self-marketing Store via MCP (every product type) + HitPay live readiness

**Spec Kit:** 1.1.2 · **Status:** Phase A (specify → clarify → plan → checklist → tasks → analyze) · **Base:** `c421d1d1d` (Spec 018 Phase B)
**Inputs:**
- Owner request (2026-10-09):
  - Create any product type through the ILWIR Sports MCP connector (physical, paid digital download, free digital download, free claim, external link, boost), with edit, publish and unpublish.
  - Automatic SEO, GEO and AEO in the ILWIR five-pillar voice.
  - An article auto-published with each product and unpublished with it.
  - The store markets itself: promos, email, FCM push.
  - Every journey is screen-by-screen production-ready.
  - HitPay goes live after Phase D: new live API key, salt and webhook salt.
- Recon: `evidence/store-first/spec019-recon-store-mcp.md` and `spec019-recon-hitpay-live.md` (workspace-move-recovery).
- Web research: `research.md`.

## User stories
- **US1 (P1) — MCP creates any product, end to end.** As the owner I tell the connector "add a free digital download / a RM29 digital download / a jersey / a free sticker claim / an external partner link / a 2× XP boost". It asks only for what is missing, creates a complete draft, and shows the readiness checklist. Publishing makes it buyable or claimable on the PDP, and the buyer journey works for that kind.
- **US2 (P1) — Publish is smart; unpublish undoes it.** Publishing fills missing SEO, GEO and AEO fields from product truth, in ILWIR's voice. It publishes a linked article and announces the launch to opted-in members. Unpublishing hides the product, drafts its article and stops promotion. There is exactly one publish path.
- **US3 (P1) — The store markets itself.** Launch announcements (push + email), abandoned-cart recovery, wishlist price-drop / back-in-stock / low-stock alerts and promo campaigns all run on a schedule or event, respect preferences and quiet hours, and never send twice.
- **US4 (P1) — HitPay live cutover is safe.** The owner sets `HITPAY_LIVE_API_KEY`, `HITPAY_LIVE_SALT`, `HITPAY_LIVE_WEBHOOK_SALT` and `HITPAY_MODE=live`. Every payment surface (store, memberships, club fees, entries, Flex) binds to the mode it was created in. A rollback can never cancel or refund against the wrong environment. Health shows both environments before the flip.

## Functional requirements
| ID | Sev | Requirement | Recon evidence |
|---|---|---|---|
| FR-019-01 | P1 | `store_create_product_draft` and `store_create_product_from_json` accept and persist the full contract for every `product_kind` (physical, digital_download, external_link, power_up) × `billing_model` (free, one_time): price, compare-at, variants/stock, `external_url`, `metadata.power_up.{multiplier,duration_hours}`, and the digital-asset reference. Nothing is silently dropped. Validation errors name the missing field. | create_from_json drops billing_model/external_url/metadata (:111-118) |
| FR-019-02 | P1 | Exactly one publish authority. Remove the legacy `publish_product_with_confirmation` registration. Bulk publish/unpublish and the scheduled publisher go through `publishProduct` / `unpublishProduct` (`product-authority.server.ts`), and publish only happens through `publish_product_atomic`. | index.ts:169 bypass; scheduler sets status only |
| FR-019-03 | P1 | A free power_up claim activates the boost exactly as a paid one does (single activation, idempotent). | claim inserts 'paid'; trigger fires on UPDATE only |
| FR-019-04 | P1 | Auto SEO/GEO/AEO on publish. For each product, a deterministic generator fills *only empty* fields: `seo_title`, `seo_description`, `seo_keywords`, `faq` (3–5 answer-ready Q&A) and `pillars`. It uses product truth only (name, kind, price, sport, variants, delivery), never invented claims, written in the five-pillar voice. Owner-edited fields are never overwritten (`metadata.seo_locked` per field). | generators produce drafts only |
| FR-019-05 | P1 | Per-kind PDP head and JSON-LD. The meta fallback derives from the product, replacing the apparel string used for every kind. JSON-LD is `Product` + `Offer`/`AggregateOffer` (price 0 for free, availability from stock) + `FAQPage` + `BreadcrumbList`, plus `isAccessibleForFree` for free kinds. `og:image:type` comes from the extension. | _tabs.product.$slug.tsx:21-28 |
| FR-019-06 | P1 | Product ↔ article link. A forward-only migration adds nullable `articles.product_id uuid references products(id) on delete set null` and a unique partial index on `(product_id) where product_id is not null`, then backfills the existing ILIKE-linked store article. | ILIKE link breaks on slug rename |
| FR-019-07 | P1 | Publishing a product creates (if absent) and publishes its article, generated from product truth, deterministic and pillar-voiced, with internal links to the PDP, sport and city pages. Unpublishing or archiving sets the article to `draft`. Article visibility follows the product only for articles with `metadata.auto=true`; a hand-edited article (auto=false) is never auto-published. Unpublish still always hides auto articles. | MCP publish has no article hook |
| FR-019-08 | P2 | `public/llms.txt` → dynamic `/llms.txt` route listing published products and articles (name, one-line answer, URL). The sitemap includes published articles and products only. | static llms.txt lists 1 product |
| FR-019-09 | P1 | Launch announcement. On first publish, an idempotent `store_launch` notification is queued to opted-in members as push + email (new `new-arrival` template, 7 locales), respecting category prefs and quiet hours, with a dedupe key `store_launch:<product_id>`. The MCP can preview it, send it now, schedule it or skip it. | absent |
| FR-019-10 | P1 | Fix the `admin_send_promo_campaign` insert into `push_campaigns`: map to its real columns, verified live (`campaign_type` does not exist there). | live: column absent |
| FR-019-11 | P2 | Abandoned-cart cron: the live job exists but not in migrations. Add an idempotent migration that (re)schedules it via the existing secret-loading pattern, so repo = live. | live 1 job; 0 in migrations |
| FR-019-12 | P2 | MCP article tools: `store_list_articles`, `store_get_article`, `store_update_article` (edit locks auto=false), `store_set_article_status`. Staff only, audited. | absent |
| FR-019-13 | P1 | Memberships and club fees record `payment_mode` at intent/creation. Every later HitPay call (verify, cancel, webhook branch) uses the record's mode, never the ambient one. Cancel treats 404 as success only when the mode matches. | GAP-2/3 |
| FR-019-14 | P1 | Entry and Flex orders write `payment_mode` in the INSERT, not a follow-up update. Every payment request (club fee, entry, Flex) sends `expiry_date` (≤60 min). | GAP-4/5 |
| FR-019-15 | P1 | Payments health shows both sandbox and live credential presence (API key, API-key salt, webhook salt; names only) plus the current mode. It warns when the shared `HITPAY_API_KEY`/`HITPAY_SALT` are set (they mask a missing live key). The store readiness board accepts live mode. | GAP-1/6 |
| FR-019-16 | P2 | `HITPAY_DEBUG` never logs full request/response bodies; it logs redacted keys only. | GAP-8 |
| FR-019-17 | P1 | Buyer journeys per kind are covered by an automated test matrix (unit + component) and by Phase D v5 live cases:
  - physical: paid / free claim
  - digital: paid / free (entitlement + signed download)
  - external link (link-out, no cart)
  - power_up: paid / free (boost active) |

## Clarifications (resolved 2026-10-09 by the planner from repo/live evidence; owner may override)
- **Q1: "Free digital download" — a kind or a price?** A price. `billing_model=free`, kind `digital_download` (DB CHECK on kind). No new kind is added.
- **Q2: Subscription products and membership tiers via MCP?** Out of scope. Memberships live in `membership_tiers` with their own billing. `billing_model=subscription` stays unsupported, and the MCP refuses it with a clear message.
- **Q3: AI-written or deterministic SEO and articles?** Deterministic templates from product truth are the default on publish. They are safe on Workers and never invent anything. The existing AI generators stay available as optional "improve" drafts that the owner must save. This satisfies "automatic" without hallucinated claims (constitution: never invent data).
- **Q4: Should an unpublished product's article be deleted?** No. It becomes `draft`, so URLs and history survive a republish. The sitemap drops it.
- **Q5: Who receives launch announcements?** Members who opted in to the store/marketing category. Default off for push and on for email only if the user has marketing consent. Quiet hours apply, and there is a max of 1 launch push per user per 24h (digest the rest).
- **Q6: HitPay live keys?** The owner creates them after Phase D passes. The code only reads the names. No values in the repo, ever.

## Out of scope
Subscription products · new product kinds · AI auto-publishing unreviewed text · paid ads integrations · Sellvia/dropshipping supplier integration (research: Sellvia is a US dropship store service with no reusable marketing plugin; its pattern, done-for-you product pages plus automated order flow, is already covered by import + this spec) · performance programme (D-315..320) · SECDEF hardening (D-295..297).

## Success criteria
- Every kind × billing pair is created by MCP, published through the single authority, and passes its buyer journey (unit and Phase D v5 live).
- On publish: SEO fields are filled, the article is published and linked by `product_id`, JSON-LD validates, and the launch is queued once. On unpublish: the article is drafted and promotion stops.
- `push_campaigns` insert succeeds. The cart-abandonment cron exists in migrations.
- HitPay: every surface is mode-bound, health shows both environments, and Phase D v5 passes an RM1 live buy + refund after the flip.
