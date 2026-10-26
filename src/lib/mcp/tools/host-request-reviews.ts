import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requestSessionReviewNudgesForHost } from "@/lib/session-reviews.nudges.server";
import { buildSessionReviewMcpLinks } from "@/lib/mcp/session-review-links";
import { getSessionArticleSummary } from "@/lib/session-article/lookup.server";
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
      const userId = ctx.getUserId() as string;
      const supabase = supabaseForUser(ctx);
      const { data: session, error: sessionError } = await supabase
        .from("sessions")
        .select("id,slug,host_id")
        .eq("id", session_id)
        .maybeSingle();
      if (sessionError) {
        return errorResult("Could not load the session review links.", "session_lookup_failed");
      }
      if (!session || session.host_id !== userId) {
        return errorResult("Only the session host can request reviews.", "forbidden");
      }

      const { count: verifiedReviewCount, error: reviewsError } = await supabase
        .from("session_reviews")
        .select("id", { count: "exact", head: true })
        .eq("session_id", session_id)
        .eq("status", "visible")
        .eq("consent_public", true)
        .eq("verified_attendance", true)
        .eq("reviewer_kind", "verified");
      if (reviewsError) {
        return errorResult("Could not load the session's public review status.", "review_status_unavailable");
      }

      const links = buildSessionReviewMcpLinks({
        sessionId: session_id,
        slug: typeof session.slug === "string" ? session.slug : null,
        verifiedReviewCount: verifiedReviewCount ?? 0,
      });
      const result = await requestSessionReviewNudgesForHost({
        sessionId: session_id,
        userId,
        supabase,
      });
      // Spec 023 FR-024: the session story article. Fails soft to "none"; never throws.
      const article = await getSessionArticleSummary(supabase, session_id);
      return jsonResult({
        ...result,
        ...links,
        article_url: article.article_url,
        session_article_status: article.article_status,
      });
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
