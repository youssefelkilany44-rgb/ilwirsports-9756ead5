/**
 * admin_list_tables — Enumerate public tables and their columns so an
 * admin agent can discover the schema before running admin_select/insert/etc.
 * 005 FR-M02 / T017: Generic full-database tool (bypasses RLS). Must stay admin-only; not for store_manager.
 */

import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { errorResult, guardError, jsonResult, requireAdmin, supabaseForUser } from "./_admin";

const MAX_TABLE_NAME_LENGTH = 63;
const PUBLIC_IDENTIFIER = /^[a-zA-Z_][a-zA-Z0-9_]*$/;

type MetadataRow = {
  table_name: string;
  column_name: string | null;
  data_type: string | null;
  is_nullable: boolean | null;
  ordinal_position: number | null;
};

type TableColumn = { name: string; type: string; nullable: boolean };

function isSimplePublicIdentifier(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length > 0 &&
    value.length <= MAX_TABLE_NAME_LENGTH &&
    PUBLIC_IDENTIFIER.test(value)
  );
}

function validateInput(input: { include_columns?: unknown; table?: unknown }): string | null {
  if (input.include_columns !== undefined && typeof input.include_columns !== "boolean") {
    return "include_columns must be a boolean";
  }
  if (input.table !== undefined && !isSimplePublicIdentifier(input.table)) {
    return "invalid table name: use one simple public identifier";
  }
  return null;
}

function isMetadataRow(value: unknown, includeColumns: boolean): value is MetadataRow {
  if (!value || typeof value !== "object") return false;
  const row = value as Record<string, unknown>;
  if (!isSimplePublicIdentifier(row.table_name)) return false;

  if (!includeColumns) {
    return (
      row.column_name === null &&
      row.data_type === null &&
      row.is_nullable === null &&
      row.ordinal_position === null
    );
  }

  return (
    typeof row.column_name === "string" &&
    row.column_name.length > 0 &&
    typeof row.data_type === "string" &&
    row.data_type.length > 0 &&
    typeof row.is_nullable === "boolean" &&
    Number.isInteger(row.ordinal_position) &&
    (row.ordinal_position as number) > 0
  );
}

function parseMetadataRows(data: unknown, includeColumns: boolean): MetadataRow[] | null {
  if (!Array.isArray(data)) return null;
  const rows: MetadataRow[] = [];
  const seen = new Set<string>();
  for (const value of data) {
    if (!isMetadataRow(value, includeColumns)) return null;
    const row = value as MetadataRow;
    const key = `${row.table_name}\u0000${includeColumns ? row.column_name : ""}`;
    if (seen.has(key)) return null;
    seen.add(key);
    rows.push(row);
  }
  return rows;
}

function compareStrings(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

export default defineTool({
  name: "admin_list_tables",
  title: "Admin: list tables",
  description:
    "Admin-only. List every table in the `public` schema and optionally its columns/types — schema discovery for the other admin_* tools.",
  inputSchema: {
    include_columns: z.boolean().default(true),
    table: z
      .string()
      .min(1)
      .max(MAX_TABLE_NAME_LENGTH)
      .regex(PUBLIC_IDENTIFIER, "invalid table name")
      .optional()
      .describe("If set, only that table's columns."),
  },
  annotations: { readOnlyHint: true, openWorldHint: false },
  handler: async (input, ctx) => {
    const g = await requireAdmin(ctx);
    if (!g.ok) return guardError(g);
    try {
      const validationError = validateInput(input);
      if (validationError) return errorResult(validationError, "invalid_input");

      const includeColumns = input.include_columns !== false;
      const table = input.table as string | undefined;
      const { data, error } = await supabaseForUser(ctx).rpc("admin_list_public_schema_metadata", {
        _table_names: table ? [table] : [],
        _include_columns: includeColumns || Boolean(table),
      });
      if (error) return errorResult("Schema discovery failed.", "schema_read_failed");

      const rpcIncludesColumns = includeColumns || Boolean(table);
      const rows = parseMetadataRows(data, rpcIncludesColumns);
      if (!rows) {
        return errorResult("Schema metadata RPC returned malformed rows", "schema_read_invalid");
      }

      rows.sort((left, right) => {
        const tableOrder = compareStrings(left.table_name, right.table_name);
        if (tableOrder !== 0) return tableOrder;
        return (left.ordinal_position ?? 0) - (right.ordinal_position ?? 0);
      });

      if (!rpcIncludesColumns) {
        return jsonResult({ tables: rows.map((row) => row.table_name) }, "result");
      }

      const grouped = Object.create(null) as Record<string, TableColumn[]>;
      for (const row of rows) {
        const columns = (grouped[row.table_name] ??= []);
        columns.push({
          name: row.column_name as string,
          type: row.data_type as string,
          nullable: row.is_nullable as boolean,
        });
      }
      return jsonResult({ tables: grouped }, "result");
    } catch {
      return errorResult("Schema discovery failed unexpectedly.", "unexpected");
    }
  },
});
