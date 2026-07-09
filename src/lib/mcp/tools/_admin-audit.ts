/**
 * Shared audit-log helper for the god-mode admin_* MCP tools. Every mutation
 * writes one row into store_audit_log so support can retrace agent actions.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

export async function logAdminMutation(
  sb: SupabaseClient,
  actorId: string,
  action: string,
  entity: string,
  after: Record<string, unknown>,
) {
  try {
    await sb.from("store_audit_log").insert({
      actor: actorId,
      action,
      entity_type: entity,
      after,
    });
  } catch {
    // audit failures must never block the mutation
  }
}
