# Spec 036 — Five-star storefront price integrity and admin operations

Status: implementing targeted P0 source fix and comprehensive A/B/C/D tasks. Owner annotations: 19 labeled screenshots, 9 November 2026. This spec complements 034 (Arena/session) and 035 (merchant MCP) rather than rewriting their history.

## User stories and measurable requirements

**US1 Buyer trust / pricing** — As a guest, Pro/Elite member or rewards user, I see an honest **regular/base price** until a valid *server commerce quote* for selected product, variant, quantity and customization exists. When the quote is valid, the kit card, headline, sticky CTA, cart, shipping, checkout, payment request and receipt agree. Regular price = RM35/RM75/RM110 for the three Obsidian Energy kits. An illustrative RM104.50 is 5% off the RM110 kit, not a second catalog price. Unselected kits never infer a final discount from local membership state. Promo, first-order, bundle, XP and membership rules are decided server-side; no client-side additive stacked discount or fabricated eligibility. Preserve immutable prior order amounts.

**US2 Player Command Center** — Admin user-directory filters and tables support 320/375/536/768/desktop widths without viewport overflow; scrolling tables are labeled and keyboard-accessible. Classification and orphan identity findings remain staff-only, audited, not auto-remediated. Atlas shows only verified/coarsened user-provided locations where privacy thresholds permit, not guessed positions. When 140 users are unmappable, provide helpful fallback without an empty spinning globe. Insights labels define users/events/time windows; actual backend freshness, sampling and RLS boundaries are demonstrated. Admin user activity is role-scoped, purpose-limited and privacy-safe (no keystroke/session surveillance).

**US3 Marketplace seller readiness** — Product exports use up-to-date, exact TikTok Shop MY and Shopee Malaysia category templates with required image URLs, parcel data, SKU/variants, shipping attributes, validation and a Rejected sheet; current prototype provisional templates cannot claim Seller Centre acceptance. Real upload-validation evidence must come from an authorized seller test workflow.

**US4 Page import and MCP** — A staff operator can provide a permitted public source product URL or a secure Apify dataset items URL, see extracted facts/images/errors, preview field mapping, create an **inactive** draft with truthful price/SKU/stock/rights, and optionally edit it via remote ILWIR SPORTS MCP. No login/CAPTCHA bypass, counterfeit, unauthorized image cloning or publication without explicit approval. Provide a ready agent prompt and URL instructions. Scraper tools are pluggable, rate limited, SSRF-blocked and source-rights aware.

**US5 Operations clarity** — Offers, promo codes, membership, XP/rewards and AOV gifts use server quote and non-stacking rules, with explicit Preview and active state. Homepage edits remain drafts until a guarded publish action. Never remove the only publish/rollback mechanism merely to declutter the top bar: relocate/contextualize the control if desired. Analytics separate live versus sandbox, 30/60-day windows, orders vs paid orders, funnel semantics and missed attribution; no synthetic conversions. Store Brain clearly distinguishes insight generation, recommendations, approved campaigns and actual sent/delivered events; opt-in email/FCM/WhatsApp flows require channel-specific consent, opt-out, frequency cap, approval and durable audit. Health distinguishes expected anonymous raw-table denial from RLS filtered access, and does not suppress genuine privacy gaps. Feed-vs-store comparison respects variant-level title and stock truth. Wishlist alerts distinguish queued events, consenting recipients, sent, delivered, failed and deduplication.

## Nonfunctional, data and release rules

- Constitution I: GitHub != customer-published Lovable build. Independently prove code, DB, MCP, deployed bundle, browser, payment provider.
- Constitution II: Only `calculateCommerceQuote` server authority for discounts; preserve server price and authenticated tier/reward resolution; order snapshot immutable.
- Principle III: No client grants on sensitive `profiles` columns, no exposing private `products` table to anon just to satisfy health. Analyze grant/RLS semantics before migration.
- Minimum 44px touch targets, responsive 320/375/536/768+ viewport, keyboard focus, no unscrollable table/truncated money.
- Store owner authorizes *no* real-money test, no customer messaging, no live payment mode switch, no auto-publish or dataset import without review in this task. Read-only production inspections allowed.
- Marketing: use separate per-channel permission, cancellation/suppression, quotas and cost caps. No automated messages to all signups by default.
- Scraping: respect terms, copyright, rate limits, robots restrictions as applicable, rights-verified media; do not defeat authentication or anti-bot gates.
- Phase D gates remain unchecked without screenshot/log/response IDs and role-scoped end-to-end evidence.

## Acceptance

Price: at qty1 with no valid quote all views show MYR110.00 base; once validated server quote gives MYR104.50 (e.g. Pro 5%), selected card/hero/sticky show that same effective amount and regular price; any other promotion uses quote, not speculative Pro math. At qty>1 distinguish per-unit and total. Front-end tests, guest/Pro/Elite/reward cross-channel QA, international shipping and backend paid quote readback required.

19 separately tracked annotation rows and all missing items in `tasks.md`; source/claim status in `analysis.md`. No checkbox for visual impression alone.
