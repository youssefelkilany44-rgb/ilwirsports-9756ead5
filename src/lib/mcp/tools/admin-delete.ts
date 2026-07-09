/**
 * admin_delete — Delete rows in any public table (bypasses RLS). Admin-only.
 * Requires at least one filter and an explicit `confirm: true` flag.
 */
import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { errorResult, guardError, jsonResult, requireAdmin, supabaseServiceRole } from "./_admin";
import { logAdminMutation } from "./_admin-audit";

export default defineTool({
  name: "admin_delete",
  title: "Admin: delete rows",
  description:
    "Admin-only. Delete rows in ANY public table using service-role access. Requires at least one filter AND `confirm: true`. Logged to store_audit_log.",
  inputSchema: {
    table: z.string().min(1),
    filters: z
      .array(
        z.object({
          column: z.string(),
          op: z.enum(["eq", "neq", "gt", "gte", "lt", "lte", "in", "is"]),
          value: z.any(),
        }),
      )
      .min(1),
    confirm: z.literal(true).describe("Explicit confirmation flag."),
    returning: z.string().default("id"),
  },
  annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
  handler: async (input, ctx) => {
    const g = await requireAdmin(ctx);
    if (!g.ok) return guardError(g);
    try {
      const sb = supabaseServiceRole();
      let q = sb.from(input.table).delete();
      for (const f of input.filters) {
        // @ts-expect-error dynamic filter dispatch
        q = q[f.op](f.column, f.value);
      }
      const { data, error } = await q.select(input.returning);
      if (error) return errorResult(error.message, "delete_failed");
      await logAdminMutation(sb, g.userId, "admin_delete", input.table, {
        filters: input.filters,
        count: data?.length ?? 0,
      });
      return jsonResult({ deleted: data ?? [], count: data?.length ?? 0 }, "result");
    } catch (e: any) {
      return errorResult(e?.message ?? String(e), "unexpected");
    }
  },
});
