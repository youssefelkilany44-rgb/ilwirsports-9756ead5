# Spec036 R223 — server-render public Shipping & Returns trust text

## 20 November 2026 live reproduction and source of truth
- Latest accepted live `/shipping-returns` returned HTTP 200, correct
  canonical and description, but Chrome with JavaScript **disabled**
  displayed only the page heading + "Loading...", 9 meaningful
  words in the main content. This is in the public sitemap, so a
  crawler that does not hydrate React misses both policy sections.
- Existing route `src/routes/shipping-returns.tsx` queried its
  public `getStoreTrustSettings` only in a client-side useQuery.
- The authenticated admin's actual `store_settings` row on the
  current production Supabase backend has null
  `delivery_window_text` and null `returns_policy_text`.
  The existing seven-language i18n fallback texts are therefore
  the **only currently configured public terms**. Do not invent
  shipping dates, returns acceptance policies, logistics or rights.
- The original page is SEO indexable and already has a canonical.
  No SEO robots/canonical/index flags should be changed.

## R223 implementation
- Move initial public trust-settings read into TanStack route `loader`
  so it contributes to SSR HTML for crawlers and visitors without JS.
- The page uses `Route.useLoaderData()` as React Query `initialData`.
  After hydration React Query may refetch the same public record;
  all other PDP/Cart trust settings remain unchanged.
- If the backend read rejects, return only the existing null
  placeholders so current localized fallbacks remain visible in SSR.
- Remove the render branch that hides sections behind "Loading...";
  the Delivery and Returns sections render immediately from the
  loader result/fallback.
- Render a semantic `<main>` instead of a layout-only outer
  div; keep all original localized heading, content and canonical
  tags. No new policy promise or made-up seller fulfillment data.

## Acceptance
- New actual server-rendered React component test checks:
  (1) admin-saved policy values in SSR HTML;
  (2) locale-specific policy and English fallback;
  (3) null settings -> existing fallbacks visible;
  (4) thrown source read -> safe fallback;
  (5) canonical and no fabricated return policies.
- Existing T082 trust row/PDP/cart contract and R221/R222 sitemap
  and noindex regressions must stay green.
- Protected Windows pre-push guard: TypeScript, guard tests, SSR,
  lockfile, migrations, source closure and diff review all pass.
- Release exact reviewed GitHub head merge to `main`, wait for
  exact Lovable imported SHA, publish once, then live no-JS
  390px mobile Chrome must show BOTH policy headings + fallback
  body paragraphs in static HTML. Confirm public title/canonical,
  /sitemap-pages.xml includes shipping returns, 29+ article sitemap
  URLs, seven recent guides, and premium session/auth/review paths.
- Do not claim SEO rank/index/AI citation gains just because
  a trust page is readable. Continue monitoring GSC independently.

## Follow-up intentionally separate from this release
- Current homepage and store are thin in no-JS SSR; they require
  actual first-party product/session information, not keyword
  stuffing or invented facts.
- Existing fallback terms should be reviewed and explicitly
  configured by the merchant in the admin `store_settings`
  before legal claims are revised.
- Six OpenSEO AEO/GEO prompts are configured but not running,
  and may consume credits. Do not turn on the paid tracker
  without owner authorization.
