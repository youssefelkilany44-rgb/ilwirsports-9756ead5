/**
 * admin_select — Read any row from any public table (bypasses RLS).
 * Admin-only. Read-only inspection with hard row cap.
 * 005 FR-M02 / T017: Generic full-database tool (bypasses RLS). Must stay admin-only; not for store_manager.
 */

import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { errorResult, guardError, jsonResult, requireAdmin, supabaseServiceRole } from "./_admin";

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

export default defineTool({
  name: "admin_select",
  title: "Admin: select rows",
  description:
    "Admin-only. Select rows from ANY public table using service-role access (RLS bypassed). Supports column projection, filters, order, limit (max 1000).",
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
    if (DENIED_TABLES.has(input.table.toLowerCase())) {
      return errorResult("table not available for generic inspection", "forbidden_table");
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
      return jsonResult(
        { rows: data ?? [], count: data?.length ?? 0, trace_id: input.trace_id ?? null },
        "result",
      );
    } catch (e: any) {
      return errorResult(e?.message ?? String(e), "unexpected");
    }
  },
});
