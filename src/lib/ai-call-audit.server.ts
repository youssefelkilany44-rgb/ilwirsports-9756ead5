/**
 * Server-only audit helper for AI Confirm Calls.
 * Writes to admin_audit_log so admins can see who triggered calls and what
 * each Bland webhook outcome was.
 *
 * actor_id is NOT NULL on admin_audit_log; pass the host's id for webhook
 * outcomes (call placed on host's behalf).
 */
export async function logAiCallAudit(args: {
  actorId: string;
  sessionId: string;
  action:
    | "ai_call.trigger.manual"
    | "ai_call.trigger.auto"
    | "ai_call.placed"
    | "ai_call.skipped"
    | "ai_call.webhook"
    | "ai_call.toggle";
  metadata: Record<string, unknown>;
  resourceId?: string | null;
}) {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin.from("admin_audit_log").insert({
      actor_id: args.actorId,
      action: args.action,
      resource_type: "session_call_attempt",
      resource_id: args.resourceId ?? args.sessionId,
      metadata: { session_id: args.sessionId, ...args.metadata },
    } as any);
  } catch {
    /* best-effort — never block call flow on audit failure */
  }
}
