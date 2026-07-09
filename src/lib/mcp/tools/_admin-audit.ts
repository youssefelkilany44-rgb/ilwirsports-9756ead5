/**
 * Shared audit-log helper for the god-mode admin_* MCP tools. Every mutation
 * writes one row into store_audit_log so support can retrace agent actions.
 *
 * Payload persisted in `after`:
 *   {
 *     tool: "admin_update",
 *     table: "products",
 *     trace_id: "abc-123" | null,
 *     dry_run: false,
 *     filters?: [...],
 *     patch?: {...},
 *     row_count: 3,
 *   }
 */
import type { SupabaseClient } from "@supabase/supabase-js";

export type AdminMutationMeta = {
  tool: string;
  table: string;
  traceId?: string | null;
  dryRun?: boolean;
  filters?: unknown;
  patch?: unknown;
  rows?: unknown;
  rowCount: number;
  extra?: Record<string, unknown>;
};

export async function logAdminMutation(
  sb: SupabaseClient,
  actorId: string,
  action: string,
  meta: AdminMutationMeta,
) {
  try {
    await sb.from("store_audit_log").insert({
      actor: actorId,
      action,
      entity_type: meta.table,
      after: {
        tool: meta.tool,
        table: meta.table,
        trace_id: meta.traceId ?? null,
        dry_run: !!meta.dryRun,
        filters: meta.filters ?? null,
        patch: meta.patch ?? null,
        rows: meta.rows ?? null,
        row_count: meta.rowCount,
        ...(meta.extra ?? {}),
      },
    });
  } catch {
    // audit failures must never block the mutation
  }
}
