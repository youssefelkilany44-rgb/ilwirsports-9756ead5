/**
 * admin_list_tables — Enumerate public tables and their columns so an
 * admin agent can discover the schema before running admin_select/insert/etc.
 * 005 FR-M02 / T017: Generic full-database tool (bypasses RLS). Must stay admin-only; not for store_manager.
 */

import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { errorResult, guardError, jsonResult, requireAdmin, supabaseServiceRole } from "./_admin";

export default defineTool({
  name: "admin_list_tables",
  title: "Admin: list tables",
  description:
    "Admin-only. List every table in the `public` schema and optionally its columns/types — schema discovery for the other admin_* tools.",
  inputSchema: {
    include_columns: z.boolean().default(true),
    table: z.string().optional().describe("If set, only that table's columns."),
  },
  annotations: { readOnlyHint: true, openWorldHint: false },
  handler: async (input, ctx) => {
    const g = await requireAdmin(ctx);
    if (!g.ok) return guardError(g);
    try {
      const sb = supabaseServiceRole();
      if (!input.include_columns && !input.table) {
        const { data, error } = await sb
          .schema("information_schema" as any)
          .from("tables")
          .select("table_name")
          .eq("table_schema", "public");
        if (error) return errorResult(error.message, "schema_read_failed");
        return jsonResult({ tables: (data ?? []).map((r: any) => r.table_name) }, "result");
      }
      let q = sb
        .schema("information_schema" as any)
        .from("columns")
        .select("table_name, column_name, data_type, is_nullable")
        .eq("table_schema", "public");
      if (input.table) q = q.eq("table_name", input.table);
      const { data, error } = await q.order("table_name").order("ordinal_position");
      if (error) return errorResult(error.message, "schema_read_failed");
      const grouped: Record<string, any[]> = {};
      for (const row of data ?? []) {
        const t = (row as any).table_name as string;
        (grouped[t] ??= []).push({
          name: (row as any).column_name,
          type: (row as any).data_type,
          nullable: (row as any).is_nullable === "YES",
        });
      }
      return jsonResult({ tables: grouped }, "result");
    } catch (e: any) {
      return errorResult(e?.message ?? String(e), "unexpected");
    }
  },
});
