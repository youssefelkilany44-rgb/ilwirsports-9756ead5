import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { reportServerError, toReport } from "@/lib/error-reporter.server";
import { renderSitemapUnavailable, renderUrlset, type SitemapEntry } from "@/lib/sitemap-shared";
import { dedupeByIdentity, identityOf, isJunkSlug, recencyRank } from "@/lib/sitemap-quality";

export const Route = createFileRoute("/sitemap-venues.xml")({
  server: {
    handlers: {
      GET: async () => {
        const entries: SitemapEntry[] = [];
        try {
          const { data, error } = await supabaseAdmin
            .from("venues")
            .select("slug, name, city, updated_at")
            .eq("is_active", true)
            .eq("is_private", false)
            .not("slug", "is", null)
            .limit(5000);
          if (error) throw error;
          // The same venue can be entered twice with different random slug
          // suffixes — "best-bola-challenger-futsal-centre" shipped as two
          // live pages with identical titles. Publish one URL per venue.
          const usable = (data ?? []).filter(
            (venue: { slug: string | null }) => !!venue.slug && !isJunkSlug(venue.slug),
          );
          const unique = dedupeByIdentity(
            usable,
            (v: any) => identityOf(v.name ?? v.slug, v.city),
            (v: any) => recencyRank(v.updated_at),
            (v: any) => v.slug as string,
          );
          for (const venue of unique) {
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
