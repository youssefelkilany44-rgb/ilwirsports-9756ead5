import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { reportServerError, toReport } from "@/lib/error-reporter.server";
import { renderSitemapUnavailable, renderUrlset, type SitemapEntry } from "@/lib/sitemap-shared";
import { dedupeByIdentity, identityOf, isJunkSlug, recencyRank } from "@/lib/sitemap-quality";
import { isSubstantialVenue } from "@/lib/seo-public.functions";

export const Route = createFileRoute("/sitemap-venues.xml")({
  server: {
    handlers: {
      GET: async () => {
        const entries: SitemapEntry[] = [];
        try {
          const { data, error } = await supabaseAdmin
            .from("venues")
            .select("id, slug, name, city, address, lat, lng, updated_at")
            .eq("is_active", true)
            .eq("is_private", false)
            .not("slug", "is", null)
            .limit(5000);
          if (error) throw error;
          // session_count lives on the venue_signals rollup, not on venues.
          // Without it the gate would only ever see its address-and-coordinates
          // half, and a busy venue with a thin address row would be indexable
          // by the page and missing from the sitemap.
          const sessionCountByVenue = new Map<string, number>();
          const { data: signals } = await supabaseAdmin
            .from("venue_signals")
            .select("venue_id, sessions_count");
          // The column is `sessions_count`, not `session_count`. tsc caught the
          // wrong name before it shipped; a runtime miss here would have looked
          // like "these venues just have no sessions".
          for (const row of signals ?? []) {
            sessionCountByVenue.set(row.venue_id, Number(row.sessions_count ?? 0));
          }
          // FR-006 / FR-007 / SC-003: Substance gate.
          // A venue must have a real street address or verified coordinates to be indexed.
          // Phantoms with no facility data are de-indexed rather than padded with fake prose.
          //
          // The gate MUST be isSubstantialVenue — the same function the venue
          // page uses to decide index vs noindex. It was a looser local copy
          // (address >= 8 chars OR coordinates) while the page required
          // address >= 10 chars AND coordinates, or a real session. The two
          // disagreed, so the sitemap submitted URLs that then served
          // `noindex,follow`: measured on the deployed site 2026-09-07,
          // /venues/hgfhc-mp9lte66 is noindexed and listed. Asking Google to
          // crawl a page that tells it not to index is a quality signal in
          // itself, and it is the kind of contradiction that only appears when
          // one rule is written down twice.
          const usable = (data ?? []).filter(
            (venue: {
              id: string;
              slug: string | null;
              address?: string | null;
              lat?: number | null;
              lng?: number | null;
            }) =>
              !!venue.slug &&
              !isJunkSlug(venue.slug) &&
              isSubstantialVenue({
                address: venue.address,
                lat: venue.lat,
                lng: venue.lng,
                sessionsCount: sessionCountByVenue.get(venue.id) ?? 0,
              }),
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
