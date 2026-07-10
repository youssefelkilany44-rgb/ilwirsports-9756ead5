/**
 * Admin-only: aggregate FCM/Service Worker registration failures logged from
 * user devices. Part D + F of the notification pass. Used by support to spot
 * push-registration regressions (especially Android PWA activation timeouts).
 */
import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireAdmin, guardError, supabaseServiceRole, jsonResult, errorResult } from "./_admin";

export default defineTool({
  name: "admin_check_sw_health",
  title: "Admin: push SW health",
  description:
    "Admin-only. Aggregates recent Service Worker / FCM registration failures by stage and error_code so support can spot push-registration regressions.",
  inputSchema: {
    hours: z.number().int().min(1).max(720).optional(),
    limit: z.number().int().min(1).max(200).optional(),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ hours, limit }, ctx) => {
    const g = await requireAdmin(ctx);
    if (!g.ok) return guardError(g);
    try {
      const sb = supabaseServiceRole();
      const since = new Date(Date.now() - (hours ?? 24) * 3600 * 1000).toISOString();
      const { data, error } = await sb
        .from("fcm_sw_failures")
        .select("id,platform,stage,error_code,sw_state,retry_count,created_at")
        .gte("created_at", since)
        .order("created_at", { ascending: false })
        .limit(limit ?? 100);
      if (error) return errorResult("Could not load SW failures", "sw_health_read_failed");

      const rows = data ?? [];
      const byStage: Record<string, number> = {};
      const byCode: Record<string, number> = {};
      const byPlatform: Record<string, number> = {};
      for (const r of rows) {
        byStage[r.stage] = (byStage[r.stage] ?? 0) + 1;
        const code = r.error_code ?? "unknown";
        byCode[code] = (byCode[code] ?? 0) + 1;
        byPlatform[r.platform] = (byPlatform[r.platform] ?? 0) + 1;
      }
      return jsonResult({
        window_hours: hours ?? 24,
        total: rows.length,
        by_stage: byStage,
        by_error_code: byCode,
        by_platform: byPlatform,
        recent: rows.slice(0, 20),
      });
    } catch {
      return errorResult("Could not load SW failures", "sw_health_read_failed");
    }
  },
});
