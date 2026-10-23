import { defineTool } from "@lovable.dev/mcp-js";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { errorResult, jsonResult, supabaseServiceRole } from "./_admin";
import { logAdminMutation } from "./_admin-audit";
import { requestMatchesStaffContext } from "./_admin-pulse";
import { guardStaffError, requireStaff, STAFF_ROLES } from "./_staff";
import {
  fingerprintConfirmState,
  issueConfirmToken,
  redeemConfirmTokens,
} from "./_confirm-token";
import { hostCancelSession } from "@/lib/session-host-ops.server";

const TOOL_NAME = "admin_session_action";
const HOST_NOTE_MAX = 280;
const REFUND_EVENT_ACTION = "session_cancelled_refund";

type ImpactRow = { id: string; amount_cents: number | null; payment_id?: string };

/**
 * Impact of cancelling through the real host cancel path: joined players, approved
 * payments, and the refund total that will be recorded as owed (not moved).
 * Payments that already carry a session_cancelled_refund event are excluded, exactly as
 * the host path does, so the preview matches what the write will record.
 */
async function loadCancelImpact(sessionId: string) {
  const sb = supabaseServiceRole();
  const { data: session, error: sessionErr } = await sb
    .from("sessions")
    .select("id, title, status, fee_cents")
    .eq("id", sessionId)
    .maybeSingle();
  if (sessionErr) throw new Error("Could not read the session.");
  if (!session) throw new Error("Session not found");
  const row = session as { id: string; title: string | null; status: string; fee_cents: number | null };

  const { data: parts } = await sb
    .from("session_participants")
    .select("id, status")
    .eq("session_id", sessionId);
  const joinedCount = ((parts ?? []) as Array<{ status: string }>).filter((p) => p.status === "joined").length;

  const { data: paid } = await sb
    .from("participant_payments")
    .select("id, amount_cents")
    .eq("session_id", sessionId)
    .eq("status", "approved");
  let approved = ((paid ?? []) as ImpactRow[]).map((r) => ({ payment_id: r.id, amount_cents: r.amount_cents ?? 0 }));

  if (approved.length) {
    const { data: existing } = await sb
      .from("payment_refund_events")
      .select("payment_id")
      .in("payment_id", approved.map((r) => r.payment_id))
      .eq("action", REFUND_EVENT_ACTION);
    const done = new Set(((existing ?? []) as Array<{ payment_id: string }>).map((r) => r.payment_id));
    approved = approved.filter((r) => !done.has(r.payment_id));
  }

  return {
    session_id: row.id,
    title: row.title ?? "Session",
    status: row.status,
    paid_session: (row.fee_cents ?? 0) > 0,
    joined_count: joinedCount,
    paid_count: approved.length,
    refund_total_cents: approved.reduce((sum, r) => sum + r.amount_cents, 0),
    refund_effect:
      "Each approved player payment is recorded as a refund owed (payment_refund_events). This tool does not move money; refunds settle through the admin refund funnel.",
  };
}

export default defineTool({
  name: TOOL_NAME,
  title: "ILWIR Staff: session action (preview & confirm)",
  description:
    "Two-step preview and confirm staff session cancellation. Runs the same cancel path as the host's cancel button (hostCancelSession): status becomes cancelled, chat is locked, joined players are notified, and for paid sessions each approved payment is recorded as a refund OWED (not paid out). The preview shows joined players, paid players and the refund total. Requires staff role (the cancel path also requires the session host or an ILWIR admin). Tokens are bound to the calling staff member, expire after 15 minutes and are single-use. Writes an audit entry.",
  inputSchema: {
    action: z.enum(["cancel"]).default("cancel").describe("Session action to perform ('cancel')."),
    session_id: z.string().uuid().describe("Target session UUID."),
    reason: z.string().trim().min(8).max(500).describe("Audit and participant notification reason (8-500 chars)."),
    confirm_token: z
      .string()
      .max(512)
      .optional()
      .describe("Confirmation token returned by a prior preview call for the exact same parameters."),
  },
  annotations: {
    readOnlyHint: false,
    destructiveHint: true,
    idempotentHint: false,
    openWorldHint: false,
  },
  handler: async (input, ctx) => {
    if (!requestMatchesStaffContext(ctx)) {
      return errorResult(
        "The authenticated MCP identity does not match the active request.",
        "auth_context_mismatch",
      );
    }
    const guard = await requireStaff(ctx, STAFF_ROLES);
    if ("error" in guard) return guardStaffError(guard);

    const statePayload = {
      action: input.action,
      session_id: input.session_id,
      reason: input.reason,
    };
    const fingerprint = fingerprintConfirmState(statePayload);

    if (!input.confirm_token) {
      let impact: Record<string, unknown>;
      try {
        impact = await loadCancelImpact(input.session_id);
      } catch (err: any) {
        const msg = err?.message || "Session not found or preview unavailable.";
        return errorResult(msg, /not found/i.test(msg) ? "not_found" : "invalid_input");
      }

      const confirm_token = issueConfirmToken({
        actorId: guard.userId,
        tool: TOOL_NAME,
        target: input.session_id,
        fingerprint,
      });

      return jsonResult({
        mode: "preview",
        action: input.action,
        session_id: input.session_id,
        reason: input.reason,
        preview: impact,
        confirm_token,
        next_action:
          "Re-call admin_session_action with the same session_id, action, reason, and confirm_token to execute the cancellation.",
      });
    }

    const sb = supabaseServiceRole();
    const redeemed = await redeemConfirmTokens(sb, {
      actorId: guard.userId,
      tool: TOOL_NAME,
      entries: [{ token: input.confirm_token, target: input.session_id, fingerprint }],
    });
    if (!redeemed.ok) {
      return errorResult(
        `Session cancellation refused (${redeemed.code}). Request a fresh preview before confirming.`,
        redeemed.code,
      );
    }

    const cancelled = await hostCancelSession(ctx, {
      session_id: input.session_id,
      reason: "other",
      note: input.reason.slice(0, HOST_NOTE_MAX),
      confirm: true,
    });
    if (!cancelled.ok) {
      return errorResult(cancelled.message, cancelled.code);
    }

    const traceId = randomUUID();
    // The cancel has succeeded from here on; an audit failure must not be reported as failure.
    let auditFailed = false;
    try {
      await logAdminMutation(sb, guard.userId, "session.cancel", {
        tool: TOOL_NAME,
        table: "sessions",
        traceId,
        rowCount: 1,
        extra: {
          session_id: input.session_id,
          reason: input.reason,
        },
      });
    } catch {
      auditFailed = true;
    }

    return jsonResult({
      ok: true,
      mode: "confirmed",
      action: input.action,
      session_id: input.session_id,
      reason: input.reason,
      trace_id: traceId,
      audit_failed: auditFailed,
      result: { session_id: input.session_id, cancelled: true },
    });
  },
});
