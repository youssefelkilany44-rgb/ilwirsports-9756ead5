import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { renderUrlset, type SitemapEntry } from "@/lib/sitemap-shared";

export const Route = createFileRoute("/sitemap-clubs.xml")({
  server: {
    handlers: {
      GET: async () => {
        const entries: SitemapEntry[] = [];
        try {
          const { data } = await supabaseAdmin
            .from("clubs")
            .select("slug, updated_at")
            .eq("is_public", true)
            .not("slug", "is", null)
            .limit(5000);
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
          console.error("[sitemap-clubs] failed", err);
        }
        return renderUrlset(entries);
      },
    },
  },
});
