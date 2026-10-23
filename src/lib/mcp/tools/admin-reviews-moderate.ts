import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { errorResult, jsonResult, supabaseForUser, supabaseServiceRole } from "./_admin";
import { guardStaffError, requireStaff, STAFF_ROLES } from "./_staff";

export default defineTool({
  name: "admin_reviews_moderate",
  title: "Staff: review moderation",
  description:
    "Authorized staff can list session reviews or hide/restore one with a reason. Status changes use the audited moderation RPC.",
  inputSchema: {
    action: z.enum(["list", "hide", "restore"]),
    session_id: z.string().uuid().optional(),
    review_id: z.string().uuid().optional(),
    reason: z.string().max(500).optional(),
    limit: z.number().int().min(1).max(100).default(50),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: async ({ action, session_id, review_id, reason, limit }, ctx) => {
    const guard = await requireStaff(ctx, STAFF_ROLES);
    if (!guard.ok) return guardStaffError(guard);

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
      return jsonResult({ reviews: data ?? [] });
    }

    if (!review_id) return errorResult("Provide a review_id for moderation.", "invalid_input");
    const moderationReason = reason?.trim();
    if (!moderationReason) return errorResult("A moderation reason is required.", "reason_required");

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
