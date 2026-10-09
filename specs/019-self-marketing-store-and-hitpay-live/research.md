# Research — Spec 019 (2026-10-09)

## Product SEO / AEO / GEO in 2026
Sources: naridon.com "Shopify SEO checklist for GEO/AEO 2026"; geoly.ai "2026 Shopify GEO strategy"; aeoengine.ai "Shopify GEO 2026".
- **What wins:**
  - crawlable product pages
  - complete `Product` schema: offers, price, availability, brand, images
  - answer-ready FAQs (`FAQPage`)
  - review signals
  - internal links
  - an `llms.txt` that lists the catalog
  - tracking whether AI answers cite you
- **Decision:** deterministic per-kind JSON-LD, FAQ generated from product truth (delivery, sizing, refunds, what's included), and a dynamic `/llms.txt`. No invented reviews (constitution).
- Free items use `Offer.price = 0` plus `isAccessibleForFree: true`. Digital downloads use `availability: InStock` with no shipping details.

## Self-marketing store (what mature platforms automate)
- **Shopify / Klaviyo baseline flows:**
  - welcome
  - abandoned cart (1h, 24h)
  - browse abandonment
  - back-in-stock
  - price drop
  - post-purchase / cross-sell
  - win-back
  - new-arrival launch
- **Mapping to ILWIR:** abandoned cart and the wishlist alerts already exist. This spec adds the new-arrival launch (push + email), fixes the promo push insert, and puts the cron in migrations. Win-back and post-purchase cross-sell → Spec 020.
- **Sellvia** (dropship.me review 2026; sellvia academy): a US done-for-you dropshipping store at $39/mo with a personal manager, 50 preloaded products, automated order processing and digital bundles. It has **no standalone marketing plugin suite** to reuse. What transfers: (1) launch-ready product pages generated from a product record, which equals our deterministic SEO and article; (2) automation of the fulfilment side, which we already have via entitlements and delivery jobs.

## HitPay live
Docs: docs.hitpayapp.com: `/apis/guide/online-payments`, `/apis/guide/events`, `/apis/refund/refund`, `/apis/guide/recurring-billing`.
- Sandbox and live are separate hosts, keys and salts. Each dashboard webhook endpoint signs with its own salt (`Hitpay-Signature`). The API-key salt signs the legacy `hmac` field.
- A refund needs the charge id. Recurring billing works with `plan_id=null` (amount + cycle), so no plan migration is needed. Live: 0 tiers carry plan ids (verified 2026-10-09).

## Live facts (2026-10-09, read-only SQL)
- 21 products, 7 published; product columns include `product_kind`, `billing_model`, `external_url`, `catalog_visible`.
- 2 articles (1 `sport_slug='store'`). `articles` has no `product_id`.
- `push_campaigns.campaign_type` does not exist → the promo insert fails (confirmed).
- The cart-abandonment cron job exists live (1) but not in the repo migrations.
- `membership_tiers` with HitPay plan ids: 0.
