import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { APP_ORIGIN } from "@/lib/routes";
import { buildSessionReviewMcpLinks } from "@/lib/mcp/session-review-links";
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
    "Returns the direct review deep link (/session/<slug>/review, with an ID fallback), recap link, article readiness, pre-filled WhatsApp share text, and OG card image URL for the session host, an active participant (joined, attended or waitlist), or staff (admin, super_admin, moderator).",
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
      .select("id, title, slug, host_id")
      .eq("id", session_id)
      .maybeSingle();

    if (sessionErr || !session) {
      return errorResult(NOT_FOUND_OR_FORBIDDEN.message, NOT_FOUND_OR_FORBIDDEN.code);
    }

    const isHost = (session as { host_id?: unknown }).host_id === userId;
    const isParticipant = isHost ? false : await hasActiveParticipation(sb, session_id, userId);
    const isStaff = isHost || isParticipant ? false : (await requireStaff(ctx, REVIEW_LINK_STAFF_ROLES)).ok;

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
      return errorResult("Could not load the session's public review status.", "review_status_unavailable");
    }

    // Spec 023 FR-024: the session story article. Fails soft to "none"; never throws.
    const article = await getSessionArticleSummary(sb, session_id);

    const title = String((session as { title?: unknown }).title ?? "this session").trim() || "this session";
    const slug = (session as { slug?: unknown }).slug ?? null;
    const links = buildSessionReviewMcpLinks({
      sessionId: session_id,
      slug: typeof slug === "string" ? slug : null,
      verifiedReviewCount: verifiedReviewCount ?? 0,
    });
    const { review_url } = links;
    const og_image_url = `${APP_ORIGIN}/api/og/session/${session_id}`;
    const whatsapp_text = `Thanks for playing ${title}! Share your honest session review: ${review_url}`;
    const whatsapp_url = `https://wa.me/?text=${encodeURIComponent(whatsapp_text)}`;

    return jsonResult({
      session_id,
      title,
      slug,
      ...links,
      whatsapp_text,
      whatsapp_url,
      og_image_url,
      article_url: article.article_url,
      session_article_status: article.article_status,
    });
  },
});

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
