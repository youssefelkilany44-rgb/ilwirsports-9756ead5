/**
 * admin_delete — Delete rows in any public table (bypasses RLS). Admin-only.
 * Requires ≥1 filter, explicit `confirm: true` (unless dry_run), and enforces
 * a max_rows cap using a pre-count so admins can't nuke a table by mistake.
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
  name: "admin_delete",
  title: "Admin: delete rows",
  description:
    "Admin-only. Delete rows (RLS bypassed) in an allowlisted set of tables only; every other table (store catalog, session, roster, payment, membership, role and audit tables) is refused and needs its dedicated guarded tool (host_create_session etc.). Requires at least one filter and `reason` (>= 8 characters). `dry_run: true` previews without deleting; a real delete requires `confirm: true`. Every call is audited.",
  inputSchema: {
    table: z
      .string()
      .min(1)
      .max(128)
      .regex(/^[a-zA-Z_][a-zA-Z0-9_]*$/, "invalid table name"),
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
    confirm: z.boolean().default(false),
    dry_run: z.boolean().default(false),
    max_rows: z.number().int().min(1).max(MAX_ROWS).default(MAX_ROWS),
    returning: z.string().default("id"),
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

      let cq = sb.from(input.table).select("*", { count: "exact", head: true });
      for (const f of input.filters) {
        // @ts-expect-error dynamic filter dispatch
        cq = cq[f.op](f.column, f.value);
      }
      const { count: matchCount, error: countErr } = await cq;
      if (countErr) return errorResult(countErr.message, "preview_failed");
      if ((matchCount ?? 0) > input.max_rows) {
        return errorResult(
          `Refusing to delete ${matchCount} rows — exceeds max_rows=${input.max_rows} (cap ${MAX_ROWS}). Narrow filters.`,
          "row_cap_exceeded",
        );
      }
      if (input.dry_run) {
        await logAdminMutation(sb, g.userId, "admin_delete.dry_run", {
          tool: "admin_delete",
          table: input.table,
          traceId: input.trace_id,
          dryRun: true,
          filters: input.filters,
          rowCount: matchCount ?? 0,
          extra: { reason },
        });
        return jsonResult(
          { dry_run: true, would_delete: matchCount ?? 0, trace_id: input.trace_id ?? null },
          "result",
        );
      }
      if (!input.confirm) {
        return errorResult(
          "Delete refused: pass `confirm: true` (or use `dry_run: true` to preview).",
          "confirm_required",
        );
      }

      let q = sb.from(input.table).delete();
      for (const f of input.filters) {
        // @ts-expect-error dynamic filter dispatch
        q = q[f.op](f.column, f.value);
      }
      const { data, error } = await q.select(input.returning);
      if (error) return errorResult(error.message, "delete_failed");
      try {
        await logAdminMutation(sb, g.userId, "admin_delete", {
          tool: "admin_delete",
          table: input.table,
          traceId: input.trace_id,
          filters: input.filters,
          rowCount: data?.length ?? 0,
          extra: { reason },
        });
      } catch (auditError: unknown) {
        return errorResult(
          `Rows were deleted, but the required audit record failed. Do not retry blindly. ${auditError instanceof Error ? auditError.message : String(auditError)}`,
          "audit_failed_after_write",
        );
      }
      return jsonResult(
        { deleted: data ?? [], count: data?.length ?? 0, trace_id: input.trace_id ?? null },
        "result",
      );
    } catch (e: unknown) {
      return errorResult(e instanceof Error ? e.message : String(e), "unexpected");
    }
  },
});
