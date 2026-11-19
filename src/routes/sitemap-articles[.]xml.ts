/**
 * Article sitemap: public, published AND explicitly index-eligible records.
 *
 * Fail closed when the database is unavailable or only a partial page was
 * returned. Never tell crawlers "200 OK, empty sitemap" during an outage.
 */
import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";
import { renderUrlset, renderSitemapUnavailable, type SitemapEntry } from "@/lib/sitemap-shared";
import { isSitemapEligiblePublishedArticle } from "@/lib/seo-editorial-evidence-policy";

export const Route = createFileRoute("/sitemap-articles.xml")({
  server: {
    handlers: {
      GET: async () => {
        try {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          // Exact source size protects against Supabase row caps and truncation.
          // Excluded session stories and explicit editor noindex must NOT be
          // re-added to XML merely because their status remains published.
          const { data, error, count } = await supabaseAdmin
            .from("articles")
            .select("slug, updated_at, status, metadata", { count: "exact" })
            .eq("status", "published")
            .order("updated_at", { ascending: false })
            .limit(5000);
          if (error || !Array.isArray(data) || count === null || count !== data.length) {
            return renderSitemapUnavailable();
          }
          const entries: SitemapEntry[] = data
            .filter(isSitemapEligiblePublishedArticle)
            .map((row) => ({
              path: `/blog/${row.slug}`,
              lastmod: row.updated_at ? row.updated_at.slice(0, 10) : undefined,
              changefreq: "monthly",
              priority: "0.8",
            }));
          return renderUrlset(entries);
        } catch {
          return renderSitemapUnavailable();
        }
      },
    },
  },
});
