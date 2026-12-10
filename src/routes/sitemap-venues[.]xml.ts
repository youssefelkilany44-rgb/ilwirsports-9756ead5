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
            .select("id, slug, name, city, updated_at")
            .eq("is_active", true)
            .eq("is_private", false)
            .not("slug", "is", null)
            .limit(5000);
          if (error) throw error;
          // Match getVenueProfileBySlugFn's upcoming-session signal: public,
          // non-cancelled sessions with start_at >= now, so the sitemap and
          // the venue page's robots directive always agree.
          const nowIso = new Date().toISOString();
          const upcomingVenueIds = new Set<string>();
          const pageSize = 1000;
          for (let offset = 0; ; offset += pageSize) {
            const { data: upcomingSessions, error: sessionsError } = await supabaseAdmin
              .from("sessions")
              .select("venue_id")
              .eq("visibility", "public")
              .neq("status", "cancelled")
              .gte("start_at", nowIso)
              .not("venue_id", "is", null)
              .range(offset, offset + pageSize - 1);
            if (sessionsError) throw sessionsError;
            for (const row of upcomingSessions ?? []) {
              if (row.venue_id) upcomingVenueIds.add(row.venue_id);
            }
            if (!upcomingSessions || upcomingSessions.length < pageSize) break;
          }
          const usable = (data ?? []).filter(
            (venue: {
              id: string;
              slug: string | null;
            }) =>
              !!venue.slug &&
              !isJunkSlug(venue.slug) &&
              upcomingVenueIds.has(venue.id),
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
