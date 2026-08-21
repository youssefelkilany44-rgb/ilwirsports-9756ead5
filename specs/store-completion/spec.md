# ILWIR Store — Completion Program (code-grounded)

Status legend: ✅ done · 🟠 partial/verify · 🔴 real gap · ⚫ do-not-rebuild

Scope guard (constitution): GIT ≠ LIVE. Do NOT touch `api.public.webhooks.hitpay.ts`,
`reserve_order_stock`, or the pricing engine (`orders_recompute_totals` / `store-pricing.ts`).
No stack migration. Verify with live evidence, not green tests alone.

## Reality map (verified in worktree `join-hotfix`, 2026-08-21)

| Pillar | Mission framing | Actual code state |
|---|---|---|
| 1. URL importer (Glitching/PagePilot-style) | "build it" | ⚫✅ **Already built** — `src/lib/product-import.functions.ts` (847 lines): direct fetch → `r.jina.ai` public-reader fallback → Lovable AI gateway (`gemini-2.5-flash`) brand rewrite. Routes `admin.import-audit`, `admin.import-verify`. Spec `specs/one-link-product-importer`. AliExpress "fails by design" (bot wall → reader fallback). **Do not rebuild; only polish/verify.** |
| 2a. SEO articles | "build / not working" | ⚫✅ Engine built — `generateArticleDraft` (Lovable gateway, DB-grounded, saves draft), `admin-article-batch`, 12 SEO routes. "Not working" ⇒ almost certainly missing `LOVABLE_API_KEY` or AI credits (402). **Verify env, not code.** |
| 2b. Product→article auto-gen | required | ✅ **Shipped this turn** — see below. |
| 2c. Google Merchant / Meta / TikTok feed | "audit compliance" | ⚫✅ Built + tested — `store-feed.server.ts` emits id, title, description, link, image_link, availability (real stock), price, brand="ILWIR Sports", condition="new", gtin/mpn, google_product_category. Tests: `store-feed.test.ts`, `store-feed-catalog-truth.test.ts`, `store-feed-head.test.ts`. **Compliant; just needs GSC/Merchant submission (owner).** |
| 3. Mobile-first luxury admin | overhaul | 🔴 **Real gap.** `admin.store.tsx` (525 ln, ~6 `md:` breakpoints), `admin.store.products.tsx` (4,140 ln) are desktop-first. Orders/products not phone-friendly. Biggest remaining chunk. |
| 4. Test suite | run | 🟠 Vitest suite green (2,526). Add coverage per feature as shipped. |

## Shipped this turn (increment 1)
`feat(seo): product→SEO article auto-generator`
- `src/lib/product-article.functions.ts` — pure helpers (`buildProductArticleMessages`,
  `ensurePdpCta`, `buildFaqJsonLd`, `assembleProductArticle`, `slugifyProductArticle`,
  `ProductArticleOutput`) + `generateProductArticleDraft` (on-demand admin server fn) +
  `maybeAutoDraftProductArticle` (best-effort, OFF unless `ILWIR_AUTO_PRODUCT_ARTICLE=1`).
- `admin.functions.ts` `upsertProduct` — one guarded best-effort call on publish (never blocks).
- `src/test/product-article.test.ts` — 13 tests (PDP-link guarantee, size-guide prompt,
  pillars, graceful degradation, FAQPage JSON-LD, slug safety, thin-output rejection).
- Reuses `articles` table + Lovable gateway. **Zero migration.** Drafts saved status='draft'
  for human review; article is tagged `sport_slug='store'` and links to `/product/$slug`.

## Prioritized remaining program (next sessions)
1. 🔴 **Mobile-first admin overhaul** — start with the highest-traffic surfaces (orders list from
   the owner's screenshot, then products). Responsive card/table switcher, 44px touch targets,
   sticky quick-action bar, executive inventory cards (Total / Active / Physical stock / Reserved
   held / Net available / Low-stock). Reuse the `reserved` field already shipped.
2. 🟠 **Wire `generateProductArticleDraft` into admin UI** — a "Draft marketing article" button on
   the product editor + list; surface result in `admin.articles`.
3. 🟠 **Verify SEO live** — confirm `LOVABLE_API_KEY` + credits in prod; run one real article gen;
   submit feeds to Google Merchant + GSC (owner action).
4. 🟠 **Importer polish** — confirm variant/size extraction on a live Shopee/Lazada URL; map to
   ILWIR sizes; note AliExpress limitation in the admin UI.

## Owner-gated (do NOT perform; list in every report)
- Apply migrations to prod: `20260821140000` (reservation), `20260818160000`, `20260820000000`.
- Publish the Lovable app (nothing above reaches customers until published).
- Set `LOVABLE_API_KEY` + top up AI credits; optionally set `ILWIR_AUTO_PRODUCT_ARTICLE=1`.
- Google Merchant Center + Search Console submission; HitPay live keys.
