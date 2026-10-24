/**
 * Admin → SEO Insights
 *
 * Sitemap coverage, hub URLs, freshness, GSC impressions/clicks, and
 * thin-page / orphan-page detection. GSC + page-quality probes are
 * best-effort: when secrets or fetches fail the panel degrades to a
 * coverage-only view (gatekeeper rule — no UI without functionality).
 */
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { createServerFn } from "@tanstack/react-start";
import { requireAdminSession } from "@/lib/admin-guard";
import { STATIC_PAGE_ENTRIES, STATIC_BLOG_ENTRIES, SITEMAP_BASE_URL } from "@/lib/sitemap-shared";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { assertAdmin } from "@/lib/require-admin.server";
import { getGscTrend } from "@/lib/seo-trend.functions";
import { inspectUrl, type UrlInspectionResult } from "@/lib/seo-url-inspection.functions";
import { useState } from "react";
import {
  AdminTabDiagnostics,
  AdminTabOnboarding,
  RestartTourButton,
  useTourGate,
} from "@/components/admin/AdminTabDiagnostics";
import { SeoTabsQuickLinks } from "@/components/admin/SeoTabsQuickLinks";

interface GscRow {
  page: string;
  clicks: number;
  impressions: number;
  ctr: number;
  position: number;
}

interface ThinPage {
  url: string;
  reason: string;
  descriptionLength: number;
  wordCount: number;
}

async function gscFetchWithBackoff(
  url: string,
  init: RequestInit,
  attempts = 3,
): Promise<Response> {
  let lastErr: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      const r = await fetch(url, init);
      if (r.status === 429 || r.status === 503) {
        const retryAfter = Number(r.headers.get("retry-after")) || 0;
        const wait = retryAfter > 0 ? retryAfter * 1000 : Math.min(8000, 500 * 2 ** i);
        await new Promise((res) => setTimeout(res, wait));
        continue;
      }
      return r;
    } catch (e) {
      lastErr = e;
      await new Promise((res) => setTimeout(res, Math.min(4000, 400 * 2 ** i)));
    }
  }
  if (lastErr) throw lastErr;
  return new Response("rate limited", { status: 429 });
}

