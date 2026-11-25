import { defineTool } from "@lovable.dev/mcp-js";
import { APP_ORIGIN } from "@/lib/routes";
import { buildSessionReviewMcpLinks } from "@/lib/mcp/session-review-links";
import { buildReviewWhatsAppMessage } from "@/lib/session-review/copy";
import {
  formatMytLabel,
  reviewWindowFor,
  type ReviewWindowState,
} from "@/lib/session-review/window";
import {
  loadSessionArticleRowOutcome,
  summarizeSessionArticleRow,
} from "@/lib/session-article/lookup.server";
import { supabaseForUser } from "./_admin";
import {
  sessionReadAccess,
  sessionReaderIdentity,
  sessionReadFailure,
  sessionReadInputSchema,
  sessionReadInputShape,
  sessionReviewRowSchema,
  sessionReviewLinkOutputShape,
  sessionReviewLinkResult,
} from "@/lib/mcp/session-read-contracts.server";

export default defineTool({
  name: "get_session_review_link",
  title: "Get session review deep link & share card",
  description:
    "Returns the direct review deep link (/session/<slug>/review, with an ID fallback), recap link, article readiness, pre-filled WhatsApp share text, and OG card image URL for the session host, an active participant (joined, attended or waitlist), or staff (admin, super_admin, moderator). Before the session ends it returns no link, only when reviews open; after the 14-day window it reports that reviews are closed; a cancelled session has no review link at all.",
  inputSchema: sessionReadInputShape,
  outputSchema: sessionReviewLinkOutputShape,
  annotations: {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
  handler: async (input, ctx) => {
    const parsed = sessionReadInputSchema.safeParse(input);
    if (!parsed.success) return sessionReadFailure("invalid_input");
    const { session_id } = parsed.data;
    const userId = sessionReaderIdentity(ctx);
    if (!userId) return sessionReadFailure("unauthenticated");
    try {
      // The caller's own client, so RLS decides what the caller can see.
      const sb = supabaseForUser(ctx);

      const response = await sb
        .from("sessions")
        .select("id, title, slug, host_id, end_at, status")
        .eq("id", session_id)
        .maybeSingle();

      if (response.error !== null) return sessionReadFailure("session_read_unavailable");
      if (response.data === null) return sessionReadFailure("session_not_found");
      const checked = sessionReviewRowSchema.safeParse(response.data);
      if (!checked.success || checked.data.id.toLowerCase() !== session_id.toLowerCase())
        return sessionReadFailure("session_read_unavailable");
      const session = checked.data;
      const denied = await sessionReadAccess(ctx, sb, session_id, userId, session.host_id);
      if (denied) return sessionReadFailure(denied === "forbidden" ? "session_not_found" : denied);

      const {
        data: reviewRows,
        count: verifiedReviewCount,
        error: reviewsErr,
      } = await sb
        .from("session_reviews")
        .select("id", { count: "exact", head: true })
        .eq("session_id", session_id)
        .eq("status", "visible")
        .eq("consent_public", true)
        .eq("verified_attendance", true)
        .eq("reviewer_kind", "verified");
      if (
        reviewsErr !== null ||
        reviewRows !== null ||
        !Number.isSafeInteger(verifiedReviewCount) ||
        verifiedReviewCount === null ||
        verifiedReviewCount < 0
      )
        return sessionReadFailure("review_status_unavailable");
      const outcome = await loadSessionArticleRowOutcome(sb, session_id, { integrity: "mcp" });
      if (outcome.state === "failed") return sessionReadFailure("article_read_unavailable");
      const article = summarizeSessionArticleRow(outcome.state === "found" ? outcome.row : null);

      const title = session.title.trim() || "this session";
      const slug = session.slug;
      const links = buildSessionReviewMcpLinks({
        sessionId: session_id,
        slug,
        verifiedReviewCount,
      });
      const og_image_url = `${APP_ORIGIN}/api/og/session/${session_id}`;

      // The shared window rule decides what the caller may be told. A session with no
      // end time cannot be "not open yet", so the link stays available and the review
      // RPC keeps enforcing the real window.
      const window = reviewWindowFor({
        endAt: session.end_at,
        status: session.status,
        now: new Date(),
      });
      const state: ReviewWindowState =
        window.state === "not_open" && window.opensAt === null ? "open" : window.state;
      // `opensAt === null` means the session has no usable end time, so there is no window to be
      // outside of. The link stays available, and the copy says plainly that reviews open at the end.
      const unscheduled = window.opensAt === null && window.state !== "cancelled";

      const reviewsOpenAt = window.opensAt;
      const reviewsOpenLabel = formatMytLabel(reviewsOpenAt);
      const whatsapp_text =
        state === "open"
          ? buildReviewWhatsAppMessage({ title, reviewUrl: links.review_url })
          : null;
      const whatsapp_url = whatsapp_text
        ? `https://wa.me/?text=${encodeURIComponent(whatsapp_text)}`
        : null;

      return sessionReviewLinkResult(
        {
          session_id,
          title,
          slug,
          review_status: state,
          review_url: state === "open" ? links.review_url : null,
          recap_url: links.recap_url,
          article_status: links.article_status,
          article_status_reason: links.article_status_reason,
          reviews_open_at: reviewsOpenAt,
          reviews_open_label: reviewsOpenLabel,
          whatsapp_text,
          whatsapp_url,
          message: unscheduled
            ? "Share this link with the players who were in the session. Reviews open when the session ends."
            : reviewWindowMessage(state, reviewsOpenLabel),
          og_image_url,
          article_url: article.article_url,
          session_article_status: article.article_status,
        },
        session_id,
      );
    } catch {
      return sessionReadFailure("session_read_unavailable");
    }
  },
});

/** One sentence that tells the caller the truth about this session's review window. */
function reviewWindowMessage(state: ReviewWindowState, opensLabel: string | null): string {
  switch (state) {
    case "not_open":
      return opensLabel
        ? `Reviews open on ${opensLabel}, when the session ends. There is no review link yet.`
        : "Reviews open when the session ends. There is no review link yet.";
    case "open":
      return "Reviews are open. Share the link with the players who were in the session.";
    case "closed":
      return "Reviews for this session are closed. The 14-day review window has ended.";
    case "cancelled":
      return "This session was cancelled, so there are no reviews to collect.";
  }
}
