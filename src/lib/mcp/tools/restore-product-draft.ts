import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireAdmin, guardError, errorResult, jsonResult } from "./_admin";

export default defineTool({
  name: "restore_product_draft",
  title: "Restore product AI draft",
  description:
    "Restore a saved AI draft by inserting its snapshot as the newest draft version, and log the restore to the store audit trail. Admin only.",
  inputSchema: { id: z.string().uuid() },
  annotations: { readOnlyHint: false, idempotentHint: false, openWorldHint: false },
  handler: async ({ id }, ctx) => {
    const guard = await requireAdmin(ctx);
    if (!guard.ok) return guardError(guard);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: source, error: srcErr } = await supabaseAdmin
      .from("product_ai_drafts")
      .select("id, product_id, snapshot, note")
      .eq("id", id)
      .maybeSingle();
    if (srcErr) return errorResult(srcErr.message);
    if (!source) return errorResult("Draft not found");
    const { data: inserted, error: insErr } = await supabaseAdmin
      .from("product_ai_drafts")
      .insert({
        product_id: (source as any).product_id,
        snapshot: (source as any).snapshot,
        note: `Restored from ${id}`,
        created_by: guard.userId,
      })
      .select("id, created_at")
      .single();
    if (insErr) return errorResult(insErr.message);
    await supabaseAdmin.from("store_audit_log").insert({
      actor: guard.userId,
      action: "draft_restored",
      entity: "product",
      entity_id: (source as any).product_id,
      after: {
        restored_from: id,
        new_draft_id: (inserted as any).id,
        at: new Date().toISOString(),
      },
    } as any);
    return jsonResult({ restored: inserted, source_id: id }, "result");
  },
});
