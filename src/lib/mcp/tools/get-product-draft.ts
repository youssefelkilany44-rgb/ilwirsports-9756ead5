import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireAdmin, guardError, errorResult, jsonResult } from "./_admin";

export default defineTool({
  name: "get_product_draft",
  title: "Get product AI draft",
  description:
    "Load a single AI draft snapshot by id, including the full snapshot payload. Admin only.",
  inputSchema: { id: z.string().uuid() },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ id }, ctx) => {
    const guard = await requireAdmin(ctx);
    if (!guard.ok) return guardError(guard);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin
      .from("product_ai_drafts")
      .select("id, product_id, created_at, note, snapshot")
      .eq("id", id)
      .maybeSingle();
    if (error) return errorResult(error.message, "read_failed");
    if (!data) return errorResult("Draft not found", "not_found");
    return jsonResult(data, "draft");
  },
});
