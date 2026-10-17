import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { hasAdminAuthority } from "@/lib/require-admin.server";

async function assertAdmin(userId: string) {
  const { data, error } = await supabaseAdmin
    .from("user_roles")
    .select("role")
    .eq("user_id", userId);
  if (error) throw new Error(error.message);
  if (!hasAdminAuthority((data ?? []).map((r: any) => r.role))) {
    throw new Error("Admin access required");
  }
}

function percentile(sorted: number[], p: number): number | null {
  if (sorted.length === 0) return null;
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return sorted[idx];
}

export type MosqueMetricsBucket = {
  event: "nearest_mosque_load" | "prayer_context_load";
  count: number;
  p50_render_ms: number | null;
  p95_render_ms: number | null;
  p50_overpass_ms: number | null;
  p95_overpass_ms: number | null;
  cache_sources: Record<string, number>;
  errors: number;
};

export const getMosqueMetrics = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ hours: z.number().int().min(1).max(720).optional() }).parse(d ?? {}),
  )
  .handler(async ({ context, data }): Promise<{ buckets: MosqueMetricsBucket[] }> => {
    await assertAdmin(context.userId);
    const since = new Date(Date.now() - (data.hours ?? 24) * 3600_000).toISOString();
    const events = ["nearest_mosque_load", "prayer_context_load"] as const;
    const buckets: MosqueMetricsBucket[] = [];
    for (const name of events) {
      const { data: rows, error } = await supabaseAdmin
        .from("analytics_events")
        .select("props")
        .eq("name", name)
        .gte("created_at", since)
        .limit(10000);
      if (error) throw new Error(error.message);
      const render: number[] = [];
      const overpass: number[] = [];
      const cache: Record<string, number> = {};
      let errors = 0;
      for (const r of rows ?? []) {
        const p: any = r.props ?? {};
        if (typeof p.render_latency_ms === "number") render.push(p.render_latency_ms);
        if (typeof p.overpass_latency_ms === "number") overpass.push(p.overpass_latency_ms);
        const src = typeof p.cache_source === "string" ? p.cache_source : (p.status ?? "unknown");
        cache[src] = (cache[src] ?? 0) + 1;
        if (p.status === "error" || p.error) errors++;
      }
      render.sort((a, b) => a - b);
      overpass.sort((a, b) => a - b);
      buckets.push({
        event: name,
        count: rows?.length ?? 0,
        p50_render_ms: percentile(render, 50),
        p95_render_ms: percentile(render, 95),
        p50_overpass_ms: percentile(overpass, 50),
        p95_overpass_ms: percentile(overpass, 95),
        cache_sources: cache,
        errors,
      });
    }
    return { buckets };
  });
