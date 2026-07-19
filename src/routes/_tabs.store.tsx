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
      { title: "Store — ILWIR" },
      {
        name: "description",
        content:
          "Shop the ILWIR premium sports marketplace — curated apparel, boots, and gear chosen by players, hosts and clubs across the community.",
      },
      {
        name: "keywords",
        content:
          "ilwir store, muslim sports gear, football kit, futsal boots, training apparel, halal sportswear",
      },
      { name: "robots", content: "index,follow" },
      { property: "og:title", content: "Store — ILWIR" },
      {
        property: "og:description",
        content:
          "Premium ILWIR sports marketplace — apparel, boots, and gear curated by players, hosts and clubs.",
      },
      { property: "og:url", content: "https://ilwirsports.app/store" },
      { property: "og:type", content: "website" },
      { property: "og:site_name", content: "ILWIR" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: "Store — ILWIR" },
      {
        name: "twitter:description",
        content:
          "Premium ILWIR sports marketplace — apparel, boots, and gear curated by players, hosts and clubs.",
      },
    ],
    links: [{ rel: "canonical", href: "https://ilwirsports.app/store" }],
    scripts: [
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "CollectionPage",
          name: "ILWIR Store — Premium Sports Marketplace",
          url: "https://ilwirsports.app/store",
          description:
            "Curated apparel, boots and training gear chosen by ILWIR players, hosts and clubs.",
          inLanguage: "en",
          isPartOf: {
            "@type": "WebSite",
            name: "ILWIR Sports",
            url: "https://ilwirsports.app",
          },
          mainEntity: {
            "@type": "ItemList",
            name: "ILWIR SPORTS active products",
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
