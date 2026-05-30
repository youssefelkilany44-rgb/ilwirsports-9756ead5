/**
 * Server-only helper for writing admin audit log entries.
 * Use from server functions and server routes after an admin action succeeds.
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
    await supabaseAdmin.from("admin_audit_log").insert({
      actor_id: entry.actorId,
      actor_email: entry.actorEmail ?? null,
      action: entry.action,
      resource_type: entry.resourceType,
      resource_id: entry.resourceId ?? null,
      metadata: entry.metadata ?? {},
    } as never);
  } catch (e) {
    // Audit logging must never break the user-visible action.
    console.warn("[admin-audit] insert failed", e);
  }
}
