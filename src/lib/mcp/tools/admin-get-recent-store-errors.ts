import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireAdmin, guardError, supabaseServiceRole, jsonResult, errorResult } from "./_admin";

export default defineTool({
  name: "admin_get_recent_store_errors",
  title: "Admin: recent store errors",
  description:
    "Admin-only. Recent store-related client errors (sanitized: no stack traces, no PII).",
  inputSchema: { limit: z.number().int().min(1).max(100).optional() },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ limit }, ctx) => {
    const g = await requireAdmin(ctx);
    if (!g.ok) return guardError(g);
    try {
      const sb = supabaseServiceRole();
      const { data, error } = await sb
        .from("client_errors")
        .select("id, message, route, source, created_at, last_seen_at, occurrences")
        .or("route.ilike.%store%,route.ilike.%product%,route.ilike.%checkout%,route.ilike.%feed%")
        .order("last_seen_at", { ascending: false })
        .limit(limit ?? 25);
      if (error) return errorResult("Could not load errors", "errors_read_failed");
      const clean = (data ?? []).map((e: any) => ({
        id: e.id,
        first_seen: e.created_at,
        last_seen: e.last_seen_at,
        occurrences: e.occurrences,
        source: e.source,
        route: e.route,
        message: String(e.message ?? "").slice(0, 240),
      }));
      return jsonResult({ errors: clean });
    } catch {
      return errorResult("Could not load errors", "errors_read_failed");
    }
  },
});
