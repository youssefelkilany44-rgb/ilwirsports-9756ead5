import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requestSessionReviewNudgesForHost } from "@/lib/session-reviews.nudges.server";
import { buildSessionReviewMcpLinks } from "@/lib/mcp/session-review-links";
import { buildReviewWhatsAppMessage } from "@/lib/session-review/copy";
import {
  formatMytLabel,
  reviewWindowFor,
  type ReviewWindowState,
} from "@/lib/session-review/window";
import { getSessionArticleSummary } from "@/lib/session-article/lookup.server";
import { errorResult, jsonResult, supabaseForUser } from "./_admin";

export default defineTool({
  name: "host_request_reviews",
  title: "Host: request session reviews",
  description:
    "Host-only. Sends one gentle review reminder to players who were in the session and have not reviewed: joined players and QR-attended players. Existing notification preferences apply and each player receives at most one reminder. Before the session ends it returns when reviews open and sends nothing; after the 14-day window it reports that reviews are closed and sends nothing.",
  inputSchema: { session_id: z.string().uuid() },
  annotations: {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
  handler: async ({ session_id }, ctx) => {
    if (!ctx.isAuthenticated())
      return errorResult("Sign in to request reviews for a session you host.", "unauthenticated");
    try {
      const userId = ctx.getUserId() as string;
      const supabase = supabaseForUser(ctx);
      const { data: session, error: sessionError } = await supabase
        .from("sessions")
        .select("id,title,slug,host_id,end_at,status")
        .eq("id", session_id)
        .maybeSingle();
      if (sessionError) {
        return errorResult("Could not load the session review links.", "session_lookup_failed");
      }
      if (!session || session.host_id !== userId) {
        return errorResult("Only the session host can request reviews.", "forbidden");
      }

      const title = String((session as { title?: unknown }).title ?? "").trim() || "this session";
      const endAt =
        typeof (session as { end_at?: unknown }).end_at === "string"
          ? (session as { end_at: string }).end_at
          : null;
      const status =
        typeof (session as { status?: unknown }).status === "string"
          ? (session as { status: string }).status
          : null;
      // The shared window rule, so this tool and get_session_review_link cannot disagree.
      // A session with no end time has no window to be "not open" in, so it stays open here
      // and the review RPC keeps enforcing the real rule.
      const window = reviewWindowFor({ endAt, status, now: new Date() });
      const state: ReviewWindowState =
        window.state === "not_open" && window.opensAt === null ? "open" : window.state;
      const reviewsOpenLabel = formatMytLabel(window.opensAt);

      // Nothing is sent outside the review window: no push, no bell, no email.
      if (state === "not_open") {
        return jsonResult({
          ok: false,
          reason: "reviews_not_open_yet",
          session_id,
          title,
          review_status: state,
          review_url: null,
          whatsapp_text: null,
          reviews_open_at: window.opensAt,
          reviews_open_label: reviewsOpenLabel,
          message: reviewsOpenLabel
            ? `Reviews for ${title} open on ${reviewsOpenLabel}, when the session ends. The review link will be available then, and no reminder is sent until it is.`
            : `Reviews for ${title} open when the session ends. The review link will be available then, and no reminder is sent until it is.`,
        });
      }
      if (state === "cancelled") {
        return errorResult(
          "This session was cancelled, so there are no reviews to collect.",
          "review_unavailable",
        );
      }
      if (state === "closed") {
        return errorResult(
          "Reviews for this session are closed. The 14-day review window has ended.",
          "review_window_closed",
        );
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
        return errorResult(
          "Could not load the session's public review status.",
          "review_status_unavailable",
        );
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
      const whatsapp_text = buildReviewWhatsAppMessage({ title, reviewUrl: links.review_url });
      return jsonResult({
        ...result,
        session_id,
        title,
        review_status: state,
        review_url: links.review_url,
        recap_url: links.recap_url,
        article_status: links.article_status,
        article_status_reason: links.article_status_reason,
        reviews_open_at: window.opensAt,
        reviews_open_label: reviewsOpenLabel,
        whatsapp_text,
        whatsapp_url: `https://wa.me/?text=${encodeURIComponent(whatsapp_text)}`,
        message:
          "Reminder sent. Share the review link for honest feedback. A joined non-host player's review confirms community attendance (+40 XP) and earns 10 review XP; this is not QR verification.",
        article_url: article.article_url,
        session_article_status: article.article_status,
      });
    } catch (error) {
      const code =
        (error as Error)?.message === "session_host_required"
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
