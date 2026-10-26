import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import {
  loadSessionArticleRow,
  summarizeSessionArticleRow,
} from "@/lib/session-article/lookup.server";
import { errorResult, jsonResult, supabaseForUser } from "./_admin";
import { requireStaff } from "./_staff";

/** Participant statuses that may read a session's story article (same rule as the review link). */
const ACTIVE_PARTICIPANT_STATUSES = ["joined", "attended", "waitlist"] as const;

/** Staff roles that may read any session's article (same list as the review link). */
const ARTICLE_READ_STAFF_ROLES = ["admin", "super_admin", "moderator"] as const;

export default defineTool({
  name: "get_session_article",
  title: "Get a session's story article status",
  description:
    "Returns the automatic story article for a session: article_status (pending, live_noindex with index_reason, live_indexed, private_draft or none), the public article_url (null for a private draft), title, slug and excerpt. Available to the session host, an active participant (joined, attended or waitlist), or staff (admin, super_admin, moderator). Never returns contact details or payment references.",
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
      return errorResult("Sign in to read a session article.", "unauthenticated");
    }

    const userId = ctx.getUserId() as string;
    // The caller's own client, so RLS decides what the caller can see.
    const sb = supabaseForUser(ctx);

    const { data: session, error: sessionErr } = await sb
      .from("sessions")
      .select("id, host_id")
      .eq("id", session_id)
      .maybeSingle();
    if (sessionErr || !session) {
      return errorResult("Session not found.", "session_not_found");
    }

    const isHost = (session as { host_id?: unknown }).host_id === userId;
    const isParticipant = isHost ? false : await hasActiveParticipation(sb, session_id, userId);
    const isStaff =
      isHost || isParticipant ? false : (await requireStaff(ctx, ARTICLE_READ_STAFF_ROLES)).ok;

    if (!isHost && !isParticipant && !isStaff) {
      return errorResult(
        "Only the session host, a player in this session, or staff can read its story article.",
        "forbidden",
      );
    }

    const row = await loadSessionArticleRow(sb, session_id);
    const summary = summarizeSessionArticleRow(row);
    const pick = (value: unknown) => (typeof value === "string" && value.trim() ? value : null);

    return jsonResult({
      session_id,
      ...summary,
      index_reason: summary.index_reason ?? null,
      title: pick(row?.title),
      slug: pick(row?.slug),
      excerpt: pick(row?.excerpt),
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
