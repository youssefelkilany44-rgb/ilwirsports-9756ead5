/**
 * admin_insert — Insert rows into any public table (bypasses RLS). Admin-only.
 * Supports dry_run to preview validation without writing.
 */
import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { errorResult, guardError, jsonResult, requireAdmin, supabaseServiceRole } from "./_admin";
import { logAdminMutation } from "./_admin-audit";

const MAX_ROWS = 500;

export default defineTool({
  name: "admin_insert",
  title: "Admin: insert rows",
  description:
    "Admin-only. Insert up to 500 rows into ANY public table (RLS bypassed). Pass `dry_run: true` to validate without writing. Every real write is logged to store_audit_log.",
  inputSchema: {
    table: z
      .string()
      .min(1)
      .max(128)
      .regex(/^[a-zA-Z_][a-zA-Z0-9_]*$/, "invalid table name"),
    rows: z.array(z.record(z.string(), z.any())).min(1).max(MAX_ROWS),
    returning: z.string().default("*"),
    dry_run: z.boolean().default(false),
    trace_id: z.string().max(128).optional().nullable(),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  handler: async (input, ctx) => {
    const g = await requireAdmin(ctx);
    if (!g.ok) return guardError(g);
    try {
      const sb = supabaseServiceRole();
      if (input.dry_run) {
        await logAdminMutation(sb, g.userId, "admin_insert.dry_run", {
          tool: "admin_insert",
          table: input.table,
          traceId: input.trace_id,
          dryRun: true,
          rows: input.rows,
          rowCount: input.rows.length,
        });
        return jsonResult(
          {
            dry_run: true,
            would_insert: input.rows.length,
            sample: input.rows.slice(0, 3),
            trace_id: input.trace_id ?? null,
          },
          "result",
        );
      }
      const { data, error } = await sb.from(input.table).insert(input.rows).select(input.returning);
      if (error) return errorResult(error.message, "insert_failed");
      await logAdminMutation(sb, g.userId, "admin_insert", {
        tool: "admin_insert",
        table: input.table,
        traceId: input.trace_id,
        rows: input.rows,
        rowCount: data?.length ?? 0,
      });
      return jsonResult(
        { inserted: data ?? [], count: data?.length ?? 0, trace_id: input.trace_id ?? null },
        "result",
      );
    } catch (e: any) {
      return errorResult(e?.message ?? String(e), "unexpected");
    }
  },
});
