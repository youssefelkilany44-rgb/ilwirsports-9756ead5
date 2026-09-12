import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireAdmin, guardError, errorResult, jsonResult } from "./_admin";

function csvEscape(v: unknown): string {
  const s = v == null ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export default defineTool({
  name: "export_product_audit_csv",
  title: "Export product audit trail as CSV",
  description:
    "Export audit trail rows (restore + publish events) for a given product id and optional ISO date range as CSV text. Admin only.",
  inputSchema: {
    product_id: z.string().uuid(),
    from: z.string().datetime().optional().describe("ISO 8601 lower bound (inclusive)."),
    to: z.string().datetime().optional().describe("ISO 8601 upper bound (inclusive)."),
    limit: z.number().int().min(1).max(5000).optional().default(1000),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ product_id, from, to, limit }, ctx) => {
    const guard = await requireAdmin(ctx);
    if (!guard.ok) return guardError(guard);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    let q = supabaseAdmin
      .from("store_audit_log")
      .select("id, created_at, actor, action, entity_id, after")
      .in("entity", ["product", "products"])
      .eq("entity_id", product_id)
      .in("action", [
        "draft_restored",
        "product_published",
        "store.product_publish",
        "store.product_content_publish",
        "draft_edit_fields",
        "save_product_draft",
        "draft.product_imported_from_url",
        "draft.product_media_attached",
      ])
      .order("created_at", { ascending: false })
      .limit(limit ?? 1000);
    if (from) q = q.gte("created_at", from);
    if (to) q = q.lte("created_at", to);
    const { data, error } = await q;
    if (error) return errorResult(error.message, "read_failed");
    const header = ["timestamp", "action", "product_id", "actor", "details"];
    const body = (data ?? []).map((r: any) => [
      r.created_at,
      r.action,
      r.entity_id ?? "",
      r.actor ?? "system",
      r.after ? JSON.stringify(r.after) : "",
    ]);
    const csv = [header, ...body].map((row) => row.map(csvEscape).join(",")).join("\n");
    return jsonResult(
      { product_id, from: from ?? null, to: to ?? null, rows: body.length, csv },
      "export",
    );
  },
});
