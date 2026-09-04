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
            .select("slug, name, city, address, lat, lng, updated_at")
            .eq("is_active", true)
            .eq("is_private", false)
            .not("slug", "is", null)
            .limit(5000);
          if (error) throw error;
          // FR-006 / FR-007 / SC-003: Substance gate.
          // A venue must have a real street address or verified coordinates to be indexed.
          // Phantoms with no facility data are de-indexed rather than padded with fake prose.
          const usable = (data ?? []).filter(
            (venue: {
              slug: string | null;
              address?: string | null;
              lat?: number | null;
              lng?: number | null;
            }) =>
              !!venue.slug &&
              !isJunkSlug(venue.slug) &&
              Boolean(
                (venue.address && venue.address.trim().length >= 8) ||
                  (typeof venue.lat === "number" && typeof venue.lng === "number"),
              ),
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
