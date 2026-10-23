import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { errorResult, jsonResult, supabaseForUser } from "./_admin";

const REVIEW_COLUMNS = "id, session_id, stars, tags, review_text, host_reply, created_at";

export default defineTool({
  name: "get_session_reviews",
  title: "Get public session reviews",
  description:
    "Returns only visible reviews that the reviewer consented to publish. Reviewer identity and private moderation fields are never included.",
  inputSchema: {
    session_id: z.string().uuid(),
    limit: z.number().int().min(1).max(100).default(20),
  },
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: async ({ session_id, limit }, ctx) => {
    // Public read under RLS as the calling user (Phase C: no service role for public data).
    const sb = supabaseForUser(ctx);
    const { data, error } = await sb
      .from("session_reviews")
      .select(REVIEW_COLUMNS)
      .eq("session_id", session_id)
      .eq("status", "visible")
      .eq("consent_public", true)
      .order("created_at", { ascending: false })
      .limit(limit);

    if (error) return errorResult("Could not load public reviews", "reviews_read_failed");
    const reviews = (data ?? []).map((review) => ({
      id: review.id,
      session_id: review.session_id,
      stars: review.stars,
      tags: review.tags,
      review_text: review.review_text,
      host_reply: review.host_reply,
      created_at: review.created_at,
    }));
    return jsonResult({ session_id, reviews });
  },
});
