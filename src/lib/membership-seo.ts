/**
 * SEO payload for /membership: plan names and prices in the server HTML so
 * search engines and AI crawlers can read ILWIR+ / Pro / Elite pricing even
 * before any client-side read resolves.
 */
import { MEMBERSHIP_PRICING, TIER_LABEL } from "@/lib/membership-perks";

export const MEMBERSHIP_PAGE_URL = "https://ilwirsports.app/membership";

export const MEMBERSHIP_PAGE_DESCRIPTION =
  "ILWIR+, Pro and Elite. ILWIR+ RM12/mo or RM120/yr, Pro RM29/mo or RM290/yr, Elite RM59/mo or RM590/yr. Identity, hosting power and giving. Worship features always free.";

const PAID_TIERS = ["plus", "pro", "elite"] as const;

export function membershipPricingJsonLd() {
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Product",
        name: "ILWIR Membership",
        brand: { "@type": "Brand", name: "ILWIR Sports" },
        url: MEMBERSHIP_PAGE_URL,
        description: MEMBERSHIP_PAGE_DESCRIPTION,
        offers: PAID_TIERS.flatMap((tier) => {
          const pricing = MEMBERSHIP_PRICING[tier];
          const label = TIER_LABEL[tier];
          return [
            {
              "@type": "Offer",
              name: `${label} — Monthly`,
              price: pricing.monthly,
              priceCurrency: "MYR",
              url: `${MEMBERSHIP_PAGE_URL}#tier-${tier}`,
              availability: "https://schema.org/InStock",
            },
            {
              "@type": "Offer",
              name: `${label} — Yearly`,
              price: pricing.yearly,
              priceCurrency: "MYR",
              url: `${MEMBERSHIP_PAGE_URL}#tier-${tier}`,
              availability: "https://schema.org/InStock",
            },
          ];
        }),
      },
    ],
  };
}
