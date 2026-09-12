/**
 * Read historical GSC snapshots for 7/28/90-day trend views in the
 * admin dashboard. Aggregates daily rows from `gsc_snapshots`.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { assertAdmin } from "@/lib/require-admin.server";

export interface TrendPoint {
  day: string;
  impressions: number;
  clicks: number;
  ctr: number;
  position: number;
}
export interface TrendSummary {
  range: 7 | 28 | 90;
  totals: { impressions: number; clicks: number };
  averages: { ctr: number; position: number };
  series: TrendPoint[];
  snapshots: number;
}

export const getGscTrend = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({ range: z.union([z.literal(7), z.literal(28), z.literal(90)]) }).parse(d),
  )
  .handler(async ({ data, context }): Promise<TrendSummary> => {
    await assertAdmin((context as { userId: string }).userId);
    const start = new Date(Date.now() - data.range * 86400000).toISOString().slice(0, 10);
    const { data: rows } = await supabaseAdmin
      .from("gsc_snapshots" as never)
      .select("captured_for, impressions, clicks, ctr, position")
      .gte("captured_for", start)
      .order("captured_for", { ascending: true });
    const list = (rows ?? []) as unknown as Array<{
      captured_for: string;
      impressions: number;
      clicks: number;
      ctr: number;
      position: number;
    }>;
    const series = list.map((r) => ({
      day: r.captured_for,
      impressions: Number(r.impressions ?? 0),
      clicks: Number(r.clicks ?? 0),
      ctr: Number(r.ctr ?? 0),
      position: Number(r.position ?? 0),
    }));
    const totals = series.reduce(
      (a, b) => ({ impressions: a.impressions + b.impressions, clicks: a.clicks + b.clicks }),
      { impressions: 0, clicks: 0 },
    );
    const averages = {
      ctr: series.length ? series.reduce((s, r) => s + r.ctr, 0) / series.length : 0,
      position: series.length ? series.reduce((s, r) => s + r.position, 0) / series.length : 0,
    };
    return { range: data.range, totals, averages, series, snapshots: series.length };
  });
