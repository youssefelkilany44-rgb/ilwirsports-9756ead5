/**
 * admin_select — Read any row from any public table (bypasses RLS).
 * Admin-only. For read-only inspection and reporting.
 */
import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { errorResult, guardError, jsonResult, requireAdmin, supabaseServiceRole } from "./_admin";

export default defineTool({
  name: "admin_select",
  title: "Admin: select rows",
  description:
    "Admin-only. Select rows from ANY public table using service-role access (RLS bypassed). Supports column projection, eq/neq/gt/lt/in filters, order, limit.",
  inputSchema: {
    table: z.string().min(1).describe("Public table name."),
    columns: z.string().default("*").describe("Comma-separated columns or '*'."),
    filters: z
      .array(
        z.object({
          column: z.string(),
          op: z.enum(["eq", "neq", "gt", "gte", "lt", "lte", "like", "ilike", "in", "is"]),
          value: z.any(),
        }),
      )
      .default([])
      .describe("Filter list applied in order."),
    order: z
      .object({ column: z.string(), ascending: z.boolean().default(false) })
      .optional(),
    limit: z.number().int().min(1).max(1000).default(100),
  },
  annotations: { readOnlyHint: true, openWorldHint: false },
  handler: async (input, ctx) => {
    const g = await requireAdmin(ctx);
    if (!g.ok) return guardError(g);
    try {
      let q = supabaseServiceRole().from(input.table).select(input.columns);
      for (const f of input.filters) {
        // @ts-expect-error dynamic filter dispatch
        q = q[f.op](f.column, f.value);
      }
      if (input.order) q = q.order(input.order.column, { ascending: input.order.ascending });
      q = q.limit(input.limit);
      const { data, error } = await q;
      if (error) return errorResult(error.message, "query_failed");
      return jsonResult({ rows: data ?? [], count: data?.length ?? 0 }, "result");
    } catch (e: any) {
      return errorResult(e?.message ?? String(e), "unexpected");
    }
  },
});
