# Spec036 R224 — crawlable, accessible real live storefront product cards

## Current live evidence

- R223 fixed Shipping & Returns no-JavaScript policy rendering,
  deployment be37e59a-48d5-4592-99ee-f837c02beabe; verified R223
  production acceptance PASS including full mobile Chrome no-JS test,
  29 article sitemap URLs and premium session/login/review safety.
- On R223 /store, the initial server-rendered main content is
  predominantly marketing chrome and "Refreshing...", with no real
  product cards until the React Query public list request completes.
  The site is publicly indexable and Google Search and AI-answer
  discovery need accurate source-backed product titles/links on SSR.
- Backend `listProducts` already returns the LIVE released public
  `store_public_products` catalogue view using security-barrier
  visibility, finite published row projection, existing inventory
  hydration, stock and badges. The authenticated preview/draft store
  is a separate server function and must never be used in the live
  SSR loader. The returned 6 public products currently include
  some QA-tagged catalog records; **do not change those product
  visibility rules or claim this release audited all catalog hygiene**.
- The live storefront's own hook already uses normalizations that
  preserve per-variant available vs stock, price_cents, badges,
  currency, product kind and public metadata. A separate SSR
  normalization would be a future pricing/inventory drift bug.

## R224 architecture

1. Add `normalizeLiveStorefrontHome(rows,content)` to the
   existing `components/store/useStorefrontData.ts` module so both
   initial SSR loader and client query use one mapping for product,
   collection and section data. No changed price math or product
   visibility. Malformed/null data yields no fabricated products.
2. `/_tabs/store` route loader calls only `listProducts` with
   the **same exact sort=new limit=40 arguments** used by its hook,
   and existing `getLiveStorefrontContent`. The result is the shared
   normalized payload. A source failure or bounded 5-second SSR
   deadline returns null, allowing the original client-side query
   to recover without claiming an empty live catalog as success.
3. `Storefront` accepts optional `initialHome`, passed into
   `useStorefrontHome` as React Query `initialData` for **live**
   source only. Admin preview never takes public cached source.
4. Preserve the existing motion-enhanced Reveal JS transitions;
   expose a safe static `data-ilwir-store-reveal` marker and
   no-JavaScript-only CSS override so server-rendered product cards
   don't stay invisibly at opacity:0 without script execution.
5. No changes to prices, checkout, payment, promo codes, discounts,
   member pricing, product list permissions, product publication
   states, stock availability, shipping/returns policy, Supabase
   migrations, editor drafts or manual content.

## Tests and release acceptance

- New pure live payload tests prove title/slug/price/variant available
  stock, visibility preservation, public collection/section map,
  empty malformed-source behavior, preview isolation and no-JS
  reveal markup. Existing `store-normalize-product` and T082
  store trust tests stay green.
- Protected 8GB Windows pre-push guard must pass tsc --noEmit,
  full guard tests, 171 migrations, auth/SSR invariants, frozen lockfile,
  committed-source closure and diff review.
- Merge exact reviewed head 0 behind main only; Lovable must import
  exact SHA before a single deployment. No local production Vite build.
- On live 390px Chrome with JS **disabled**, `/store` should show
  genuine public catalogue product anchors (not only skeleton) with
  source-backed product names, price/stock semantics and direct
  links. Check all 6 current published public catalogue rows, but
  do not depend on static titles to remain forever as the store
  catalog can change.
- Keep R223 shipping-and-returns fallback text and no-JS readability,
  29+ published eligible article sitemap URLs, seven recent guides
  canonical/article JSON-LD, R222 seven city indexability/sitemap
  parity, plus premium session/join/login/review routes healthy.
- Google indexing, AEO/GEO citation visibility and conversion are
  independent empirical observations, NOT guaranteed results.

## Later independent work

- R225 should examine the home page's first-party public
  session/club discovery SSR, without claiming activity or venues
  that are not in database.
- Merchant must decide whether QA-tagged but published products
  belong in the public catalog; this release does not unpublish
  customer-visible products or delete test records.
- OpenSEO tracker is paid and disabled, GA4 join/host event key
  conversions still not configured; no silent spending or account
  changes in this release.
