/**
 * admin_select — Read any row from any public table (bypasses RLS).
 * Admin-only. Read-only inspection with hard row cap.
 * 005 FR-M02 / T017: Generic full-database tool (bypasses RLS). Must stay admin-only; not for store_manager.
 */

import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { errorResult, guardError, jsonResult, requireAdmin, supabaseServiceRole } from "./_admin";
import { isMaskedColumn, maskCellValue } from "./_mask";

const MAX_ROWS = 1000;

/** Secret/credential tables that stay out of generic inspection even for admins. */
const DENIED_TABLES = new Set([
  "app_secrets",
  "email_unsubscribe_tokens",
  "fcm_tokens",
  "push_subscriptions",
  "signed_action_consumptions",
  "attendance_qr_challenges",
  "session_qr_nonces",
  "membership_provider_subscriptions",
  "hitpay_webhook_events",
  "profiles_private",
]);

/**
 * 022 SEC T043 / Phase C M1 — worship tables. Faith practice is never
 * admin-inspectable through a generic row reader. Matched by SUBSTRING, not by
 * an anchored prefix, so `user_deen_settings` or `duas` cannot slip through
 * by not starting with the word.
 */
const WORSHIP_TABLE_TOKENS = [
  "deen",
  "dua",
  "mosque",
  "prayer",
  "quran",
  "salah",
  "qibla",
  "worship",
  "dhikr",
  "zikr",
  "adhkar",
  "azkar",
  "weekly_plan",
  "weekly_momentum",
  "barakah_settings",
  "barakah_preferences",
  "barakah_fund_ledger",
];

/** JSON/JSONB columns are masked unless listed here after a privacy review. */
const JSON_COLUMN_ALLOWLIST = new Set<string>();

function isWorshipTable(table: string): boolean {
  const t = table.toLowerCase();
  return WORSHIP_TABLE_TOKENS.some((token) => t.includes(token));
}

/** A plain object, or an array holding objects, is a JSON document, not a scalar or a text[]. */
function isJsonDocument(value: unknown): boolean {
  if (value === null || typeof value !== "object" || value instanceof Date) return false;
  if (Array.isArray(value)) return value.some((item) => item !== null && typeof item === "object");
  return true;
}

function maskCell(column: string, value: unknown): unknown {
  if (isMaskedColumn(column)) return maskCellValue(column, value);
  if (isJsonDocument(value) && !JSON_COLUMN_ALLOWLIST.has(column.toLowerCase())) return "[json redacted]";
  return value;
}

function maskRow(row: unknown): unknown {
  if (!row || typeof row !== "object") return row;
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(row as Record<string, unknown>)) {
    out[key] = maskCell(key, value);
  }
  return out;
}

export default defineTool({
  name: "admin_select",
  title: "Admin: select rows",
  description:
    "Admin-only. Select rows from ANY public table using service-role access (RLS bypassed). Supports column projection, filters, order, limit (max 1000). Contact, bank, token, secret and address columns and JSON documents come back masked; filters and order on those columns are refused.",
  inputSchema: {
    table: z
      .string()
      .min(1)
      .max(128)
      .regex(/^[a-zA-Z_][a-zA-Z0-9_]*$/, "invalid table name"),
    columns: z
      .string()
      .max(1000)
      .regex(/^(\*|[a-zA-Z_][a-zA-Z0-9_]*)(\s*,\s*[a-zA-Z_][a-zA-Z0-9_]*)*$/, "columns must be * or a comma list of column names")
      .default("*"),
    filters: z
      .array(
        z.object({
          column: z.string().min(1).max(128),
          op: z.enum(["eq", "neq", "gt", "gte", "lt", "lte", "like", "ilike", "in", "is"]),
          value: z.any(),
        }),
      )
      .max(20)
      .default([]),
    order: z.object({ column: z.string(), ascending: z.boolean().default(false) }).optional(),
    limit: z.number().int().min(1).max(MAX_ROWS).default(100),
    trace_id: z.string().max(128).optional().nullable(),
  },
  annotations: { readOnlyHint: true, openWorldHint: false },
  handler: async (input, ctx) => {
    const g = await requireAdmin(ctx);
    if (!g.ok) return guardError(g);
    const table = input.table.toLowerCase();
    if (DENIED_TABLES.has(table) || isWorshipTable(table)) {
      return errorResult("table not available for generic inspection", "forbidden_table");
    }
    if (input.filters.some((f) => isMaskedColumn(f.column))) {
      return errorResult(
        "filters on masked columns (contact, bank, token, secret, address, password, hash) are not allowed",
        "masked_column_filter",
      );
    }
    if (input.order && isMaskedColumn(input.order.column)) {
      return errorResult("ordering by a masked column is not allowed", "masked_column_order");
    }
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
      const rows = (data ?? []).map(maskRow);
      return jsonResult(
        { rows, count: rows.length, trace_id: input.trace_id ?? null },
        "result",
      );
    } catch (e: any) {
      return errorResult(e?.message ?? String(e), "unexpected");
    }
  },
});
