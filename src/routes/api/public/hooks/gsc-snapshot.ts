/**
 * Daily GSC snapshot ingest. Called by pg_cron once a day.
 * Pulls 1-day aggregates from Search Console and persists totals +
 * top pages + sport/city breakdowns into `gsc_snapshots` so the
 * admin dashboard can render 7/28/90-day trends without re-querying
 * Google every page load.
 *
 * Auth: anon `apikey` header (Supabase pattern). The route lives under
 * /api/public/* so the published-site auth guard is bypassed.
 */
import { createFileRoute } from "@tanstack/react-router";
import { requireCronAuth } from "@/lib/cron-auth.server";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { SITEMAP_BASE_URL } from "@/lib/sitemap-shared";

interface GscRow { keys: string[]; clicks: number; impressions: number; ctr: number; position: number; }

async function queryGsc(start: string, end: string): Promise<{ rows: GscRow[] } | null> {
  const lk = process.env.LOVABLE_API_KEY;
  const ck = process.env.GOOGLE_SEARCH_CONSOLE_API_KEY;
  if (!lk || !ck) return null;
  const url = `https://connector-gateway.lovable.dev/google_search_console/webmasters/v3/sites/${encodeURIComponent(SITEMAP_BASE_URL + "/")}/searchAnalytics/query`;
  const r = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${lk}`,
      "X-Connection-Api-Key": ck,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ startDate: start, endDate: end, dimensions: ["page"], rowLimit: 500 }),
  });
  if (!r.ok) return null;
  return (await r.json()) as { rows: GscRow[] };
}

function bucketize(rows: GscRow[]) {
  type Agg = { impressions: number; clicks: number; pages: number };
  const sport = new Map<string, Agg>();
  const city = new Map<string, Agg>();
  for (const row of rows) {
    let path = "";
    try { path = new URL(row.keys[0]).pathname; } catch { continue; }
    const newHub = path.match(/^\/sports\/([a-z0-9-]+)(?:\/([a-z0-9-]+))?/);
    const legacy = path.match(/^\/([a-z]+)-([a-z-]+)$/);
    const s = newHub?.[1] ?? legacy?.[1];
    const c = newHub?.[2] ?? legacy?.[2];
    if (s) {
      const a = sport.get(s) ?? { impressions: 0, clicks: 0, pages: 0 };
      a.impressions += row.impressions; a.clicks += row.clicks; a.pages++;
      sport.set(s, a);
    }
    if (c) {
      const a = city.get(c) ?? { impressions: 0, clicks: 0, pages: 0 };
      a.impressions += row.impressions; a.clicks += row.clicks; a.pages++;
      city.set(c, a);
    }
  }
  return {
    by_sport: Object.fromEntries(sport.entries()),
    by_city: Object.fromEntries(city.entries()),
  };
}

export const Route = createFileRoute("/api/public/hooks/gsc-snapshot")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const apiKey = request.headers.get("apikey");
        const expected = process.env.SUPABASE_PUBLISHABLE_KEY;
        if (!apiKey || !expected || apiKey !== expected) {
          return new Response("unauthorized", { status: 401 });
        }
        const end = new Date(Date.now() - 86400000).toISOString().slice(0, 10); // yesterday (GSC lag)
        const start = end;
        const data = await queryGsc(start, end);
        if (!data) {
          return Response.json({ ok: false, reason: "gsc-unavailable" }, { status: 502 });
        }
        const rows = data.rows ?? [];
        const totals = rows.reduce(
          (a, b) => ({
            impressions: a.impressions + b.impressions,
            clicks: a.clicks + b.clicks,
            ctr: a.ctr + b.ctr,
            position: a.position + b.position,
          }),
          { impressions: 0, clicks: 0, ctr: 0, position: 0 },
        );
        const ctr = rows.length ? totals.ctr / rows.length : 0;
        const position = rows.length ? totals.position / rows.length : 0;
        const topPages = [...rows]
          .sort((a, b) => b.impressions - a.impressions)
          .slice(0, 25)
          .map((r) => ({ url: r.keys[0], impressions: r.impressions, clicks: r.clicks, ctr: r.ctr, position: r.position }));
        const buckets = bucketize(rows);
        const { error } = await supabaseAdmin
          .from("gsc_snapshots" as never)
          .upsert(
            {
              captured_for: end,
              impressions: totals.impressions,
              clicks: totals.clicks,
              ctr,
              position,
              top_pages: topPages,
              by_sport: buckets.by_sport,
              by_city: buckets.by_city,
              source: "cron",
            } as never,
            { onConflict: "captured_for" } as never,
          );
        if (error) return Response.json({ ok: false, error: error.message }, { status: 500 });
        return Response.json({ ok: true, captured_for: end, impressions: totals.impressions, clicks: totals.clicks });
      },
    },
  },
});
