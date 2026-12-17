/**
 * Builds head() meta + Article/Breadcrumb JSON-LD for a blog post.
 *
 * Emits:
 *  - canonical + og:url
 *  - OpenGraph (article) — title, description, image, locale, site_name,
 *    published_time, modified_time
 *  - Twitter Card (summary_large_image) — title, description, image
 *  - JSON-LD Article (with image, author, publisher, mainEntityOfPage,
 *    datePublished, dateModified) + BreadcrumbList (Home → Blog → Post)
 *
 * Validated against Google Rich Results Test + schema.org validator.
 */
import { APP_ORIGIN, APP_BRAND } from "@/lib/routes";

export interface SeoArticleInput {
  path: string;
  title: string;
  description: string;
  datePublished: string; // ISO yyyy-mm-dd
  dateModified?: string; // ISO; defaults to datePublished
  keywords: string;
  /** Absolute or root-relative URL. Defaults to brand OG fallback. */
  image?: string;
  /** Short post title for breadcrumb (defaults to title). */
  breadcrumbName?: string;
  /**
   * Named human author. When set, the Article's schema.org author becomes a
   * Person (name + jobTitle, employed by the brand) instead of the brand
   * Organization — the E-E-A-T signal Google looks for on guide content.
   */
  author?: { name: string; role?: string };
}

const DEFAULT_OG_IMAGE = `${APP_ORIGIN}/og-default.jpg?v=3`;

/**
 * Paths that still serve `noindex, follow` from buildSeoArticleHead.
 *
 * Packet 2G (2026-12-14) parked the 16 legacy hand-written guides here after
 * they were flagged as thin in the crawled-not-indexed report. Lifted
 * 2026-12-15 (owner decision, via Main) once the CMS article library was
 * serving again and a duplication check cleared them: the highest vocabulary
 * overlap between any guide and any of the 50 live articles was 0.134, so
 * none of them repeats a live article. The mechanism stays, empty, so a page
 * can be pulled from the index in one line, and sitemap-blog.xml filters on
 * isLegacyNoindexed so a noindex page can never be submitted again.
 */
export const LEGACY_NOINDEX = new Set<string>([
  // Re-applied 2026-12-17 (AdSense lane, owner-approved): these are the
  // thinnest pages in sitemap-blog.xml, 441 to 735 words, against the
  // /editorial-policy promise that template pages stay out of search until
  // they are real. `follow` stays on so their links still pass. Removing a
  // path here puts it back in the sitemap in the same commit.
  "/blog/padel-malaysia-2026-guide",
  "/blog/padel-subang-where-to-play",
  "/blog/subang-futsal-playbook",
  "/blog/futsal-tactics-5-a-side-guide",
  "/blog/badminton-petaling-jaya-courts",
  "/blog/kl-padel-court-guide",
  "/blog/sunway-pickleball-scene",
  "/blog/bangsar-running-routes",
  "/blog/halal-sports-nutrition-malaysia",
  "/blog/how-to-host-your-first-sports-session",
  "/blog/sports-community-malaysia",
  "/blog/women-sports-malaysia",
  "/blog/sports-near-me-malaysia",
]);

/**
 * Blog posts that are now permanent redirects, not pages. Their route files
 * throw a 301 before rendering, so they must never be advertised in
 * sitemap-blog.xml — a sitemap entry that answers 301 is the same
 * contradiction as one that answers noindex.
 */
export const REDIRECTED_BLOG_PATHS = new Set<string>([
  "/blog/best-futsal-courts-kuala-lumpur",
  "/blog/pj-badminton-hall-reviews",
  "/blog/match-day-prayer-scheduling",
]);

export function isRedirectedBlogPath(path: string): boolean {
  return REDIRECTED_BLOG_PATHS.has(path);
}

export function isLegacyNoindexed(path: string): boolean {
  return LEGACY_NOINDEX.has(path);
}

export function buildSeoArticleHead(input: SeoArticleInput) {
  const url = `${APP_ORIGIN}${input.path}`;
  const modified = input.dateModified ?? input.datePublished;
  const image = input.image
    ? input.image.startsWith("http")
      ? input.image
      : `${APP_ORIGIN}${input.image}`
    : DEFAULT_OG_IMAGE;
  const breadcrumbName = input.breadcrumbName ?? input.title;

  return {
    meta: [
      { title: input.title },
      { name: "description", content: input.description },
      { name: "keywords", content: input.keywords },
      ...(isLegacyNoindexed(input.path) ? [{ name: "robots", content: "noindex, follow" }] : []),
      // OpenGraph
      { property: "og:title", content: input.title },
      { property: "og:description", content: input.description },
      { property: "og:url", content: url },
      { property: "og:type", content: "article" },
      { property: "og:locale", content: "en_MY" },
      { property: "og:site_name", content: APP_BRAND },
      { property: "og:image", content: image },
      { property: "og:image:secure_url", content: image },
      { property: "og:image:type", content: "image/jpeg" },
      { property: "og:image:width", content: "1200" },
      { property: "og:image:height", content: "630" },
      { property: "og:image:alt", content: input.title },
      { property: "article:published_time", content: input.datePublished },
      { property: "article:modified_time", content: modified },
      { property: "article:author", content: input.author?.name ?? APP_BRAND },
      { property: "article:section", content: "Sports" },
      // Twitter Card
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: input.title },
      { name: "twitter:description", content: input.description },
      { name: "twitter:image", content: image },
      { name: "twitter:image:alt", content: input.title },
    ],
    links: [{ rel: "canonical", href: url }],
    scripts: [
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@graph": [
            {
              "@type": "Article",
              "@id": `${url}#article`,
              headline: input.title,
              description: input.description,
              image: [image],
              datePublished: input.datePublished,
              dateModified: modified,
              inLanguage: "en-MY",
              keywords: input.keywords,
              author: input.author
                ? {
                    "@type": "Person",
                    name: input.author.name,
                    ...(input.author.role ? { jobTitle: input.author.role } : {}),
                    worksFor: { "@type": "Organization", name: APP_BRAND, url: APP_ORIGIN },
                  }
                : {
                    "@type": "Organization",
                    name: APP_BRAND,
                    url: APP_ORIGIN,
                  },
              publisher: {
                "@type": "Organization",
                name: APP_BRAND,
                url: APP_ORIGIN,
                logo: {
                  "@type": "ImageObject",
                  url: `${APP_ORIGIN}/og-default.jpg?v=3`,
                },
              },
              mainEntityOfPage: { "@type": "WebPage", "@id": url },
            },
            {
              "@type": "BreadcrumbList",
              itemListElement: [
                {
                  "@type": "ListItem",
                  position: 1,
                  name: "Home",
                  item: APP_ORIGIN,
                },
                {
                  "@type": "ListItem",
                  position: 2,
                  name: "Blog",
                  item: `${APP_ORIGIN}/blog`,
                },
                {
                  "@type": "ListItem",
                  position: 3,
                  name: breadcrumbName,
                  item: url,
                },
              ],
            },
          ],
        }),
      },
    ],
  };
}
