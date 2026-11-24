import { loadStoreNavigation } from "@/lib/store/store-navigation.loader";
import { StoreNavigation } from "@/components/store/StoreNavigation";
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
import { listProducts } from "@/lib/store.functions";
import { getLiveStorefrontContent } from "@/lib/store-public.functions";
import { normalizeLiveStorefrontHome } from "@/components/store/useStorefrontData";
import { withDeadline, SSR_LOADER_DEADLINE_MS } from "@/lib/ssr-deadline";

export const Route = createFileRoute("/_tabs/store")({
  // R224: same RELEASED public product projection + normalization as the
  // browser storefront. No draft/import/supplier/private catalog rows.
  // Bound SSR cold reads; failures degrade to the original client query.
  loader: () => {
    const read = Promise.all([
      listProducts({ data: { sort: "new", limit: 40 } }),
      getLiveStorefrontContent().catch(() => ({ sections: [], collections: [] })),
    ])
      .then(([rows, content]) => normalizeLiveStorefrontHome(rows, content))
      .catch(() => null);
    return Promise.all([
      withDeadline(read, SSR_LOADER_DEADLINE_MS, null, "public-storefront"),
      loadStoreNavigation(),
    ]).then(([publicCatalog, navigation]) => ({ publicCatalog, navigation }));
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
  head: () => ({
    meta: [
      { title: "Official Store | ILWIR SPORTS" },
      {
        name: "description",
        content:
          "Preorder the ILWIR Obsidian Energy flagship — Signal Jersey, Match Kit and Complete Player System — plus Momentum, Ascend and Relentless XP power-ups. Built for players who carry more than a number.",
      },
      {
        name: "keywords",
        content:
          "ILWIR Obsidian Energy, Obsidian Energy preorder, football match kit Malaysia, Muslim sportswear, futsal kit, XP boost",
      },
      { name: "robots", content: "index,follow" },
      { property: "og:title", content: "Official Store | ILWIR SPORTS" },
      {
        property: "og:description",
        content:
          "Preorder the ILWIR Obsidian Energy flagship plus digital XP power-ups. Built for players who carry more than a number.",
      },
      { property: "og:url", content: "https://ilwirsports.app/store" },
      { property: "og:type", content: "website" },
      { property: "og:site_name", content: "ILWIR SPORTS" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: "Official Store | ILWIR SPORTS" },
      {
        name: "twitter:description",
        content:
          "ILWIR Obsidian Energy preorder flagship, plus Momentum, Ascend and Relentless XP power-ups.",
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
          description: "Preorder the ILWIR Obsidian Energy flagship, plus digital XP power-ups.",
          inLanguage: "en",
          isPartOf: {
            "@type": "WebSite",
            name: "ILWIR SPORTS",
            url: "https://ilwirsports.app",
          },
          mainEntity: {
            "@type": "ItemList",
            name: "ILWIR official catalog",
            url: "https://ilwirsports.app/store",
          },
        }),
      },
    ],
  }),
  component: function StoreRoute() {
    const { t } = useI18n();
    const earlyAccessPromoEnabled = useFeatureFlag("store_early_access_promo").enabled;
    const search = Route.useSearch();
    const { publicCatalog, navigation } = Route.useLoaderData();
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
          <ReportingErrorBoundary source="store-promo-banner" fallback={() => null}>
            <PromoBanner />
          </ReportingErrorBoundary>
          <ReportingErrorBoundary source="store-early-access" fallback={() => null}>
            <EarlyAccessGreeting />
          </ReportingErrorBoundary>
          <div className="px-5 pt-4">
            <ReportingErrorBoundary source="store-membership-banner" fallback={() => null}>
              <MembershipInlineBanner
                eyebrow={t("store.membershipBanner.eyebrow")}
                title={t("store.membershipBanner.title")}
                subtitle={
                  earlyAccessPromoEnabled
                    ? t("store.membershipBanner.subtitle")
                    : "Explore your verified membership benefits"
                }
              />
            </ReportingErrorBoundary>
          </div>
          {/* Keep motion-enhanced product cards visible without JavaScript.
              Only this static no-JS CSS overrides the initial reveal opacity;
              hydrated customers retain the normal animation. */}
          <noscript>
            <style>{`[data-ilwir-store-reveal] { opacity: 1 !important; transform: none !important; }`}</style>
          </noscript>
          <StoreNavigation initialNavigation={navigation} placement="header" />
          <Storefront
            source="live"
            mode="real"
            initialHome={publicCatalog}
            initialCategory={search?.c}
            initialQuery={search?.q}
          />
          <StoreNavigation initialNavigation={navigation} placement="footer" />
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
