import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireAdmin, guardError, errorResult, jsonResult } from "./_admin";

export default defineTool({
  name: "list_product_drafts",
  title: "List product AI drafts",
  description:
    "List timestamped AI draft snapshots (id, created_at, note) for a product. Admin only.",
  inputSchema: { product_id: z.string().uuid() },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ product_id }, ctx) => {
    const guard = await requireAdmin(ctx);
    if (!guard.ok) return guardError(guard);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin
      .from("product_ai_drafts")
      .select("id, created_at, note")
      .eq("product_id", product_id)
      .order("created_at", { ascending: false })
      .limit(20);
    if (error) return errorResult(error.message, "read_failed");
    return jsonResult(data ?? [], "drafts");
  },
});
