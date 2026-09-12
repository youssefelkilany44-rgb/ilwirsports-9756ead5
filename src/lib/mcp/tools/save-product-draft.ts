import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireAdmin, guardError, errorResult, jsonResult, supabaseServiceRole } from "./_admin";
import { requireStaff, guardStaffError, STORE_ROLES } from "./_staff";
import { logAdminMutation } from "./_admin-audit";

export default defineTool({
  name: "save_product_draft",
  title: "Save new product AI draft version",
  description:
    "Staff/Admin. Insert a new timestamped AI draft snapshot for a product. Older snapshots beyond 20 per product are pruned.",
  inputSchema: {
    product_id: z.string().uuid(),
    snapshot: z
      .record(z.any())
      .describe("Draft JSON payload (title, description, faq, pillars, etc.)."),
    note: z.string().max(200).optional(),
  },
  annotations: { readOnlyHint: false, idempotentHint: false, openWorldHint: false },
  handler: async ({ product_id, snapshot, note }, ctx) => {
    const guard = await requireStaff(ctx, STORE_ROLES);
    if (!guard.ok) return guardStaffError(guard);
    const sb = supabaseServiceRole();
    const { data, error } = await sb
      .from("product_ai_drafts")
      .insert({
        product_id,
        snapshot,
        note: note ?? null,
        created_by: guard.userId,
      })
      .select("id, created_at")
      .single();
    if (error || !data)
      return errorResult(error?.message ?? "Draft could not be saved", "draft_write_failed");

    // Wire audit logging (T022 / US5)
    try {
      await logAdminMutation(sb, guard.userId, "save_product_draft", {
        tool: "save_product_draft",
        table: "products",
        rowCount: 1,
        extra: { draft_id: data.id, product_id, note: note ?? null },
      });
    } catch (auditErr: any) {
      const { data: rolledBack, error: rollbackError } = await sb
        .from("product_ai_drafts")
        .delete()
        .eq("id", data.id)
        .select("id")
        .maybeSingle();
      if (rollbackError || rolledBack?.id !== data.id) {
        return errorResult(
          `Audit failed and draft rollback could not be verified${rollbackError ? `: ${rollbackError.message}` : "."}`,
          "rollback_failed",
        );
      }
      return errorResult(`Audit write failed: ${auditErr.message}`, "audit_failed");
    }

    const { data: extra, error: retentionReadError } = await sb
      .from("product_ai_drafts")
      .select("id")
      .eq("product_id", product_id)
      .order("created_at", { ascending: false })
      .range(20, 999);
    if (retentionReadError) {
      return errorResult(
        "Draft saved, but retention cleanup could not be verified",
        "retention_failed",
      );
    }
    if (extra && extra.length) {
      const { error: retentionDeleteError } = await sb
        .from("product_ai_drafts")
        .delete()
        .in(
          "id",
          extra.map((r: any) => r.id),
        );
      if (retentionDeleteError) {
        return errorResult("Draft saved, but retention cleanup failed", "retention_failed");
      }
    }
    return jsonResult(data, "draft");
  },
});
