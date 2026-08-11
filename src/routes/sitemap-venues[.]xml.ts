import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { reportServerError, toReport } from "@/lib/error-reporter.server";
import { renderSitemapUnavailable, renderUrlset, type SitemapEntry } from "@/lib/sitemap-shared";

export const Route = createFileRoute("/sitemap-venues.xml")({
  server: {
    handlers: {
      GET: async () => {
        const entries: SitemapEntry[] = [];
        try {
          const { data, error } = await supabaseAdmin
            .from("venues")
            .select("slug, updated_at")
            .eq("is_active", true)
            .eq("is_private", false)
            .not("slug", "is", null)
            .limit(5000);
          if (error) throw error;
          for (const venue of data ?? []) {
            if (!venue.slug) continue;
            entries.push({
              path: `/venues/${venue.slug}`,
              lastmod: venue.updated_at?.slice(0, 10),
              changefreq: "weekly",
              priority: "0.75",
            });
          }
        } catch (error) {
          await reportServerError({
            source: "sitemap-venues",
            route: "/sitemap-venues.xml",
            ...toReport(error),
          });
          return renderSitemapUnavailable();
        }
        return renderUrlset(entries);
      },
    },
  },
});
