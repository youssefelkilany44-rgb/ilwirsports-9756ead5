/**
 * Builds head() meta + Article JSON-LD for a blog post.
 */
import { APP_ORIGIN, APP_BRAND } from "@/lib/routes";

export interface SeoArticleInput {
  path: string;
  title: string;
  description: string;
  datePublished: string; // ISO
  keywords: string;
}

export function buildSeoArticleHead(input: SeoArticleInput) {
  const url = `${APP_ORIGIN}${input.path}`;
  return {
    meta: [
      { title: input.title },
      { name: "description", content: input.description },
      { name: "keywords", content: input.keywords },
      { property: "og:title", content: input.title },
      { property: "og:description", content: input.description },
      { property: "og:url", content: url },
      { property: "og:type", content: "article" },
      { property: "og:locale", content: "en_MY" },
      { property: "article:published_time", content: input.datePublished },
      { name: "twitter:title", content: input.title },
      { name: "twitter:description", content: input.description },
    ],
    links: [{ rel: "canonical", href: url }],
    scripts: [
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "Article",
          headline: input.title,
          description: input.description,
          datePublished: input.datePublished,
          author: { "@type": "Organization", name: APP_BRAND },
          publisher: {
            "@type": "Organization",
            name: APP_BRAND,
            url: APP_ORIGIN,
          },
          mainEntityOfPage: { "@type": "WebPage", "@id": url },
        }),
      },
    ],
  };
}
