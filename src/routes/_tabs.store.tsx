import { createFileRoute } from "@tanstack/react-router";
import { FeatureGate } from "@/components/feature/FeatureGate";
import { Storefront } from "@/components/store/Storefront";
import { PromoBanner } from "@/components/store/PromoBanner";
import { MembershipInlineBanner } from "@/components/membership/MembershipEntry";
import { EarlyAccessGreeting } from "@/components/membership/EarlyAccessGreeting";
import { ReportingErrorBoundary } from "@/components/ReportingErrorBoundary";
import { TabErrorFallback } from "@/components/TabErrorFallback";
import { useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/_tabs/store")({
  head: () => ({
    meta: [
      { title: "ILWIR Obsidian Energy | ILWIR SPORTS" },
      {
        name: "description",
        content:
          "Choose the official ILWIR Obsidian Energy kit: Signal Jersey, Match Kit, or Complete Player System in sizes XS to 6XL.",
      },
      {
        name: "keywords",
        content:
          "ILWIR Obsidian Energy, ILWIR Signal Jersey, football match kit Malaysia, Muslim sportswear, futsal kit",
      },
      { name: "robots", content: "index,follow" },
      { property: "og:title", content: "ILWIR Obsidian Energy | ILWIR SPORTS" },
      {
        property: "og:description",
        content:
          "One official kit. Three honest packages. Built for players who carry more than a number.",
      },
      { property: "og:url", content: "https://ilwirsports.app/store" },
      { property: "og:type", content: "website" },
      { property: "og:site_name", content: "ILWIR SPORTS" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: "ILWIR Obsidian Energy | ILWIR SPORTS" },
      {
        name: "twitter:description",
        content: "Signal Jersey, Match Kit, or Complete Player System. Sizes XS to 6XL.",
      },
    ],
    links: [{ rel: "canonical", href: "https://ilwirsports.app/store" }],
    scripts: [
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "CollectionPage",
          name: "ILWIR Obsidian Energy",
          url: "https://ilwirsports.app/store",
          description: "Official ILWIR Obsidian Energy kit packages in sizes XS to 6XL.",
          inLanguage: "en",
          isPartOf: {
            "@type": "WebSite",
            name: "ILWIR SPORTS",
            url: "https://ilwirsports.app",
          },
          mainEntity: {
            "@type": "ItemList",
            name: "ILWIR Obsidian Energy packages",
            url: "https://ilwirsports.app/product/ilwir-obsidian-energy",
          },
        }),
      },
    ],
  }),
  component: function StoreRoute() {
    const { t } = useI18n();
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
            <TabErrorFallback error={error} reset={reset} label="Store" />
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
                subtitle={t("store.membershipBanner.subtitle")}
              />
            </ReportingErrorBoundary>
          </div>
          <Storefront source="live" mode="real" />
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