async function fetchGsc(): Promise<{
  rows: GscRow[];
  totals: { clicks: number; impressions: number };
  status: "ok" | "missing-secret" | "rate-limited" | "error";
  error?: string;
} | null> {
  const lk = process.env.LOVABLE_API_KEY;
  const ck = process.env.GOOGLE_SEARCH_CONSOLE_API_KEY;
  if (!lk || !ck)
    return { rows: [], totals: { clicks: 0, impressions: 0 }, status: "missing-secret" };
  try {
    const end = new Date().toISOString().slice(0, 10);
    const start = new Date(Date.now() - 28 * 86400000).toISOString().slice(0, 10);
    const url = `https://connector-gateway.lovable.dev/google_search_console/webmasters/v3/sites/${encodeURIComponent(SITEMAP_BASE_URL + "/")}/searchAnalytics/query`;
    const r = await gscFetchWithBackoff(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${lk}`,
        "X-Connection-Api-Key": ck,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ startDate: start, endDate: end, dimensions: ["page"], rowLimit: 200 }),
    });
    if (r.status === 429)
      return {
        rows: [],
        totals: { clicks: 0, impressions: 0 },
        status: "rate-limited",
        error: "GSC rate limit (429)",
      };
    if (!r.ok) {
      const body = await r.text().catch(() => "");
      return {
        rows: [],
        totals: { clicks: 0, impressions: 0 },
        status: "error",
        error: `HTTP ${r.status}: ${body.slice(0, 200)}`,
      };
    }
    const j = (await r.json()) as {
      rows?: Array<{
        keys: string[];
        clicks: number;
        impressions: number;
        ctr: number;
        position: number;
      }>;
    };
    const rows: GscRow[] = (j.rows ?? []).map((row) => ({
      page: row.keys[0],
      clicks: row.clicks,
      impressions: row.impressions,
      ctr: row.ctr,
      position: row.position,
    }));
    const totals = rows.reduce(
      (a, b) => ({ clicks: a.clicks + b.clicks, impressions: a.impressions + b.impressions }),
      { clicks: 0, impressions: 0 },
    );
    return { rows, totals, status: "ok" };
  } catch (e) {
    return { rows: [], totals: { clicks: 0, impressions: 0 }, status: "error", error: String(e) };
  }
}

async function scanThinPages(paths: string[]): Promise<ThinPage[]> {
  const out: ThinPage[] = [];
  const limited = paths.slice(0, 25);
  await Promise.all(
    limited.map(async (p) => {
      try {
        const r = await fetch(`${SITEMAP_BASE_URL}${p}`, {
          headers: { "User-Agent": "ILWIR-SEO-Bot/1.0" },
        });
        if (!r.ok) return;
        const html = await r.text();
        const descMatch = html.match(
          /<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["']/i,
        );
        const desc = descMatch?.[1] ?? "";
        const body = html
          .replace(/<script[\s\S]*?<\/script>/gi, "")
          .replace(/<style[\s\S]*?<\/style>/gi, "")
          .replace(/<[^>]+>/g, " ");
        const words = body.trim().split(/\s+/).filter(Boolean).length;
        if (desc.length < 80 || words < 300) {
          out.push({
            url: p,
            descriptionLength: desc.length,
            wordCount: words,
            reason: desc.length < 80 ? "description<80" : "body<300 words",
          });
        }
      } catch {
        // ignore
      }
    }),
  );
  return out;
}

export const getSeoInsights = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
  await assertAdmin((context as { userId: string }).userId);
  const [clubs, sessions] = await Promise.all([
    supabaseAdmin
      .from("clubs")
      .select("slug", { count: "exact", head: true })
      .eq("is_public", true),
    supabaseAdmin
      .from("sessions")
      .select("id", { count: "exact", head: true })
      .eq("visibility", "public")
      .eq("status", "scheduled")
      .gte("start_at", new Date().toISOString()),
  ]);

  const sitemapStaticCount = STATIC_PAGE_ENTRIES.length + STATIC_BLOG_ENTRIES.length;
  const hubPaths = STATIC_PAGE_ENTRIES.filter((e) =>
    /-(malaysia|kuala-lumpur|selangor|johor|petaling-jaya|subang)$/.test(e.path),
  ).map((e) => e.path);

  const gsc = await fetchGsc();
  const thin = await scanThinPages(hubPaths);
  const orphan = await detectOrphans(hubPaths);

  // Hub-specific GSC rows
  const hubGsc = (gsc?.rows ?? []).filter((r) => {
    try {
      const u = new URL(r.page);
      return hubPaths.includes(u.pathname);
    } catch {
      return false;
    }
  });

  // Derive sport/city breakdowns from page URLs. Pattern-matches both
  // legacy flat slugs (e.g. /football-malaysia) and the new
  // /sports/{sport}/{city} structure. Sport-agnostic — we don't
  // hardcode a list; whatever appears in GSC bubbles up.
  type Agg = { impressions: number; clicks: number; pages: number };
  const sportMap = new Map<string, Agg>();
  const cityMap = new Map<string, Agg>();
  for (const row of gsc?.rows ?? []) {
    let path = "";
    try {
      path = new URL(row.page).pathname;
    } catch {
      continue;
    }
    const newHub = path.match(/^\/sports\/([a-z0-9-]+)(?:\/([a-z0-9-]+))?/);
    const legacy = path.match(/^\/([a-z]+)-([a-z-]+)$/);
    const sport = newHub?.[1] ?? legacy?.[1];
    const city = newHub?.[2] ?? legacy?.[2];
    if (sport) {
      const a = sportMap.get(sport) ?? { impressions: 0, clicks: 0, pages: 0 };
      a.impressions += row.impressions;
      a.clicks += row.clicks;
      a.pages++;
      sportMap.set(sport, a);
    }
    if (city) {
      const a = cityMap.get(city) ?? { impressions: 0, clicks: 0, pages: 0 };
      a.impressions += row.impressions;
      a.clicks += row.clicks;
      a.pages++;
      cityMap.set(city, a);
    }
  }
  const byImpr = (a: [string, Agg], b: [string, Agg]) => b[1].impressions - a[1].impressions;
  const sportBreakdown = [...sportMap.entries()].sort(byImpr).map(([k, v]) => ({ key: k, ...v }));
  const cityBreakdown = [...cityMap.entries()].sort(byImpr).map(([k, v]) => ({ key: k, ...v }));

  const rows = gsc?.rows ?? [];
  const avgCtr = rows.length ? rows.reduce((s, r) => s + r.ctr, 0) / rows.length : 0;
  const avgPos = rows.length ? rows.reduce((s, r) => s + r.position, 0) / rows.length : 0;

  return {
    sitemapStaticCount,
    publicClubs: clubs.count ?? 0,
    upcomingPublicSessions: sessions.count ?? 0,
    totalSitemapUrls: sitemapStaticCount + (clubs.count ?? 0) + (sessions.count ?? 0),
    hubs: hubPaths,
    gsc,
    hubGsc,
    sportBreakdown,
    cityBreakdown,
    avgCtr,
    avgPos,
    thin,
    orphan,
    generatedAt: new Date().toISOString(),
  };
});

async function detectOrphans(paths: string[]): Promise<string[]> {
  // Lightweight: check sitemap-static paths against a static list of
  // navigationally-linked routes. Anything not linked = orphan candidate.
  // We treat any path that appears in our nav/footer/related-content
  // source set as linked. Conservative — flag only obvious gaps.
  const LINKED_PATHS = new Set<string>([
    "/",
    "/discover",
    "/clubs",
    "/tournaments",
    "/blog",
    "/markets",
    "/play",
    "/host",
    "/sessions/map",
    "/login",
    "/elite",
    "/guidelines",
    "/privacy",
    "/terms",
    "/sports-malaysia",
    "/sports-app-malaysia",
    ...paths, // hubs link to each other via RelatedContent
  ]);
  return paths.filter((p) => !LINKED_PATHS.has(p));
}

export const Route = createFileRoute("/admin/seo-insights")({
  beforeLoad: async ({ location }) => {
    await requireAdminSession("admin.seo-insights", location.pathname);
  },
  component: SeoInsightsPage,
});

function SeoInsightsPage() {
  const fetcher = useServerFn(getSeoInsights);
  const qc = useQueryClient();
  const { data, isLoading, isFetching, dataUpdatedAt, error, refetch } = useQuery({
    queryKey: ["admin-seo-insights"],
    queryFn: () => fetcher(),
    staleTime: 5 * 60 * 1000,
  });

  const [trendRange, setTrendRange] = useState<7 | 28 | 90>(28);
  const trendFn = useServerFn(getGscTrend);
  const trend = useQuery({
    queryKey: ["admin-seo-trend", trendRange],
    queryFn: () => trendFn({ data: { range: trendRange } }),
    staleTime: 60 * 60 * 1000,
  });

  const resync = () => qc.invalidateQueries({ queryKey: ["admin-seo-insights"] });

  const exportCsv = () => {
    if (!data) return;
    const esc = (v: unknown) => {
      const s = String(v ?? "");
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const rows: string[] = [];
    rows.push("# ILWIR SEO Insights export");
    rows.push(`# Generated ${data.generatedAt}`);
    rows.push("");
    rows.push("section,key,value");
    rows.push(`summary,sitemap_static,${data.sitemapStaticCount}`);
    rows.push(`summary,public_clubs,${data.publicClubs}`);
    rows.push(`summary,upcoming_sessions,${data.upcomingPublicSessions}`);
    rows.push(`summary,total_sitemap_urls,${data.totalSitemapUrls}`);
    rows.push(`summary,gsc_impressions_28d,${data.gsc?.totals.impressions ?? 0}`);
    rows.push(`summary,gsc_clicks_28d,${data.gsc?.totals.clicks ?? 0}`);
    rows.push(`summary,gsc_status,${data.gsc?.status ?? "n/a"}`);
    rows.push("");
    rows.push("section,url,reason,word_count,description_length");
    for (const t of data.thin)
      rows.push(["thin", t.url, t.reason, t.wordCount, t.descriptionLength].map(esc).join(","));
    rows.push("");
    rows.push("section,url");
    for (const o of data.orphan) rows.push(`orphan,${esc(o)}`);
    rows.push("");
    rows.push("section,page,impressions,clicks,ctr,position");
    for (const r of data.gsc?.rows ?? [])
      rows.push(["gsc", r.page, r.impressions, r.clicks, r.ctr, r.position].map(esc).join(","));
    const blob = new Blob(["\ufeff", rows.join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `seo-insights-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  return (
    <div className="space-y-6 p-6">
      <SeoTabsQuickLinks current="/admin/seo-insights" />
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-bold text-pearl">SEO Insights</h1>
          <p className="mt-1 text-sm text-mist">
            Sitemap coverage, hub routes, content freshness. Live GSC impressions/clicks when the
            Search Console connector is linked.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={resync}
            disabled={isFetching}
            className="rounded-full border border-white/15 bg-white/5 px-4 py-2 text-xs font-semibold uppercase tracking-[0.15em] text-pearl hover:bg-white/10 disabled:opacity-50"
          >
            {isFetching ? "Re-syncing…" : "Re-sync now"}
          </button>
          <button
            onClick={exportCsv}
            disabled={!data}
            className="rounded-full border border-gold/40 bg-gold/10 px-4 py-2 text-xs font-semibold uppercase tracking-[0.15em] text-gold hover:bg-gold/20 disabled:opacity-50"
          >
            Export CSV
          </button>
        </div>
      </header>

      <AdminTabDiagnostics
        tabName="SEO Insights"
        filters={{ trendRange: `${trendRange}d`, gsc: data?.gsc?.status ?? "unknown" }}
        lastFetchedAt={dataUpdatedAt ? new Date(dataUpdatedAt) : null}
        hasData={!!data && (data.totalSitemapUrls > 0 || (data.gsc?.rows.length ?? 0) > 0)}
        totalCount={data?.totalSitemapUrls}
        isFetching={isFetching}
        error={error}
        onReload={() => void refetch()}
        requestParams={{ trendRange, endpoint: "getSeoInsights" }}
        responseSummary={
          data
            ? {
                totalSitemapUrls: data.totalSitemapUrls,
                publicClubs: data.publicClubs,
                upcomingPublicSessions: data.upcomingPublicSessions,
                gscStatus: data.gsc?.status ?? null,
                gscRows: data.gsc?.rows.length ?? 0,
              }
            : null
        }
      />

      {!isLoading && data && (
        <InsightsOnboarding
          itemCount={(data.totalSitemapUrls ?? 0) + (data.gsc?.rows.length ?? 0)}
        />
      )}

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
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 className="font-display text-lg font-semibold text-pearl">GSC trend</h2>
              <div className="flex gap-1">
                {[7, 28, 90].map((n) => (
                  <button
                    key={n}
                    onClick={() => setTrendRange(n as 7 | 28 | 90)}
                    className={`rounded-full px-3 py-1 text-[10px] font-bold uppercase tracking-[0.15em] ${
                      trendRange === n
                        ? "bg-gold/20 text-gold"
                        : "bg-white/5 text-mist hover:bg-white/10"
                    }`}
                  >
                    {n}d
                  </button>
                ))}
              </div>
            </div>
            {trend.isLoading ? (
              <p className="text-sm text-mist">Loading trend…</p>
            ) : (trend.data?.snapshots ?? 0) === 0 ? (
              <p className="text-sm text-mist">
                No daily snapshots yet. The daily cron populates these.
              </p>
            ) : (
              <div className="grid gap-4 md:grid-cols-4">
                <Stat
                  label={`Impressions (${trendRange}d)`}
                  value={trend.data!.totals.impressions}
                />
                <Stat label={`Clicks (${trendRange}d)`} value={trend.data!.totals.clicks} />
                <Stat
                  label="Avg CTR"
                  value={Math.round(trend.data!.averages.ctr * 1000) / 10}
                  suffix="%"
                />
                <Stat
                  label="Avg position"
                  value={Math.round(trend.data!.averages.position * 10) / 10}
                />
              </div>
            )}
          </section>

          <section className="grid gap-4 md:grid-cols-4">
            <Stat label="GSC impressions (28d)" value={data.gsc?.totals.impressions ?? 0} />
            <Stat label="GSC clicks (28d)" value={data.gsc?.totals.clicks ?? 0} />
            <Stat label="Avg CTR" value={Math.round((data.avgCtr ?? 0) * 1000) / 10} suffix="%" />
            <Stat label="Avg position" value={Math.round((data.avgPos ?? 0) * 10) / 10} />
          </section>

          <section className="grid gap-4 md:grid-cols-2">
            <Breakdown title="By sport" rows={data.sportBreakdown ?? []} />
            <Breakdown title="By city" rows={data.cityBreakdown ?? []} />
          </section>

          {data.gsc?.status !== "ok" && (
            <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
              GSC:{" "}
              {data.gsc?.status === "missing-secret"
                ? "Connect the Google Search Console connector to populate impressions and clicks."
                : data.gsc?.status === "rate-limited"
                  ? "Search Console rate-limited the request. Try Re-sync in a minute."
                  : `Search Console request failed (${data.gsc?.error ?? "unknown"}).`}
            </p>
          )}

          {data.hubGsc.length > 0 && (
            <section className="rounded-2xl border border-white/10 bg-white/5 p-5">
              <h2 className="mb-3 font-display text-lg font-semibold text-pearl">
                Hub performance (GSC, 28d)
              </h2>
              <table className="w-full text-sm text-mist">
                <thead className="text-[10px] uppercase tracking-[0.15em] text-mist">
                  <tr>
                    <th className="text-left">Page</th>
                    <th className="text-right">Impr.</th>
                    <th className="text-right">Clicks</th>
                    <th className="text-right">CTR</th>
                  </tr>
                </thead>
                <tbody>
                  {data.hubGsc.map((r) => (
                    <tr key={r.page} className="border-t border-white/5">
                      <td className="py-2 text-pearl">{new URL(r.page).pathname}</td>
                      <td className="py-2 text-right">{r.impressions}</td>
                      <td className="py-2 text-right">{r.clicks}</td>
                      <td className="py-2 text-right">{(r.ctr * 100).toFixed(1)}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}

          {(data.gsc?.rows.length ?? 0) > 0 && (
            <section className="rounded-2xl border border-white/10 bg-white/5 p-5">
              <h2 className="mb-3 font-display text-lg font-semibold text-pearl">
                Top landing pages (GSC, 28d)
              </h2>
              <ul className="space-y-1 text-sm text-mist">
                {data.gsc!.rows.slice(0, 10).map((r) => (
                  <li key={r.page} className="flex justify-between gap-3">
                    <a
                      href={r.page}
                      className="truncate text-gold hover:underline"
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {new URL(r.page).pathname}
                    </a>
                    <span className="shrink-0">
                      {r.clicks} clicks · {r.impressions} impr.
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="rounded-2xl border border-white/10 bg-white/5 p-5">
            <h2 className="mb-3 font-display text-lg font-semibold text-pearl">
              Sport & City Hubs ({data.hubs.length})
            </h2>
            <ul className="grid gap-1 text-sm text-mist md:grid-cols-2">
              {data.hubs.map((p) => (
                <li key={p}>
                  <a
                    className="text-gold hover:underline"
                    href={p}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {p}
                  </a>
                </li>
              ))}
            </ul>
          </section>

          <section className="rounded-2xl border border-white/10 bg-white/5 p-5">
            <h2 className="mb-3 font-display text-lg font-semibold text-pearl">
              Thin pages ({data.thin.length})
            </h2>
            {data.thin.length === 0 ? (
              <p className="text-sm text-mist">No thin pages detected in the last scan.</p>
            ) : (
              <ul className="space-y-1 text-sm text-mist">
                {data.thin.map((t) => (
                  <li
                    key={t.url}
                    className="flex flex-wrap items-baseline justify-between gap-3 border-t border-white/5 py-1.5"
                  >
                    <a className="text-gold hover:underline" href={t.url}>
                      {t.url}
                    </a>
                    <span className="text-xs text-mist/80">
                      {t.reason} · {t.wordCount}w · meta {t.descriptionLength}c
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="rounded-2xl border border-white/10 bg-white/5 p-5">
            <h2 className="mb-3 font-display text-lg font-semibold text-pearl">
              Orphan pages ({data.orphan.length})
            </h2>
            {data.orphan.length === 0 ? (
              <p className="text-sm text-mist">All sitemap hubs are linked.</p>
            ) : (
              <ul className="space-y-1 text-sm text-mist">
                {data.orphan.map((u) => (
                  <li key={u}>
                    <a className="text-gold hover:underline" href={u}>
                      {u}
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <UrlInspectionPanel />

          <p className="text-xs text-mist">
            Last refreshed {new Date(data.generatedAt).toLocaleString()}
          </p>
        </>
      )}
    </div>
  );
}

function Stat({ label, value, suffix }: { label: string; value: number; suffix?: string }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
      <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-mist">{label}</p>
      <p className="mt-1 font-display text-3xl font-bold text-pearl">
        {value.toLocaleString()}
        {suffix ?? ""}
      </p>
    </div>
  );
}

function Breakdown({
  title,
  rows,
}: {
  title: string;
  rows: Array<{ key: string; impressions: number; clicks: number; pages: number }>;
}) {
  return (
    <div className="rounded-2xl border border-white/10 bg-white/5 p-5">
      <h2 className="mb-3 font-display text-lg font-semibold text-pearl">{title}</h2>
      {rows.length === 0 ? (
        <p className="text-sm text-mist">No GSC data yet for this slice.</p>
      ) : (
        <table className="w-full text-sm text-mist">
          <thead className="text-[10px] uppercase tracking-[0.15em] text-mist">
            <tr>
              <th className="text-left">Slug</th>
              <th className="text-right">Impr.</th>
              <th className="text-right">Clicks</th>
              <th className="text-right">Pages</th>
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, 12).map((r) => (
              <tr key={r.key} className="border-t border-white/5">
                <td className="py-1.5 text-pearl">{r.key}</td>
                <td className="py-1.5 text-right">{r.impressions.toLocaleString()}</td>
                <td className="py-1.5 text-right">{r.clicks.toLocaleString()}</td>
                <td className="py-1.5 text-right">{r.pages}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

function UrlInspectionPanel() {
  const inspect = useServerFn(inspectUrl);
  const [url, setUrl] = useState(SITEMAP_BASE_URL + "/");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<UrlInspectionResult | null>(null);

  const run = async () => {
    setBusy(true);
    try {
      setResult(await inspect({ data: { url } }));
    } catch (e) {
      setResult({ ok: false, status: "error", error: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  };

  const verdict =
    result?.indexStatus &&
    typeof result.indexStatus === "object" &&
    !Array.isArray(result.indexStatus)
      ? String((result.indexStatus as Record<string, unknown>).verdict ?? "UNKNOWN")
      : null;
  const pass = verdict === "PASS";

  const reportLinks = [
    { label: "Thin pages (HTML)", href: "/reports/thin-pages-report.html" },
    { label: "Thin pages (JSON)", href: "/reports/thin-pages-report.json" },
    { label: "Orphan pages (HTML)", href: "/reports/orphan-pages-report.html" },
    { label: "Orphan pages (JSON)", href: "/reports/orphan-pages-report.json" },
  ];

  return (
    <section className="rounded-2xl border border-white/10 bg-white/5 p-5 space-y-4">
      <div>
        <h2 className="font-display text-lg font-semibold text-pearl">URL Inspection (GSC)</h2>
        <p className="text-xs text-mist">On-demand index status for a single URL.</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <input
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="https://ilwirsports.app/..."
          className="flex-1 min-w-[280px] rounded-lg border border-white/15 bg-card px-3 py-2 text-sm text-pearl placeholder:text-mist"
        />
        <button
          onClick={run}
          disabled={busy || !url}
          className="rounded-full border border-gold/40 bg-gold/10 px-4 py-2 text-xs font-semibold uppercase tracking-[0.15em] text-gold hover:bg-gold/20 disabled:opacity-50"
        >
          {busy ? "Inspecting…" : "Inspect URL"}
        </button>
      </div>
      {result && (
        <div
          className={`rounded-xl border p-3 text-xs ${pass ? "border-emerald-400/30 bg-emerald-400/10 text-muted-foreground" : "border-amber-500/30 bg-amber-500/10 text-amber-200"}`}
        >
          {result.status !== "ok" ? (
            <p>Failed: {result.error}</p>
          ) : (
            <>
              <p className="mb-2 font-semibold">Verdict: {verdict ?? "n/a"}</p>
              <pre className="max-h-64 overflow-auto whitespace-pre-wrap text-[10px] text-pearl/80">
                {JSON.stringify(
                  {
                    indexStatus: result.indexStatus,
                    mobileUsability: result.mobileUsability,
                    richResults: result.richResults,
                  },
                  null,
                  2,
                )}
              </pre>
              {result.inspectionUrl && (
                <a
                  className="mt-2 inline-block text-gold hover:underline"
                  href={result.inspectionUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Open in Search Console →
                </a>
              )}
            </>
          )}
        </div>
      )}
      <div>
        <h3 className="mb-2 text-[10px] font-bold uppercase tracking-[0.2em] text-mist">
          CI Reports
        </h3>
        <div className="flex flex-wrap gap-2">
          {reportLinks.map((l) => (
            <a
              key={l.href}
              href={l.href}
              target="_blank"
              rel="noopener noreferrer"
              download
              className="rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.15em] text-pearl hover:bg-white/10"
            >
              ⬇ {l.label}
            </a>
          ))}
        </div>
      </div>
    </section>
  );
}

function InsightsOnboarding({ itemCount }: { itemCount: number }) {
  const tour = useTourGate(itemCount, 0);
  return (
    <>
      <div className="mt-3 flex justify-end">
        <RestartTourButton onRestart={tour.restart} />
      </div>
      {tour.shown && (
        <AdminTabOnboarding
          title="SEO Insights is quiet — let's wake it up"
          description="This tab summarises sitemap coverage, hub URLs and Google Search Console performance. Walk through these steps to get signal flowing."
          steps={[
            {
              title: "Publish at least one Sport × City hub",
              body: "Use SEO Articles → + New article to create your first hub. Each published article adds a URL to the sitemap.",
            },
            {
              title: "Connect Google Search Console",
              body: "Add the GSC connector so impressions, clicks, CTR and position can be pulled.",
            },
            {
              title: "Re-sync this tab",
              body: "Once a hub is live, click Re-sync now — the table fills with hub URLs and the first GSC numbers appear within 24h of indexing.",
            },
          ]}
          actions={[
            { label: "Create first article", href: "/admin/articles", primary: true },
            { label: "Open SEO Findings", href: "/admin/seo-findings" },
          ]}
        />
      )}
    </>
  );
}
