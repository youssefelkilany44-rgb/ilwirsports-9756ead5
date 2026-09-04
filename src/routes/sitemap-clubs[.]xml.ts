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
            .select("id, slug, name, city, member_count, description, updated_at, sports(slug)")
            .eq("is_public", true)
            .not("slug", "is", null)
            .limit(5000);
          if (error) throw error;
          // FR-006 / FR-007 / SC-003: Substance gate.
          // Exclude thin clubs that have 0 members and no substantive description.
          // Never pad with invented prose — thin hubs are de-indexed.
          const substantial = (data ?? []).filter(
            (c: any) =>
              (typeof c.member_count === "number" && c.member_count > 0) ||
              (typeof c.description === "string" && c.description.trim().length >= 80),
          );
          // Two generations of seeded clubs left duplicate rows sharing a name,
          // each self-canonicalising. Publish one URL per real club, never both.
          const rows: ClubRow[] = substantial.map((c: any) => ({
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
