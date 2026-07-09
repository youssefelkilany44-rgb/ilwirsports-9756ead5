/**
 * admin_insert — Insert rows into any public table (bypasses RLS). Admin-only.
 */
import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { errorResult, guardError, jsonResult, requireAdmin, supabaseServiceRole } from "./_admin";
import { logAdminMutation } from "./_admin-audit";

export default defineTool({
  name: "admin_insert",
  title: "Admin: insert rows",
  description:
    "Admin-only. Insert one or many rows into ANY public table using service-role access (RLS bypassed). Every call is logged to store_audit_log.",
  inputSchema: {
    table: z.string().min(1),
    rows: z.array(z.record(z.string(), z.any())).min(1).describe("Array of row payloads."),
    returning: z.string().default("*").describe("Columns to return."),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  handler: async (input, ctx) => {
    const g = await requireAdmin(ctx);
    if (!g.ok) return guardError(g);
    try {
      const sb = supabaseServiceRole();
      const { data, error } = await sb.from(input.table).insert(input.rows).select(input.returning);
      if (error) return errorResult(error.message, "insert_failed");
      await logAdminMutation(sb, g.userId, "admin_insert", input.table, { count: data?.length ?? 0 });
      return jsonResult({ inserted: data ?? [], count: data?.length ?? 0 }, "result");
    } catch (e: any) {
      return errorResult(e?.message ?? String(e), "unexpected");
    }
  },
});
