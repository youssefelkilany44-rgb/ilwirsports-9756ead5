/**
 * admin_update — Update rows in any public table (bypasses RLS). Admin-only.
 * Requires >=1 filter, supports dry_run preview (returns matching row count).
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

const MAX_ROWS = 1000;

export default defineTool({
  name: "admin_update",
  title: "Admin: update rows",
  description:
    "Admin-only. Update rows (RLS bypassed) in an allowlisted set of tables only; every other table (store catalog, session, roster, payment, membership, role and audit tables) is refused and needs its dedicated guarded tool (host_create_session etc.). At least one filter REQUIRED. Requires `reason` (>= 8 characters). Pass `dry_run: true` to preview affected row count without writing. Every call is audited.",
  inputSchema: {
    table: z
      .string()
      .min(1)
      .max(128)
      .regex(/^[a-zA-Z_][a-zA-Z0-9_]*$/, "invalid table name"),
    patch: z
      .record(z.string(), z.any())
      .refine((p) => Object.keys(p).length > 0, "patch cannot be empty"),
    filters: z
      .array(
        z.object({
          column: z.string().min(1).max(128),
          op: z.enum(["eq", "neq", "gt", "gte", "lt", "lte", "in", "is"]),
          value: z.any(),
        }),
      )
      .min(1)
      .max(20),
    returning: z.string().default("*"),
    max_rows: z.number().int().min(1).max(MAX_ROWS).default(MAX_ROWS),
    dry_run: z.boolean().default(false),
    reason: z.string().trim().min(8, "reason must be at least 8 characters").max(500),
    trace_id: z.string().max(128).optional().nullable(),
  },
  annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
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

      // Preview count first for both dry-run and safety cap.
      let cq = sb.from(input.table).select("*", { count: "exact", head: true });
      for (const f of input.filters) {
        // @ts-expect-error dynamic filter dispatch
        cq = cq[f.op](f.column, f.value);
      }
      const { count: matchCount, error: countErr } = await cq;
      if (countErr) return errorResult(countErr.message, "preview_failed");
      if ((matchCount ?? 0) > input.max_rows) {
        return errorResult(
          `Refusing to update ${matchCount} rows — exceeds max_rows=${input.max_rows}. Narrow filters or raise max_rows (cap ${MAX_ROWS}).`,
          "row_cap_exceeded",
        );
      }
      if (input.dry_run) {
        await logAdminMutation(sb, g.userId, "admin_update.dry_run", {
          tool: "admin_update",
          table: input.table,
          traceId: input.trace_id,
          dryRun: true,
          filters: input.filters,
          patch: input.patch,
          rowCount: matchCount ?? 0,
          extra: { reason },
        });
        return jsonResult(
          { dry_run: true, would_update: matchCount ?? 0, trace_id: input.trace_id ?? null },
          "result",
        );
      }

      let q = sb.from(input.table).update(input.patch);
      for (const f of input.filters) {
        // @ts-expect-error dynamic filter dispatch
        q = q[f.op](f.column, f.value);
      }
      const { data, error } = await q.select(input.returning);
      if (error) return errorResult(error.message, "update_failed");
      try {
        await logAdminMutation(sb, g.userId, "admin_update", {
          tool: "admin_update",
          table: input.table,
          traceId: input.trace_id,
          filters: input.filters,
          patch: input.patch,
          rowCount: data?.length ?? 0,
          extra: { reason },
        });
      } catch (auditError: unknown) {
        return errorResult(
          `Rows were updated, but the required audit record failed. Do not retry blindly. ${auditError instanceof Error ? auditError.message : String(auditError)}`,
          "audit_failed_after_write",
        );
      }
      return jsonResult(
        { updated: data ?? [], count: data?.length ?? 0, trace_id: input.trace_id ?? null },
        "result",
      );
    } catch (e: unknown) {
      return errorResult(e instanceof Error ? e.message : String(e), "unexpected");
    }
  },
});
