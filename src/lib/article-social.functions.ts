import { createServerFn, createMiddleware } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { createClient } from "@supabase/supabase-js";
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
 * Reads are public: a signed-out reader sees the reaction count and the
 * visible comments. Writes need a signed-in user. The tables live in
 * `20261022098000_article_comments_reactions.sql`; they are read through an
 * untyped client because the generated types do not describe them yet.
 */

/** The database bound on a comment body (`article_comments.body`). */
export const ARTICLE_COMMENT_MAX_LENGTH = 1000;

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
 * Optional sign-in. A missing or invalid bearer token is not an error here:
 * the viewer is simply treated as signed out. The token, when valid, is used
 * only to read the viewer's own reaction, so RLS decides what they can see.
 */
const optionalSupabaseAuth = createMiddleware({ type: "function" }).server(async ({ next }) => {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY;
  const token = readBearerToken();
  if (!url || !key || !token) {
    return next({ context: { supabase: null as any, userId: null as string | null } });
  }

  const supabase = createClient(url, key, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await supabase.auth.getClaims(token);
  const sub = !error && data?.claims?.sub ? String(data.claims.sub) : null;
  return next({
    context: { supabase: sub ? supabase : (null as any), userId: sub },
  });
});

function readBearerToken(): string | null {
  try {
    const header = getRequest()?.headers?.get("authorization") ?? "";
    if (!header.startsWith("Bearer ")) return null;
    return header.slice("Bearer ".length).trim() || null;
  } catch {
    return null;
  }
}

/** Anonymous client: RLS limits it to visible comments on published articles. */
function publicSupabase(): any {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error("Supabase is not configured.");
  return createClient(url, key, {
    auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
  });
}

export type ArticleCommentView = {
  id: string;
  body: string;
  created_at: string;
  user_id: string;
};

/**
 * The public social state for an article: the reaction count, whether the
 * viewer has reacted, and the visible comments. A failed read throws, so the
 * reader sees a retry state rather than an empty thread.
 */
export const getArticleSocial = createServerFn({ method: "POST" })
  .middleware([optionalSupabaseAuth])
  .inputValidator((d: unknown) => articleInput.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    // The reaction count is read with the service role, so the article has to be
    // live before a number leaves this function: a draft's id must not reveal
    // how many people have reacted to it.
    const { data: liveArticle, error: liveErr } = await (supabaseAdmin as any)
      .from("articles")
      .select("id")
      .eq("id", data.article_id)
      .in("status", ["published", "scheduled"])
      .lte("published_at", new Date().toISOString())
      .maybeSingle();
    if (liveErr) throw new Error("article_social_unavailable");
    if (!liveArticle) return { count: 0, reacted: false, comments: [] as ArticleCommentView[] };

    const [reactions, comments, mine] = await Promise.all([
      // Counting needs the service role: article_reactions is readable only by
      // its owner and staff. Only the number leaves this function.
      (supabaseAdmin as any)
        .from("article_reactions")
        .select("user_id", { count: "exact", head: true })
        .eq("article_id", data.article_id),
      publicSupabase()
        .from("article_comments")
        .select("id, body, created_at, user_id")
        .eq("article_id", data.article_id)
        .eq("status", "visible")
        .order("created_at", { ascending: false })
        .limit(50),
      userId
        ? supabase
            .from("article_reactions")
            .select("user_id")
            .eq("article_id", data.article_id)
            .eq("user_id", userId)
            .maybeSingle()
        : Promise.resolve({ data: null, error: null }),
    ]);

    if (reactions.error || comments.error || mine.error) {
      throw new Error("article_social_unavailable");
    }

    return {
      count: reactions.count ?? 0,
      reacted: Boolean(mine.data),
      comments: (comments.data ?? []) as ArticleCommentView[],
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
      .select("user_id", { count: "exact", head: true })
      .eq("article_id", data.article_id);

    return { reacted: mine !== false, count: count ?? 0 };
  });

/** The comment body is trimmed first, then bounded, as the RPC checks it. */
export const articleCommentInput = z
  .object({
    article_id: z.string().uuid(),
    body: z.string().trim().min(1).max(ARTICLE_COMMENT_MAX_LENGTH),
  })
  .strict();

/** Post a comment. The rate limit and the text check live in the RPC. */
export const submitArticleComment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => articleCommentInput.parse(d))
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
