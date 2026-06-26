/**
 * Google Search Console — UK indexing & performance.
 *
 * Calls GSC Search Analytics through the Lovable connector gateway,
 * filtered to country=gbr (UK) for en-GB indexing insights.
 *
 * Admin-only: re-checks has_role('admin') against the authenticated caller.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const GATEWAY = "https://connector-gateway.lovable.dev/google_search_console";
const SITE_URL = "https://ilwirsports.app/";

async function gscFetch(path: string, init?: RequestInit) {
  const lovableKey = process.env.LOVABLE_API_KEY;
  const gscKey = process.env.GOOGLE_SEARCH_CONSOLE_API_KEY;
  if (!lovableKey || !gscKey) {
    throw new Error("Google Search Console connector is not configured");
  }
  const res = await fetch(`${GATEWAY}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${lovableKey}`,
      "X-Connection-Api-Key": gscKey,
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });
  const body = await res.text();
  if (!res.ok) {
    throw new Error(`GSC ${res.status}: ${body.slice(0, 240)}`);
  }
  return body ? JSON.parse(body) : null;
}

async function assertAdmin(ctx: { supabase: any; userId: string }) {
  const { data, error } = await ctx.supabase.rpc("has_role", {
    _user_id: ctx.userId,
    _role: "admin",
  });
  if (error || !data) throw new Error("Forbidden");
}

const RangeSchema = z.object({
  days: z.number().int().min(1).max(90).optional(),
  dimension: z.enum(["query", "page", "country", "device"]).optional(),
  rowLimit: z.number().int().min(1).max(1000).optional(),
});

function isoDaysAgo(days: number) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
}

export const getGscUkPerformance = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => RangeSchema.parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const days = data.days ?? 28;
    const dimension = data.dimension ?? "query";
    const rowLimit = data.rowLimit ?? 50;

    const body = {
      startDate: isoDaysAgo(days),
      endDate: isoDaysAgo(1),
      dimensions: [dimension],
      dimensionFilterGroups: [
        { filters: [{ dimension: "country", operator: "equals", expression: "gbr" }] },
      ],
      rowLimit,
      type: "web",
    };
    const result = await gscFetch(
      `/webmasters/v3/sites/${encodeURIComponent(SITE_URL)}/searchAnalytics/query`,
      { method: "POST", body: JSON.stringify(body) },
    );
    const rows = (result?.rows ?? []) as Array<{
      keys: string[];
      clicks: number;
      impressions: number;
      ctr: number;
      position: number;
    }>;
    const totals = rows.reduce(
      (a, r) => {
        a.clicks += r.clicks;
        a.impressions += r.impressions;
        return a;
      },
      { clicks: 0, impressions: 0 },
    );
    return {
      siteUrl: SITE_URL,
      range: { startDate: body.startDate, endDate: body.endDate },
      dimension,
      rows,
      totals: {
        ...totals,
        ctr: totals.impressions ? totals.clicks / totals.impressions : 0,
        avgPosition:
          rows.length ? rows.reduce((a, r) => a + r.position, 0) / rows.length : 0,
      },
    };
  });

export const inspectGscUkUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ url: z.string().url() }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const result = await gscFetch(`/v1/urlInspection/index:inspect`, {
      method: "POST",
      body: JSON.stringify({ inspectionUrl: data.url, siteUrl: SITE_URL }),
    });
    return result;
  });
