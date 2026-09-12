import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireAdmin, guardError, errorResult, jsonResult, supabaseServiceRole } from "./_admin";
import { requireStaff, guardStaffError, STORE_ROLES } from "./_staff";
import { logAdminMutation } from "./_admin-audit";

export default defineTool({
  name: "restore_product_draft",
  title: "Restore product AI draft",
  description:
    "Staff/Admin. Restore a saved AI draft by inserting its snapshot as the newest draft version, and log the restore to the store audit trail.",
  inputSchema: { id: z.string().uuid() },
  annotations: { readOnlyHint: false, idempotentHint: false, openWorldHint: false },
  handler: async ({ id }, ctx) => {
    const guard = await requireStaff(ctx, STORE_ROLES);
    if (!guard.ok) return guardStaffError(guard);
    const sb = supabaseServiceRole();
    const { data: source, error: srcErr } = await sb
      .from("product_ai_drafts")
      .select("id, product_id, snapshot, note")
      .eq("id", id)
      .maybeSingle();
    if (srcErr) return errorResult(srcErr.message, "read_failed");
    if (!source) return errorResult("Draft not found", "not_found");
    const { data: inserted, error: insErr } = await sb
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

    // Wire audit logging (T022 / US5)
    try {
      await logAdminMutation(sb, guard.userId, "draft_restored", {
        tool: "restore_product_draft",
        table: "products",
        rowCount: 1,
        extra: {
          restored_from: id,
          new_draft_id: (inserted as any).id,
          product_id: (source as any).product_id,
        },
      });
    } catch (auditErr: any) {
      return errorResult(`Audit write failed: ${auditErr.message}`, "audit_failed");
    }

    return jsonResult({ restored: inserted, source_id: id }, "result");
  },
});
