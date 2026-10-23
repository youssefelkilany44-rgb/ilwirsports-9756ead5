/**
 * admin_insert — Insert rows into any public table (bypasses RLS). Admin-only.
 * Supports dry_run to preview validation without writing.
 * 005 FR-M02 / T017: Generic full-database tool (bypasses RLS). Must stay admin-only; not for store_manager.
 */

import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { errorResult, guardError, jsonResult, requireAdmin, supabaseServiceRole } from "./_admin";
import { logAdminMutation } from "./_admin-audit";
import {
  GENERIC_WRITE_REFUSED_MESSAGE,
  isGenericWritableTable,
  isProtectedSessionTable,
  isProtectedStoreTable,
  SESSION_GUARD_MESSAGE,
  STORE_CATALOG_GUARD_MESSAGE,
} from "./_store-catalog-guard";

const MAX_ROWS = 500;

export default defineTool({
  name: "admin_insert",
  title: "Admin: insert rows",
  description:
    "Admin-only. Insert up to 500 rows (RLS bypassed) into an allowlisted set of tables only; every other table (including store catalog, session, roster, payment, membership, role and audit tables) is refused and needs its dedicated guarded tool (host_create_session etc.). Requires `reason` (>= 8 characters). Pass `dry_run: true` to validate without writing. Every call is audited.",
  inputSchema: {
    table: z
      .string()
      .min(1)
      .max(128)
      .regex(/^[a-zA-Z_][a-zA-Z0-9_]*$/, "invalid table name"),
    rows: z.array(z.record(z.string(), z.any())).min(1).max(MAX_ROWS),
    returning: z.string().default("*"),
    dry_run: z.boolean().default(false),
    reason: z.string().trim().min(8, "reason must be at least 8 characters").max(500),
    trace_id: z.string().max(128).optional().nullable(),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  handler: async (input, ctx) => {
    const g = await requireAdmin(ctx);
    if (!g.ok) return guardError(g);
    if (isProtectedStoreTable(input.table)) {
      return errorResult(STORE_CATALOG_GUARD_MESSAGE, "store_catalog_guard_required");
    }
    if (isProtectedSessionTable(input.table)) {
      return errorResult(SESSION_GUARD_MESSAGE, "session_guard_required");
    }
    if (!isGenericWritableTable(input.table)) {
      return errorResult(GENERIC_WRITE_REFUSED_MESSAGE, "table_not_writable");
    }
    const reason = (input.reason ?? "").trim();
    if (reason.length < 8) {
      return errorResult("reason must be at least 8 characters", "reason_required");
    }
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
          extra: { reason },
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
      try {
        await logAdminMutation(sb, g.userId, "admin_insert", {
          tool: "admin_insert",
          table: input.table,
          traceId: input.trace_id,
          rows: input.rows,
          rowCount: data?.length ?? 0,
          extra: { reason },
        });
      } catch (auditError: unknown) {
        return errorResult(
          `Rows were inserted, but the required audit record failed. Do not retry blindly. ${auditError instanceof Error ? auditError.message : String(auditError)}`,
          "audit_failed_after_write",
        );
      }
      return jsonResult(
        { inserted: data ?? [], count: data?.length ?? 0, trace_id: input.trace_id ?? null },
        "result",
      );
    } catch (e: unknown) {
      return errorResult(e instanceof Error ? e.message : String(e), "unexpected");
    }
  },
});
