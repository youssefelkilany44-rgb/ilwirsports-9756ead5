import { createFileRoute } from "@tanstack/react-router";
import { FeatureGate } from "@/components/feature/FeatureGate";
import { Storefront } from "@/components/store/Storefront";
import { PromoBanner } from "@/components/store/PromoBanner";
import { MembershipInlineBanner } from "@/components/membership/MembershipEntry";
import { EarlyAccessGreeting } from "@/components/membership/EarlyAccessGreeting";
import { useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/_tabs/store")({
  head: () => ({
    meta: [
      { title: "ILWIR Home Kit | ILWIR SPORTS" },
      {
        name: "description",
        content:
          "Choose the official ILWIR Home Kit: Signal Jersey, Match Kit, or Complete Player System in sizes XS to 6XL.",
      },
      {
        name: "keywords",
        content:
          "ILWIR Home Kit, ILWIR Signal Jersey, football match kit Malaysia, Muslim sportswear, futsal kit",
      },
      { name: "robots", content: "index,follow" },
      { property: "og:title", content: "ILWIR Home Kit | ILWIR SPORTS" },
      {
        property: "og:description",
        content:
          "One official kit. Three honest packages. Built for players who carry more than a number.",
      },
      { property: "og:url", content: "https://ilwirsports.app/store" },
      { property: "og:type", content: "website" },
      { property: "og:site_name", content: "ILWIR SPORTS" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: "ILWIR Home Kit | ILWIR SPORTS" },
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
          name: "ILWIR Home Kit",
          url: "https://ilwirsports.app/store",
          description: "Official ILWIR SPORTS Home Kit packages in sizes XS to 6XL.",
          inLanguage: "en",
          isPartOf: {
            "@type": "WebSite",
            name: "ILWIR SPORTS",
            url: "https://ilwirsports.app",
          },
          mainEntity: {
            "@type": "ItemList",
            name: "ILWIR Home Kit packages",
            url: "https://ilwirsports.app/product/ilwir-home-kit",
          },
        }),
      },
    ],
  }),
  component: function StoreRoute() {
    const { t } = useI18n();
    return (
      <FeatureGate feature="store">
        <PromoBanner />
        <EarlyAccessGreeting />
        <div className="px-5 pt-4">
          <MembershipInlineBanner
            eyebrow={t("store.membershipBanner.eyebrow")}
            title={t("store.membershipBanner.title")}
            subtitle={t("store.membershipBanner.subtitle")}
          />
        </div>
        <Storefront source="live" mode="real" />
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
