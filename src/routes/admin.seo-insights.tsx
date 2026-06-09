/**
 * Admin → SEO Insights
 *
 * Phase 2 SEO Expansion dashboard. Shows sitemap coverage, hub URLs,
 * thin-page risks, and (when wired) GSC impressions / clicks / top
 * landing pages. Read-only; safe to ship as a first cut.
 */
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { createServerFn } from "@tanstack/react-start";
import { requireAdminSession } from "@/lib/admin-guard";
import { STATIC_PAGE_ENTRIES, STATIC_BLOG_ENTRIES } from "@/lib/sitemap-shared";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

export const getSeoInsights = createServerFn({ method: "GET" }).handler(async () => {
  const [clubs, sessions] = await Promise.all([
    supabaseAdmin.from("clubs").select("slug", { count: "exact", head: true }).eq("is_public", true),
    supabaseAdmin
      .from("sessions")
      .select("id", { count: "exact", head: true })
      .eq("visibility", "public")
      .eq("status", "scheduled")
      .gte("start_at", new Date().toISOString()),
  ]);
  const sitemapStaticCount = STATIC_PAGE_ENTRIES.length + STATIC_BLOG_ENTRIES.length;
  return {
    sitemapStaticCount,
    publicClubs: clubs.count ?? 0,
    upcomingPublicSessions: sessions.count ?? 0,
    totalSitemapUrls: sitemapStaticCount + (clubs.count ?? 0) + (sessions.count ?? 0),
    hubs: STATIC_PAGE_ENTRIES.filter((e) => /-(malaysia|kuala-lumpur|selangor|johor|petaling-jaya|subang)$/.test(e.path)).map((e) => e.path),
    generatedAt: new Date().toISOString(),
  };
});

export const Route = createFileRoute("/admin/seo-insights")({
  beforeLoad: async ({ location }) => {
    await requireAdminSession("admin.seo-insights", location.pathname);
  },
  component: SeoInsightsPage,
});

function SeoInsightsPage() {
  const fetcher = useServerFn(getSeoInsights);
  const { data, isLoading } = useQuery({
    queryKey: ["admin-seo-insights"],
    queryFn: () => fetcher(),
    staleTime: 5 * 60 * 1000,
  });

  return (
    <div className="space-y-6 p-6">
      <header>
        <h1 className="font-display text-3xl font-bold text-pearl">SEO Insights</h1>
        <p className="mt-1 text-sm text-mist">
          Sitemap coverage, hub routes, and content freshness. GSC impressions/clicks land here once the Search Console connector is linked.
        </p>
      </header>

      {isLoading || !data ? (
        <p className="text-mist">Loading…</p>
      ) : (
        <>
          <section className="grid gap-4 md:grid-cols-4">
            <Stat label="Sitemap URLs (static)" value={data.sitemapStaticCount} />
            <Stat label="Public clubs" value={data.publicClubs} />
            <Stat label="Upcoming public sessions" value={data.upcomingPublicSessions} />
            <Stat label="Total sitemap URLs" value={data.totalSitemapUrls} />
          </section>

          <section className="rounded-2xl border border-white/10 bg-white/5 p-5">
            <h2 className="mb-3 font-display text-lg font-semibold text-pearl">Sport & City Hubs</h2>
            <ul className="grid gap-1 text-sm text-mist md:grid-cols-2">
              {data.hubs.map((p) => (
                <li key={p}>
                  <a className="text-gold hover:underline" href={p} target="_blank" rel="noreferrer">{p}</a>
                </li>
              ))}
            </ul>
          </section>

          <section className="rounded-2xl border border-white/10 bg-white/5 p-5 text-sm text-mist">
            <h2 className="mb-2 font-display text-lg font-semibold text-pearl">Coming soon</h2>
            <ul className="list-disc space-y-1 pl-5">
              <li>Indexed URL count from Google Search Console</li>
              <li>Top landing pages, impressions, clicks (last 28 days)</li>
              <li>Thin-page detector and orphan-page report</li>
            </ul>
            <p className="mt-3 text-xs text-mist/70">Last refreshed {new Date(data.generatedAt).toLocaleString()}</p>
          </section>
        </>
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
      <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-mist">{label}</p>
      <p className="mt-1 font-display text-3xl font-bold text-pearl">{value.toLocaleString()}</p>
    </div>
  );
}
