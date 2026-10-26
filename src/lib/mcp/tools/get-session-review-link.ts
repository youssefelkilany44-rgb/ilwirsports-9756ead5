import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { APP_ORIGIN } from "@/lib/routes";
import { buildSessionReviewMcpLinks } from "@/lib/mcp/session-review-links";
import { buildReviewWhatsAppMessage } from "@/lib/session-review/copy";
import {
  formatMytLabel,
  reviewWindowFor,
  type ReviewWindowState,
} from "@/lib/session-review/window";
import { getSessionArticleSummary } from "@/lib/session-article/lookup.server";
import { errorResult, jsonResult, supabaseForUser } from "./_admin";
import { requireStaff } from "./_staff";

/** Participant statuses that may ask for the review link of a session they were in. */
const ACTIVE_PARTICIPANT_STATUSES = ["joined", "attended", "waitlist"] as const;

/** Staff roles that may ask for any session's review link. */
const REVIEW_LINK_STAFF_ROLES = ["admin", "super_admin", "moderator"] as const;

/** One message for "no such session" and "not allowed", so the tool does not reveal which sessions exist. */
const NOT_FOUND_OR_FORBIDDEN = {
  code: "session_not_found",
  message: "Session not found, or this account cannot open its review link.",
} as const;

export default defineTool({
  name: "get_session_review_link",
  title: "Get session review deep link & share card",
  description:
    "Returns the direct review deep link (/session/<slug>/review, with an ID fallback), recap link, article readiness, pre-filled WhatsApp share text, and OG card image URL for the session host, an active participant (joined, attended or waitlist), or staff (admin, super_admin, moderator). Before the session ends it returns no link, only when reviews open; after the 14-day window it reports that reviews are closed; a cancelled session has no review link at all.",
  inputSchema: {
    session_id: z.string().uuid(),
  },
  annotations: {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
  handler: async ({ session_id }, ctx) => {
    if (!ctx.isAuthenticated()) {
      return errorResult("Sign in to generate a session review link.", "unauthenticated");
    }

    const userId = ctx.getUserId() as string;
    // The caller's own client, so RLS decides what the caller can see.
    const sb = supabaseForUser(ctx);

    const { data: session, error: sessionErr } = await sb
      .from("sessions")
      .select("id, title, slug, host_id, end_at, status")
      .eq("id", session_id)
      .maybeSingle();

    if (sessionErr || !session) {
      return errorResult(NOT_FOUND_OR_FORBIDDEN.message, NOT_FOUND_OR_FORBIDDEN.code);
    }

    const isHost = (session as { host_id?: unknown }).host_id === userId;
    const isParticipant = isHost ? false : await hasActiveParticipation(sb, session_id, userId);
    const isStaff =
      isHost || isParticipant ? false : (await requireStaff(ctx, REVIEW_LINK_STAFF_ROLES)).ok;

    if (!isHost && !isParticipant && !isStaff) {
      return errorResult(NOT_FOUND_OR_FORBIDDEN.message, NOT_FOUND_OR_FORBIDDEN.code);
    }

    const { count: verifiedReviewCount, error: reviewsErr } = await sb
      .from("session_reviews")
      .select("id", { count: "exact", head: true })
      .eq("session_id", session_id)
      .eq("status", "visible")
      .eq("consent_public", true)
      .eq("verified_attendance", true)
      .eq("reviewer_kind", "verified");
    if (reviewsErr) {
      return errorResult(
        "Could not load the session's public review status.",
        "review_status_unavailable",
      );
    }

    // Spec 023 FR-024: the session story article. Fails soft to "none"; never throws.
    const article = await getSessionArticleSummary(sb, session_id);

    const title =
      String((session as { title?: unknown }).title ?? "this session").trim() || "this session";
    const slug = (session as { slug?: unknown }).slug ?? null;
    const links = buildSessionReviewMcpLinks({
      sessionId: session_id,
      slug: typeof slug === "string" ? slug : null,
      verifiedReviewCount: verifiedReviewCount ?? 0,
    });
    const og_image_url = `${APP_ORIGIN}/api/og/session/${session_id}`;

    // The shared window rule decides what the caller may be told. A session with no
    // end time cannot be "not open yet", so the link stays available and the review
    // RPC keeps enforcing the real window.
    const window = reviewWindowFor({
      endAt:
        typeof (session as { end_at?: unknown }).end_at === "string"
          ? (session as { end_at: string }).end_at
          : null,
      status:
        typeof (session as { status?: unknown }).status === "string"
          ? (session as { status: string }).status
          : null,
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
      state === "open" ? buildReviewWhatsAppMessage({ title, reviewUrl: links.review_url }) : null;
    const whatsapp_url = whatsapp_text
      ? `https://wa.me/?text=${encodeURIComponent(whatsapp_text)}`
      : null;

    return jsonResult({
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
    });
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

async function hasActiveParticipation(
  sb: ReturnType<typeof supabaseForUser>,
  sessionId: string,
  userId: string,
): Promise<boolean> {
  const { data, error } = await sb
    .from("session_participants")
    .select("user_id, status")
    .eq("session_id", sessionId)
    .eq("user_id", userId)
    .in("status", [...ACTIVE_PARTICIPANT_STATUSES])
    .maybeSingle();
  if (error) return false;
  return Boolean(data);
}
