import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requestSessionReviewNudgesForHost } from "@/lib/session-reviews.nudges.server";
import { errorResult, jsonResult, supabaseForUser } from "./_admin";

export default defineTool({
  name: "host_request_reviews",
  title: "Host: request session reviews",
  description:
    "Host-only. Sends a gentle review reminder to QR-attended players who have not reviewed. Existing notification preferences apply and each player can receive at most two reminders.",
  inputSchema: { session_id: z.string().uuid() },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: async ({ session_id }, ctx) => {
    if (!ctx.isAuthenticated()) return errorResult("Sign in to request reviews for a session you host.", "unauthenticated");
    try {
      const result = await requestSessionReviewNudgesForHost({
        sessionId: session_id,
        userId: ctx.getUserId() as string,
        supabase: supabaseForUser(ctx),
      });
      return jsonResult(result);
    } catch (error) {
      const code = (error as Error)?.message === "session_host_required"
        ? "forbidden"
        : (error as Error)?.message === "review_window_closed"
          ? "review_window_closed"
          : "nudge_request_failed";
      return errorResult(
        code === "forbidden"
          ? "Only the session host can request reviews."
          : code === "review_window_closed"
            ? "Review reminders are available only during the 14-day review window."
            : "Could not send review reminders.",
        code,
      );
    }
  },
});
