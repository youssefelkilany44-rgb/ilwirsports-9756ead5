import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { renderUrlset, type SitemapEntry } from "@/lib/sitemap-shared";

export const Route = createFileRoute("/sitemap-sessions.xml")({
  server: {
    handlers: {
      GET: async () => {
        const entries: SitemapEntry[] = [];
        try {
          const sinceIso = new Date(
            Date.now() - 1000 * 60 * 60 * 24 * 30,
          ).toISOString();
          const { data } = await supabaseAdmin
            .from("sessions")
            .select("slug, updated_at, start_at")
            .eq("visibility", "public")
            .eq("status", "scheduled")
            .not("slug", "is", null)
            .gte("start_at", sinceIso)
            .order("start_at", { ascending: true })
            .limit(5000);
          for (const s of data ?? []) {
            if (!s.slug) continue;
            entries.push({
              path: `/session/${s.slug}`,
              lastmod: (s.updated_at ?? s.start_at)?.slice(0, 10),
              changefreq: "daily",
              priority: "0.7",
            });
          }
        } catch (err) {
          console.error("[sitemap-sessions] failed", err);
        }
        return renderUrlset(entries);
      },
    },
  },
});
