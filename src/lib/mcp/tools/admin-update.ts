/**
 * admin_update — Update rows in any public table (bypasses RLS). Admin-only.
 * Requires at least one filter to prevent whole-table updates.
 */
import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { errorResult, guardError, jsonResult, requireAdmin, supabaseServiceRole } from "./_admin";
import { logAdminMutation } from "./_admin-audit";

export default defineTool({
  name: "admin_update",
  title: "Admin: update rows",
  description:
    "Admin-only. Update rows in ANY public table using service-role access. At least one filter is REQUIRED — whole-table updates are refused. Logged to store_audit_log.",
  inputSchema: {
    table: z.string().min(1),
    patch: z.record(z.string(), z.any()).describe("Column → new value."),
    filters: z
      .array(
        z.object({
          column: z.string(),
          op: z.enum(["eq", "neq", "gt", "gte", "lt", "lte", "in", "is"]),
          value: z.any(),
        }),
      )
      .min(1)
      .describe("At least one filter required."),
    returning: z.string().default("*"),
  },
  annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
  handler: async (input, ctx) => {
    const g = await requireAdmin(ctx);
    if (!g.ok) return guardError(g);
    try {
      const sb = supabaseServiceRole();
      let q = sb.from(input.table).update(input.patch);
      for (const f of input.filters) {
        // @ts-expect-error dynamic filter dispatch
        q = q[f.op](f.column, f.value);
      }
      const { data, error } = await q.select(input.returning);
      if (error) return errorResult(error.message, "update_failed");
      await logAdminMutation(sb, g.userId, "admin_update", input.table, {
        patch: input.patch,
        filters: input.filters,
        count: data?.length ?? 0,
      });
      return jsonResult({ updated: data ?? [], count: data?.length ?? 0 }, "result");
    } catch (e: any) {
      return errorResult(e?.message ?? String(e), "unexpected");
    }
  },
});
