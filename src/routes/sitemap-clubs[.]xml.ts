import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { reportServerError, toReport } from "@/lib/error-reporter.server";
import { renderSitemapUnavailable, renderUrlset, type SitemapEntry } from "@/lib/sitemap-shared";

export const Route = createFileRoute("/sitemap-clubs.xml")({
  server: {
    handlers: {
      GET: async () => {
        const entries: SitemapEntry[] = [];
        try {
          const { data, error } = await supabaseAdmin
            .from("clubs")
            .select("slug, updated_at")
            .eq("is_public", true)
            .not("slug", "is", null)
            .limit(5000);
          if (error) throw error;
          for (const c of data ?? []) {
            if (!c.slug) continue;
            entries.push({
              path: `/club/${c.slug}`,
              lastmod: c.updated_at?.slice(0, 10),
              changefreq: "weekly",
              priority: "0.8",
            });
          }
        } catch (err) {
          await reportServerError({
            source: "sitemap-clubs",
            route: "/sitemap-clubs.xml",
            ...toReport(err),
          });
          return renderSitemapUnavailable();
        }
        return renderUrlset(entries);
      },
    },
  },
});
