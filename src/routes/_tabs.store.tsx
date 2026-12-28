import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { FeatureGate } from "@/components/feature/FeatureGate";
import { Storefront } from "@/components/store/Storefront";
import { PromoBanner } from "@/components/store/PromoBanner";
import { MembershipInlineBanner } from "@/components/membership/MembershipEntry";
import { EarlyAccessGreeting } from "@/components/membership/EarlyAccessGreeting";
import { ReportingErrorBoundary } from "@/components/ReportingErrorBoundary";
import { TabErrorFallback } from "@/components/TabErrorFallback";
import { useI18n } from "@/lib/i18n";
import { useFeatureFlag } from "@/lib/feature-flags";
import { fetchLiveStorefrontHome } from "@/components/store/useStorefrontData";
import { getStorefrontSeoProducts } from "@/lib/store-public.functions";
import { withDeadline } from "@/lib/ssr-deadline";

// The crawlable page gets its own, shorter budget. It is a six-column read off
// the same released view (no metadata jsonb, no children), measured at the
// view's floor, and it only runs when the visitor projection already missed
// its deadline — so this is the fallback path's cost, not the normal path's.
const STORE_SEO_DEADLINE_MS = 1200;

// The crawlable list changes only when the catalogue does, but head() needs it
// on every request whose visitor projection missed. Reading it AFTER the loader
// settles is what stacked the two budgets: 1500 ms for the projection, then up
// to 900 ms for this list. Cached per isolate for a minute, holding the promise
// rather than the rows, so concurrent misses share one read instead of
// stampeding, and the read stops multiplying at exactly the moment the database
// is the thing struggling. An empty or failed read is not cached.
const SEO_LIST_TTL_MS = 60_000;
let seoListCache: { startedAt: number; items: Promise<Array<Record<string, any>>> } | null = null;

// The last catalogue this isolate could honestly publish. Used ONLY when both
// reads missed; a read that answered with nothing is believed, not overridden.
let lastKnownCrawlableItems: Array<Record<string, any>> = [];

function refreshCrawlableProducts(): Promise<Array<Record<string, any>>> {
  const now = Date.now();
  if (seoListCache && now - seoListCache.startedAt < SEO_LIST_TTL_MS) return seoListCache.items;
  const items = getStorefrontSeoProducts()
    .then((rows) => {
      const list = Array.isArray(rows) ? rows : [];
      // An answered empty list clears the stale rows: removed products must
      // not keep advertising in JSON-LD.
      lastKnownCrawlableItems = list;
      return list;
    })
    .catch(() => [] as Array<Record<string, any>>);
  const entry = { startedAt: now, items };
  seoListCache = entry;
  items.then((rows) => {
    if (!rows.length && seoListCache === entry) seoListCache = null;
  });
  return items;
}

function crawlableProducts(): Promise<Array<Record<string, any>>> {
  // Stale-while-revalidate: once this isolate has published a list, answer
  // from it immediately and refresh in the background when the TTL lapses,
  // instead of making head() wait on a slow read after the loader deadline.
  if (lastKnownCrawlableItems.length) {
    if (!seoListCache || Date.now() - seoListCache.startedAt >= SEO_LIST_TTL_MS) {
      void refreshCrawlableProducts();
    }
    return Promise.resolve(lastKnownCrawlableItems);
  }
  return refreshCrawlableProducts();
}

