/**
 * Server-only helpers for writing admin audit log entries.
 * Use from server functions and server routes after an admin action succeeds.
 *
 * Two writer surfaces:
 *  - recordAdminAudit / recordAdminAuditWithResult — legacy shape used by
 *    Campaign Center / login audit (action + resource_type + metadata).
 *  - writeAdminAudit — Mission Control B1+B2 shape with before/after snapshots
 *    used by admin mutation fns (league.update, season.update, etc.).
 *
 * Both are best-effort: audit writes must NEVER throw or block the mutation
 * they are logging.
 */
import { supabaseAdmin } from "@/integrations/supabase/client.server";

export type AuditEntry = {
  actorId: string;
  actorEmail?: string | null;
  action: string;
  resourceType: string;
  resourceId?: string | null;
  metadata?: Record<string, unknown>;
};

export async function recordAdminAudit(entry: AuditEntry): Promise<void> {
  try {
    await recordAdminAuditWithResult(entry);
  } catch (e) {
    // Audit logging must never break the user-visible action.
    console.warn("[admin-audit] insert failed", e);
  }
}

export async function recordAdminAuditWithResult(
  entry: AuditEntry,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const { error } = await supabaseAdmin.from("admin_audit_log").insert({
    actor_id: entry.actorId,
    actor_email: entry.actorEmail ?? null,
    action: entry.action,
    resource_type: entry.resourceType,
    resource_id: entry.resourceId ?? null,
    metadata: entry.metadata ?? {},
  } as never);
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

// ─── Mission Control B1+B2 writer ────────────────────────────────────────────

export type AdminAuditWrite = {
  actorUserId: string;
  actorEmail?: string | null;
  action: string;
  targetTable: string;
  targetId?: string | null;
  before?: unknown;
  after?: unknown;
  metadata?: Record<string, unknown>;
};

/**
 * Write an audit row for an admin mutation. Best-effort: swallows all errors
 * so the caller's mutation always succeeds even if the audit insert fails.
 */
export async function writeAdminAudit(entry: AdminAuditWrite): Promise<void> {
  try {
    const { error } = await supabaseAdmin.from("admin_audit_log").insert({
      actor_id: entry.actorUserId,
      actor_email: entry.actorEmail ?? null,
      action: entry.action,
      resource_type: entry.targetTable,
      resource_id: entry.targetId ?? null,
      target_table: entry.targetTable,
      target_id: entry.targetId ?? null,
      before: (entry.before ?? null) as never,
      after: (entry.after ?? null) as never,
      metadata: entry.metadata ?? {},
    } as never);
    if (error) console.warn("[admin-audit] writeAdminAudit insert failed", error.message);
  } catch (e) {
    console.warn("[admin-audit] writeAdminAudit threw", e);
  }
}

/**
 * Convenience: fetch a single row by id from `table`, returning null on any
 * error. Used to snapshot before/after states around a mutation.
 */
export async function snapshotRow(
  table: string,
  id: string,
  columns = "*",
): Promise<Record<string, unknown> | null> {
  try {
    const { data } = await supabaseAdmin
      .from(table as never)
      .select(columns)
      .eq("id" as never, id)
      .maybeSingle();
    return (data as Record<string, unknown> | null) ?? null;
  } catch {
    return null;
  }
}
