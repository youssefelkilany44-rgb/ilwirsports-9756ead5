import { defineTool } from "@lovable.dev/mcp-js";
import {
  loadSessionArticleRowOutcome,
  summarizeSessionArticleRow,
} from "@/lib/session-article/lookup.server";
import { supabaseForUser } from "./_admin";
import {
  sessionAccessRowSchema,
  sessionArticleOutputShape,
  sessionArticleResult,
  sessionReadAccess,
  sessionReaderIdentity,
  sessionReadFailure,
  sessionReadInputSchema,
  sessionReadInputShape,
} from "@/lib/mcp/session-read-contracts.server";

export default defineTool({
  name: "get_session_article",
  title: "Get a session's story article status",
  description:
    "Returns the automatic story article for a session: article_status (pending, live_noindex with index_reason, live_indexed, private_draft or none), the public article_url (null for a private draft), title, slug and excerpt. Available to the session host, an active participant (joined, attended or waitlist), or staff (admin, super_admin, moderator). Never returns contact details or payment references.",
  inputSchema: sessionReadInputShape,
  outputSchema: sessionArticleOutputShape,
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
      // This remains the caller's client. Strict evidence never bypasses RLS.
      const sb = supabaseForUser(ctx);
      const response = await sb
        .from("sessions")
        .select("id, host_id")
        .eq("id", session_id)
        .maybeSingle();
      if (response.error !== null) return sessionReadFailure("session_read_unavailable");
      if (response.data === null) return sessionReadFailure("session_not_found");
      const session = sessionAccessRowSchema.safeParse(response.data);
      if (!session.success || session.data.id.toLowerCase() !== session_id.toLowerCase())
        return sessionReadFailure("session_read_unavailable");
      const denied = await sessionReadAccess(ctx, sb, session_id, userId, session.data.host_id);
      if (denied) return sessionReadFailure(denied);

      const outcome = await loadSessionArticleRowOutcome(sb, session_id, { integrity: "mcp" });
      if (outcome.state === "failed") return sessionReadFailure("article_read_unavailable");
      const row = outcome.state === "found" ? outcome.row : null;
      const summary = summarizeSessionArticleRow(row);
      const pick = (value: unknown) => (typeof value === "string" && value.trim() ? value : null);
      return sessionArticleResult(
        {
          session_id,
          ...summary,
          index_reason: summary.index_reason ?? null,
          title: pick(row?.title),
          slug: pick(row?.slug),
          excerpt: pick(row?.excerpt),
        },
        session_id,
      );
    } catch {
      return sessionReadFailure("session_read_unavailable");
    }
  },
});