export const Route = createFileRoute("/_tabs/store")({
  // The public Store loader fetches its own server projection (not just React Query).
  // Reuse a recent intent preload on tap and the recent route payload on return;
  // the Storefront query still revalidates published changes in the background.
  preloadStaleTime: 30_000,
  staleTime: 15_000,
  pendingComponent: () => (
    <main role="status" className="mx-auto max-w-6xl space-y-4 px-5 py-8">
      <p className="text-sm font-semibold text-foreground">Opening Store…</p>
      <div aria-hidden="true" className="h-32 animate-pulse rounded-2xl bg-muted/30 motion-reduce:animate-none" />
      <div aria-hidden="true" className="h-28 animate-pulse rounded-2xl bg-muted/20 motion-reduce:animate-none" />
    </main>
  ),
  // R224: same RELEASED public product projection + normalization as the
  // browser storefront. No draft/import/supplier/private catalog rows.
  // Bound SSR cold reads; failures degrade to the original client query.
  loader: () => {
    // Warm the cheap crawlable list alongside the visitor projection: head()
    // only needs it when the projection misses, and starting it here runs the
    // two deadlines in parallel instead of stacking 1.5 s + 0.9 s.
    if (typeof window === "undefined") void crawlableProducts();
    const read = fetchLiveStorefrontHome().catch(() => null);
    // 1.5s: a slow catalogue read must not hold the tab on "Opening Store...".
    // The Storefront client query takes over and fills the grid when it lands
    // (initialHome is only a seed, and a null seed is the same path a failed
    // read already took).
    return withDeadline(read, 1_500, null, "public-storefront");
  },
  validateSearch: (s: Record<string, unknown>) =>
    z
      .object({
        c: z.string().optional(),
        q: z.string().optional(),
      })
      .parse(s),
  // Launch catalog (owner decision 2026-09-17, SUPERSEDES 2026-09-16):
  // ILWIR Obsidian Energy (preorder physical flagship) plus the Momentum /
  // Ascend / Relentless XP power-ups. The head must name the real flagship,
  // never the archived placeholder product, so the tab title, SEO and
  // feeds stay truthful after the catalog restoration lands.
  head: async ({ loaderData }) => {
    const loaded = Array.isArray((loaderData as any)?.products)
      ? ((loaderData as any).products as Array<Record<string, any>>)
      : Array.isArray(loaderData)
        ? (loaderData as Array<Record<string, any>>)
        : [];
    // The visitor projection is allowed to be slow: the tab shows its loading
    // state and the client query fills the grid when it lands. The CRAWLABLE
    // page is not allowed to be empty, because an empty ItemList is a page that
    // tells a crawler the store sells nothing. When the loader missed its
    // deadline, read the cheap list on its own shorter deadline. This never
    // feeds the rendered grid — it only fills the structured data.
    // null means the crawlable read did not answer in time; an empty array
    // means it answered and the catalogue really is empty. Those are different
    // facts and the page must not confuse them.
    const seoResult: Array<Record<string, any>> | null = loaded.length
      ? loaded
      : await withDeadline(
          crawlableProducts(),
          STORE_SEO_DEADLINE_MS,
          null,
          "storefront-seo",
        );

    // An ItemList is a statement about the catalogue, and this page used to
    // make a false one: when the projection missed AND the crawlable read
    // missed, it emitted numberOfItems 0 with an empty array, telling a crawler
    // the shop sells nothing. Measured live on d2b4248 at 11:23 that shipped on
    // 2 of 4 samples (47,219 bytes, zero product links).
    //
    // So: a read that answered is believed even when it says empty. A read that
    // did not answer falls back to the last list this isolate published, and
    // only then to saying nothing at all. Silence is honest; zero is a claim.
    const answered = loaded.length > 0 || seoResult !== null;
    const items = seoResult ?? lastKnownCrawlableItems;
    if (answered) lastKnownCrawlableItems = items;
    const itemListElement = items
      .filter((p) => typeof p?.slug === "string" && p.slug.length > 0)
      .slice(0, 50)
      .map((p, idx) => ({
        "@type": "ListItem",
        position: idx + 1,
        url: `https://ilwirsports.app/product/${p.slug}`,
        name: String(p.title ?? p.slug),
        item: {
          "@type": "Product",
          name: String(p.title ?? p.slug),
          url: `https://ilwirsports.app/product/${p.slug}`,
          ...(p.thumb_url ? { image: String(p.thumb_url) } : {}),
          offers: {
            "@type": "Offer",
            priceCurrency: String(p.currency ?? "MYR").toUpperCase(),
            price: ((Number(p.price_cents ?? 0) || 0) / 100).toFixed(2),
            availability: p.preorder
              ? "https://schema.org/PreOrder"
              : "https://schema.org/InStock",
            ...(p.billing_model === "free" || Number(p.price_cents ?? 0) === 0
              ? { isAccessibleForFree: true }
              : {}),
          },
        },
      }));
    return {
      meta: [
        { title: "Official Store | ILWIR SPORTS" },
        {
          name: "description",
          content:
            "Preorder the ILWIR Obsidian Energy flagship — Signal Jersey, Match Kit and Complete Player System. Built for players who carry more than a number.",
        },
        {
          name: "keywords",
          content:
            "ILWIR Obsidian Energy, Obsidian Energy preorder, football match kit Malaysia, Muslim sportswear, futsal kit",
        },
        { name: "robots", content: "index,follow" },
        { property: "og:title", content: "Official Store | ILWIR SPORTS" },
        {
          property: "og:description",
          content:
            "Preorder the ILWIR Obsidian Energy flagship. Built for players who carry more than a number.",
        },
        { property: "og:url", content: "https://ilwirsports.app/store" },
        { property: "og:type", content: "website" },
        { property: "og:site_name", content: "ILWIR SPORTS" },
        { name: "twitter:card", content: "summary_large_image" },
        { name: "twitter:title", content: "Official Store | ILWIR SPORTS" },
        {
          name: "twitter:description",
          content: "ILWIR Obsidian Energy preorder flagship, plus free Islamic sports guides.",
        },
      ],
      links: [{ rel: "canonical", href: "https://ilwirsports.app/store" }],
      scripts: [
        {
          type: "application/ld+json",
          children: JSON.stringify({
            "@context": "https://schema.org",
            "@type": "CollectionPage",
            name: "Official Store",
            url: "https://ilwirsports.app/store",
            description: "Preorder the ILWIR Obsidian Energy flagship, plus free Islamic sports guides.",
            inLanguage: "en",
            isPartOf: {
              "@type": "WebSite",
              name: "ILWIR SPORTS",
              url: "https://ilwirsports.app",
            },
            ...(itemListElement.length > 0
              ? {
                  mainEntity: {
                    "@type": "ItemList",
                    name: "ILWIR official catalog",
                    url: "https://ilwirsports.app/store",
                    numberOfItems: itemListElement.length,
                    itemListElement,
                  },
                }
              : {}),
          }),
        },
      ],
    };
  },
  component: function StoreRoute() {
    const { t, dir } = useI18n();
    const earlyAccessPromoEnabled = useFeatureFlag("store_early_access_promo").enabled;
    const search = Route.useSearch();
    const publicCatalog = Route.useLoaderData();
    return (
      <FeatureGate feature="store">
        {/*
          Store tab is now resilient like every other tab: a tab-level boundary
          keeps a Storefront failure from escalating to the global "Something went
          wrong" overlay, and each decorative membership banner is isolated so an
          intermittent (authed-only) banner fetch can never hide the products.
        */}
        <ReportingErrorBoundary
          source="store-tab"
          fallback={({ error, reset }) => (
            <TabErrorFallback error={error} reset={reset} labelKey="tabs.store.label" />
          )}
        >
          <div className="ilwir-store-light" dir={dir}>
          <ReportingErrorBoundary source="store-promo-banner" fallback={() => null}>
            <PromoBanner />
          </ReportingErrorBoundary>
          <ReportingErrorBoundary source="store-early-access" fallback={() => null}>
            <EarlyAccessGreeting />
          </ReportingErrorBoundary>
          {/* Keep motion-enhanced product cards visible without JavaScript.
              Only this static no-JS CSS overrides the initial reveal opacity;
              hydrated customers retain the normal animation. */}
          <noscript>
            <style>{`[data-ilwir-store-reveal] { opacity: 1 !important; transform: none !important; }`}</style>
          </noscript>
          <Storefront
            source="live" mode="real" initialHome={publicCatalog}
            initialCategory={search?.c} initialQuery={search?.q}
          />
          {/* Membership rewards come after the products (rev 4 store order). */}
          <div className="px-5 pt-4">
            <ReportingErrorBoundary source="store-membership-banner" fallback={() => null}>
              <MembershipInlineBanner
                eyebrow={t("store.membershipBanner.eyebrow")}
                title={t("store.membershipBanner.title")}
                subtitle={earlyAccessPromoEnabled ? t("store.membershipBanner.subtitle") : "Explore your verified membership benefits"}
              />
            </ReportingErrorBoundary>
          </div>
          </div>
        </ReportingErrorBoundary>
      </FeatureGate>
    );
  },
});

// Back-compat exports for existing tests that imported these symbols.
export const STORE_MAX_RETRIES = 3;
export function storeRetryDelay(attempt: number) {
  const base = Math.min(15_000, 500 * 2 ** attempt);
  return base + Math.floor(Math.random() * 250);
}
export function StorePage() {
  return <Storefront source="live" mode="real" />;
}
