import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireAdmin, guardError, errorResult, jsonResult } from "./_admin";

export default defineTool({
  name: "list_product_audit_events",
  title: "List product audit events",
  description:
    "List audit trail events (draft_restored, product_published, product_content_publish) for a given product id, newest first, with actor and timestamp. Admin only.",
  inputSchema: {
    product_id: z.string().uuid(),
    limit: z.number().int().min(1).max(500).optional().default(100),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ product_id, limit }, ctx) => {
    const guard = await requireAdmin(ctx);
    if (!guard.ok) return guardError(guard);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin
      .from("store_audit_log")
      .select("id, created_at, actor, action, entity, entity_id, after")
      .eq("entity", "product")
      .eq("entity_id", product_id)
      .in("action", ["draft_restored", "product_published", "store.product_content_publish"])
      .order("created_at", { ascending: false })
      .limit(limit ?? 100);
    if (error) return errorResult(error.message);
    return jsonResult({ product_id, events: data ?? [], count: (data ?? []).length }, "events");
  },
});
