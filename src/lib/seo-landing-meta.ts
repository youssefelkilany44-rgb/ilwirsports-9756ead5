/**
 * Builds head() meta + JSON-LD for a sport+region SEO landing page.
 * Centralized so every landing page emits consistent Organization,
 * FAQPage and BreadcrumbList structured data.
 */
import { APP_ORIGIN, APP_BRAND } from "@/lib/routes";

export interface SeoLandingInput {
  path: string; // e.g. "/futsal-malaysia"
  title: string;
  description: string;
  faqs: { q: string; a: string }[];
  sport: string;
  region: string;
}

export function buildSeoLandingHead(input: SeoLandingInput) {
  const url = `${APP_ORIGIN}${input.path}`;
  return {
    meta: [
      { title: input.title },
      { name: "description", content: input.description },
      {
        name: "keywords",
        content: `${input.sport}, ${input.region}, ${input.sport} ${input.region}, sports app malaysia, find ${input.sport.toLowerCase()} near me`,
      },
      { property: "og:title", content: input.title },
      { property: "og:description", content: input.description },
      { property: "og:url", content: url },
      { property: "og:type", content: "website" },
      { property: "og:locale", content: "en_MY" },
      { property: "og:locale:alternate", content: "ms_MY" },
      { name: "twitter:title", content: input.title },
      { name: "twitter:description", content: input.description },
    ],
    links: [{ rel: "canonical", href: url }],
    scripts: [
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@graph": [
            {
              "@type": "WebPage",
              name: input.title,
              url,
              inLanguage: "en-MY",
              isPartOf: {
                "@type": "WebSite",
                name: APP_BRAND,
                url: APP_ORIGIN,
              },
              about: {
                "@type": "SportsActivityLocation",
                name: `${input.sport} in ${input.region}`,
              },
            },
            {
              "@type": "BreadcrumbList",
              itemListElement: [
                { "@type": "ListItem", position: 1, name: "Home", item: APP_ORIGIN },
                { "@type": "ListItem", position: 2, name: input.sport, item: url },
              ],
            },
            ...(input.faqs.length > 0
              ? [
                  {
                    "@type": "FAQPage",
                    mainEntity: input.faqs.map((f) => ({
                      "@type": "Question",
                      name: f.q,
                      acceptedAnswer: { "@type": "Answer", text: f.a },
                    })),
                  },
                ]
              : []),
          ],
        }),
      },
    ],
  };
}
