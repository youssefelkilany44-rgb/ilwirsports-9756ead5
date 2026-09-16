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
  // Launch catalog (2026-09-16, CLOSED): House Jersey — Obsidian plus the
  // Momentum / Ascend / Relentless XP power-ups. The head must name the
  // launch catalog, never the archived Obsidian Energy line, so the tab
  // title, SEO and feeds stay truthful after the catalog correction lands.
  head: () => ({
    meta: [
      { title: "The House Store | ILWIR SPORTS" },
      {
        name: "description",
        content:
          "Shop the official ILWIR House Jersey — Obsidian, plus Momentum, Ascend and Relentless XP power-ups. Built for players who carry more than a number.",
      },
      {
        name: "keywords",
        content:
          "ILWIR House Jersey, Obsidian jersey, football match kit Malaysia, Muslim sportswear, futsal kit, XP boost",
      },
      { name: "robots", content: "index,follow" },
      { property: "og:title", content: "The House Store | ILWIR SPORTS" },
      {
        property: "og:description",
        content:
          "One official jersey plus digital XP power-ups. Built for players who carry more than a number.",
      },
      { property: "og:url", content: "https://ilwirsports.app/store" },
      { property: "og:type", content: "website" },
      { property: "og:site_name", content: "ILWIR SPORTS" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: "The House Store | ILWIR SPORTS" },
      {
        name: "twitter:description",
        content: "House Jersey — Obsidian, plus Momentum, Ascend and Relentless XP power-ups.",
      },
    ],
    links: [{ rel: "canonical", href: "https://ilwirsports.app/store" }],
    scripts: [
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "CollectionPage",
          name: "The House Store",
          url: "https://ilwirsports.app/store",
          description: "Official ILWIR House Jersey — Obsidian, plus digital XP power-ups.",
          inLanguage: "en",
          isPartOf: {
            "@type": "WebSite",
            name: "ILWIR SPORTS",
            url: "https://ilwirsports.app",
          },
          mainEntity: {
            "@type": "ItemList",
            name: "ILWIR launch catalog",
            url: "https://ilwirsports.app/store",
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
