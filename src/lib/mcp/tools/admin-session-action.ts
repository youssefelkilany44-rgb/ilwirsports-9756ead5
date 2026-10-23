import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { errorResult, jsonResult, supabaseServiceRole } from "./_admin";
import { logAdminMutation } from "./_admin-audit";
import { guardStaffError, requireStaff, STAFF_ROLES } from "./_staff";
import {
  fingerprintPublishState,
  issuePublishConfirmToken,
  verifyPublishConfirmToken,
} from "./_store-publish-confirm";
import { cancelStaffSession, previewCancelStaffSession } from "@/lib/staff-surfaces.functions";

export default defineTool({
  name: "admin_session_action",
  title: "ILWIR Staff: session action (preview & confirm)",
  description:
    "Two-step preview and confirm staff session cancellation. Calling without confirm_token returns a cancellation impact preview and a short-lived confirm_token; calling with confirm_token cancels the session, triggers refunds/notifications via cancelStaffSession, and records an audit entry.",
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
    const guard = await requireStaff(ctx, STAFF_ROLES);
    if ("error" in guard) return guardStaffError(guard);

    const statePayload = {
      action: input.action,
      session_id: input.session_id,
      reason: input.reason,
    };
    const fingerprint = fingerprintPublishState(statePayload);

    if (!input.confirm_token) {
      let impact: Record<string, unknown> = { sessionId: input.session_id };
      try {
        const previewData = await previewCancelStaffSession({
          data: { sessionId: input.session_id },
        });
        if (previewData && typeof previewData === "object") {
          impact = previewData as Record<string, unknown>;
        }
      } catch (err: any) {
        const msg = err?.message || "Session not found or preview unavailable.";
        if (/not found/i.test(msg)) {
          return errorResult(msg, "not_found");
        }
        return errorResult(msg, "invalid_input");
      }

      const confirm_token = issuePublishConfirmToken({
        productId: input.session_id,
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

    const verified = verifyPublishConfirmToken({
      token: input.confirm_token,
      productId: input.session_id,
      fingerprint,
    });
    if (!verified.ok) {
      return errorResult(
        `Session cancellation refused (${verified.code}). Request a fresh preview before confirming.`,
        verified.code,
      );
    }

    try {
      const result = await cancelStaffSession({
        data: {
          sessionId: input.session_id,
          reason: input.reason,
        },
      });

      const sb = supabaseServiceRole();
      await logAdminMutation(sb, guard.userId, "session.cancel", {
        tool: "admin_session_action",
        table: "sessions",
        rowCount: 1,
        extra: {
          session_id: input.session_id,
          reason: input.reason,
          already_cancelled: Boolean((result as any)?.alreadyCancelled),
          cancelled_bookings: (result as any)?.cancelledBookings ?? 0,
          refunded_count: (result as any)?.refundedCount ?? 0,
        },
      });

      return jsonResult({
        ok: true,
        mode: "confirmed",
        action: input.action,
        session_id: input.session_id,
        reason: input.reason,
        result,
      });
    } catch (err: any) {
      const msg = err?.message || "Could not cancel session.";
      if (/not found/i.test(msg)) {
        return errorResult(msg, "not_found");
      }
      return errorResult(msg, "invalid_input");
    }
  },
});
