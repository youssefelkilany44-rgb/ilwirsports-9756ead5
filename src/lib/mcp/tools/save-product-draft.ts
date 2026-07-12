import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireAdmin, guardError, errorResult, jsonResult } from "./_admin";

export default defineTool({
  name: "save_product_draft",
  title: "Save new product AI draft version",
  description:
    "Insert a new timestamped AI draft snapshot for a product. Older snapshots beyond 20 per product are pruned. Admin only.",
  inputSchema: {
    product_id: z.string().uuid(),
    snapshot: z
      .record(z.any())
      .describe("Draft JSON payload (title, description, faq, pillars, etc.)."),
    note: z.string().max(200).optional(),
  },
  annotations: { readOnlyHint: false, idempotentHint: false, openWorldHint: false },
  handler: async ({ product_id, snapshot, note }, ctx) => {
    const guard = await requireAdmin(ctx);
    if (!guard.ok) return guardError(guard);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin
      .from("product_ai_drafts")
      .insert({
        product_id,
        snapshot,
        note: note ?? null,
        created_by: guard.userId,
      })
      .select("id, created_at")
      .single();
    if (error) return errorResult(error.message);
    const { data: extra } = await supabaseAdmin
      .from("product_ai_drafts")
      .select("id")
      .eq("product_id", product_id)
      .order("created_at", { ascending: false })
      .range(20, 999);
    if (extra && extra.length) {
      await supabaseAdmin
        .from("product_ai_drafts")
        .delete()
        .in(
          "id",
          extra.map((r: any) => r.id),
        );
    }
    return jsonResult(data, "draft");
  },
});
