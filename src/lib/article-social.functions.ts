import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/**
 * T145 — article social: reactions and comments.
 *
 * The database already owns the rules (`react_to_article`,
 * `submit_article_comment`, `remove_article_reaction`), including the
 * per-hour rate limit and the text safety check. This module is the app-side
 * path to them, plus the copy that turns their refusal codes into sentences.
 *
 * The tables live in a migration that has not been applied, so they are read
 * through an untyped client — the same thing the MCP tools do.
 */

/** The RPC's own codes, in sentences. */
export function articleCommentRefusalMessage(code: string): string {
  switch (code) {
    case "authentication_required":
      return "Sign in to join the conversation.";
    case "comment_rate_limited":
      return "You have reached the comment limit for this hour. Try again shortly.";
    case "published_article_required":
      return "This article is not open for comments right now.";
    case "comment_text_not_allowed":
      return "That comment is not allowed. Please keep it about the article.";
    case "article_not_found":
      return "That article could not be found.";
    default:
      return "That comment could not be posted. Please try again.";
  }
}

/** The reaction button's label, including the count when there is one. */
export function articleReactionLabel(count: number): string {
  if (!count) return "Like this article";
  return `Like this article (${count})`;
}

const articleInput = z.object({ article_id: z.string().uuid() }).strict();

/**
 * The public social state for an article: the reaction count, whether the
 * viewer has reacted, and the visible comments.
 */
export const getArticleSocial = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => articleInput.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const [reactions, comments, mine] = await Promise.all([
      (supabaseAdmin as any)
        .from("article_reactions")
        .select("user_id", { count: "exact" })
        .eq("article_id", data.article_id),
      (supabaseAdmin as any)
        .from("article_comments")
        .select("id, body, created_at, author_id")
        .eq("article_id", data.article_id)
        .eq("status", "visible")
        .order("created_at", { ascending: false })
        .limit(50),
      userId
        ? (supabaseAdmin as any)
            .from("article_reactions")
            .select("user_id")
            .eq("article_id", data.article_id)
            .eq("user_id", userId)
            .maybeSingle()
        : Promise.resolve({ data: null }),
    ]);

    return {
      count: reactions.count ?? 0,
      reacted: Boolean(mine?.data),
      comments: (comments.data ?? []) as Array<{
        id: string;
        body: string;
        created_at: string;
        author_id: string;
      }>,
    };
  });

/** Add or remove the viewer's reaction. Returns the new state. */
export const toggleArticleReaction = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => articleInput.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    if (!userId) throw new Error("authentication_required");

    const { data: mine } = await supabase
      .rpc("react_to_article", { _article_id: data.article_id })
      .throwOnError();
    if (mine === false) {
      await supabase.rpc("remove_article_reaction", { _article_id: data.article_id }).throwOnError();
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { count } = await (supabaseAdmin as any)
      .from("article_reactions")
      .select("user_id", { count: "exact" })
      .eq("article_id", data.article_id);

    return { reacted: mine !== false, count: count ?? 0 };
  });

const commentInput = z
  .object({ article_id: z.string().uuid(), body: z.string().min(1).max(2000) })
  .strict();

/** Post a comment. The rate limit and the text check live in the RPC. */
export const submitArticleComment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => commentInput.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    if (!userId) throw new Error("authentication_required");

    const { error } = await supabase.rpc("submit_article_comment", {
      _article_id: data.article_id,
      _body: data.body,
    });
    if (error) throw new Error(error.message);
    return { ok: true as const };
  });
