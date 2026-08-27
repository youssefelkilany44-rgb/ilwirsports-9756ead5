import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { reportServerError, toReport } from "@/lib/error-reporter.server";
import { renderSitemapUnavailable, renderUrlset, type SitemapEntry } from "@/lib/sitemap-shared";
import { pickCanonicalClubs, type ClubRow } from "@/lib/club-canonical";

export const Route = createFileRoute("/sitemap-clubs.xml")({
  server: {
    handlers: {
      GET: async () => {
        const entries: SitemapEntry[] = [];
        try {
          const { data, error } = await supabaseAdmin
            .from("clubs")
            .select("id, slug, name, city, updated_at, sports(slug)")
            .eq("is_public", true)
            .not("slug", "is", null)
            .limit(5000);
          if (error) throw error;
          // Two generations of seeded clubs left duplicate rows sharing a name,
          // each self-canonicalising. Publish one URL per real club, never both.
          const rows: ClubRow[] = (data ?? []).map((c: any) => ({
            id: c.id,
            slug: c.slug,
            name: c.name ?? "",
            city: c.city ?? null,
            sportSlug: c.sports?.slug ?? null,
            updatedAt: c.updated_at ?? null,
          }));
          for (const c of pickCanonicalClubs(rows)) {
            entries.push({
              path: `/club/${c.slug}`,
              lastmod: c.updatedAt?.slice(0, 10),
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
