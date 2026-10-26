/**
 * Sitemap INDEX — points at the per-section child sitemaps.
 *
 * Child sitemaps:
 *   /sitemap-pages.xml     — static, canonical landing/marketing pages
 *   /sitemap-clubs.xml     — public clubs
 *   /sitemap-sessions.xml  — public, scheduled sessions with a slug
 *   /sitemap-blog.xml      — blog posts
 *   /sitemap-articles.xml  — CMS articles, advertised ONLY when at least one
 *                            `status = 'published'` row exists (AdSense gate:
 *                            an advertised child with zero URLs is a blocking
 *                            finding — never fabricate articles to fill it)
 *
 * The previous monolithic sitemap shipped a locale × sport × city
 * matrix plus every legacy `/{sport}-{city}` combination. Those URLs
 * were the primary cause of the ~1.5k "Crawled — currently not
 * indexed" / "Duplicate" exclusions in Search Console: they were
 * non-canonical variants of the same handful of landing pages. We now
 * advertise only canonical, self-referencing URLs.
 */
import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";
import { excludesNonIndexableSessionArticles } from "@/lib/session-article/visibility";

const BASE_URL = "https://ilwirsports.app";

const ALWAYS_CHILDREN = [
  "/sitemap-pages.xml",
  "/sitemap-clubs.xml",
  "/sitemap-sessions.xml",
  "/sitemap-blog.xml",
  "/sitemap-sports.xml",
  "/sitemap-products.xml",
  "/sitemap-venues.xml",
];

// Advertised only when the published-articles count is >= 1. Kept as a named
// constant (rather than deleting the route) so the child route file and its
// registration tests keep a static string to pin, while the runtime index
// never advertises an empty section.
const ARTICLES_CHILD = "/sitemap-articles.xml";

async function publishedArticleCount(): Promise<number> {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { count, error } = await supabaseAdmin
      .from("articles")
      .select("slug", { count: "exact", head: true })
      .eq("status", "published")
      .or(excludesNonIndexableSessionArticles);
    if (error || typeof count !== "number") return 0;
    return count;
  } catch {
    // Fail closed: do not advertise a child whose content cannot be verified.
    return 0;
  }
}

export const Route = createFileRoute("/sitemap.xml")({
  server: {
    handlers: {
      GET: async () => {
        const today = new Date().toISOString().slice(0, 10);
        const children =
          (await publishedArticleCount()) > 0
            ? [...ALWAYS_CHILDREN.slice(0, 4), ARTICLES_CHILD, ...ALWAYS_CHILDREN.slice(4)]
            : [...ALWAYS_CHILDREN];
        const xml = [
          `<?xml version="1.0" encoding="UTF-8"?>`,
          `<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">`,
          ...children.map(
            (p) =>
              `  <sitemap>\n    <loc>${BASE_URL}${p}</loc>\n    <lastmod>${today}</lastmod>\n  </sitemap>`,
          ),
          `</sitemapindex>`,
        ].join("\n");

        return new Response(xml, {
          headers: {
            "Content-Type": "application/xml",
            "Cache-Control": "public, max-age=3600",
          },
        });
      },
    },
  },
});
