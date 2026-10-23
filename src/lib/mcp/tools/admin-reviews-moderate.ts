import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { errorResult, jsonResult, supabaseForUser, supabaseServiceRole } from "./_admin";
import { maskEmail, maskPhone } from "./_mask";
import { guardStaffError, requireStaff, STAFF_ROLES } from "./_staff";

const ADMIN_ROLES = new Set(["admin", "super_admin"]);
const EMAIL_IN_TEXT = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const PHONE_IN_TEXT = /\+?\d[\d\s-]{7,}\d/g;

/** Contact details a reviewer typed into free text never leave through the moderation list. */
export function maskContactInText(text: string | null | undefined): string | null {
  if (text == null) return null;
  return text
    .replace(EMAIL_IN_TEXT, (match) => maskEmail(match) ?? "•••")
    .replace(PHONE_IN_TEXT, (match) => maskPhone(match) ?? "•••");
}

export default defineTool({
  name: "admin_reviews_moderate",
  title: "Staff: review moderation",
  description:
    "Authorized staff can list session reviews or hide/restore one. Every action requires a reason (>= 8 characters). Contact details in review text are masked, and host_id is returned only to admins. Status changes use the audited moderation RPC.",
  inputSchema: {
    action: z.enum(["list", "hide", "restore"]),
    session_id: z.string().uuid().optional(),
    review_id: z.string().uuid().optional(),
    reason: z.string().trim().min(8, "reason must be at least 8 characters").max(500),
    limit: z.number().int().min(1).max(100).default(50),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: async ({ action, session_id, review_id, reason, limit }, ctx) => {
    const guard = await requireStaff(ctx, STAFF_ROLES);
    if (!guard.ok) return guardStaffError(guard);

    const moderationReason = reason?.trim() ?? "";
    if (moderationReason.length < 8) {
      return errorResult("A reason of at least 8 characters is required.", "reason_required");
    }

    if (action === "list") {
      const sb = supabaseServiceRole();
      let query = sb
        .from("session_reviews")
        .select("id, session_id, host_id, stars, tags, review_text, status, consent_public, host_reply, created_at, moderated_at, moderation_reason")
        .order("created_at", { ascending: false })
        .limit(limit);
      if (session_id) query = query.eq("session_id", session_id);
      const { data, error } = await query;
      if (error) return errorResult("Could not load reviews for moderation", "reviews_read_failed");
      const isAdmin = ADMIN_ROLES.has(guard.role);
      const reviews = (data ?? []).map((row: Record<string, unknown>) => {
        const { host_id: hostId, ...rest } = row;
        return {
          ...rest,
          review_text: maskContactInText(typeof rest.review_text === "string" ? rest.review_text : null),
          ...(isAdmin ? { host_id: hostId } : {}),
        };
      });
      return jsonResult({ reviews });
    }

    if (!review_id) return errorResult("Provide a review_id for moderation.", "invalid_input");

    const status = action === "hide" ? "hidden" : "visible";
    const { error } = await supabaseForUser(ctx).rpc("moderate_session_review", {
      _review_id: review_id,
      _status: status,
      _reason: moderationReason,
    });
    if (error) return errorResult("Review moderation failed.", "moderation_failed");
    return jsonResult({ moderated: true, review_id, status });
  },
});
