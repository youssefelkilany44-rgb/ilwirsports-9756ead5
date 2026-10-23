import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { errorResult, jsonResult, supabaseForUser } from "./_admin";
import { guardStaffError, requireStaff, STAFF_ROLES } from "./_staff";

export default defineTool({
  name: "admin_article_comments_moderate",
  title: "Staff: moderate article comments",
  description:
    "Authorized staff can hide or restore an article comment with a reason. The database moderation authority records the audit entry.",
  inputSchema: {
    action: z.enum(["hide", "restore"]),
    comment_id: z.string().uuid(),
    reason: z.string().min(1).max(500),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: async ({ action, comment_id, reason }, ctx) => {
    const guard = await requireStaff(ctx, STAFF_ROLES);
    if (!guard.ok) return guardStaffError(guard);
    const normalizedReason = reason.trim();
    if (!normalizedReason) return errorResult("A moderation reason is required.", "reason_required");

    const status = action === "hide" ? "hidden" : "visible";
    const { error } = await supabaseForUser(ctx).rpc("moderate_article_comment", {
      _comment_id: comment_id,
      _status: status,
      _reason: normalizedReason,
    });
    if (error) return errorResult("Article comment moderation failed.", "moderation_failed");
    return jsonResult({ moderated: true, comment_id, status });
  },
});
