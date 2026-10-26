/**
 * Sitemap child for the `articles` table.
 *
 * Only `status = 'published'` rows are advertised. `<lastmod>` is the
 * row's `updated_at` so edits trigger re-crawls naturally. The route
 * is registered in `src/routes/sitemap[.]xml.ts`.
 */
import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";
import { renderUrlset, type SitemapEntry } from "@/lib/sitemap-shared";
import { excludesNonIndexableSessionArticles } from "@/lib/session-article/visibility";

export const Route = createFileRoute("/sitemap-articles.xml")({
  server: {
    handlers: {
      GET: async () => {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data } = await supabaseAdmin
          .from("articles")
          .select("slug, updated_at")
          .eq("status", "published")
          .or(excludesNonIndexableSessionArticles)
          .order("updated_at", { ascending: false })
          .limit(5000);
        const entries: SitemapEntry[] = (data ?? []).map((row) => ({
          path: `/blog/${row.slug}`,
          lastmod: row.updated_at ? row.updated_at.slice(0, 10) : undefined,
          changefreq: "monthly",
          priority: "0.8",
        }));
        return renderUrlset(entries);
      },
    },
  },
});
