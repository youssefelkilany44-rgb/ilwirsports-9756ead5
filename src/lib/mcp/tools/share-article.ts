import { defineTool } from "@lovable.dev/mcp-js";
import {
  articleShareInputSchema,
  articleShareInputShape,
  articleShareOutputShape,
  readArticleShareReceipt,
} from "@/lib/mcp/article-share-contracts.server";
import { errorResult, jsonResult, supabaseForUser } from "./_admin";

export default defineTool({
  name: "share_article",
  title: "Share a published ILWIR article",
  description:
    "Returns the public article URL, its Open Graph card details and share destinations. Instagram requires the user to copy the article URL into the app; it has no universal web share intent for an arbitrary link. This tool prepares links and does not publish a post.",
  inputSchema: articleShareInputShape,
  outputSchema: articleShareOutputShape,
  annotations: {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
  handler: async (input, ctx) => {
    const parsed = articleShareInputSchema.safeParse(input);
    if (!parsed.success) return errorResult("Invalid article share input.", "invalid_input");
    const { slug } = parsed.data;
    try {
      const checkedAt = new Date().toISOString();
      // Public read under RLS as the calling user.
      const sb = supabaseForUser(ctx);
      const receipt: unknown = await sb
        .from("articles")
        .select("id, slug, title, excerpt, status, published_at, hero_url")
        .eq("slug", slug)
        .eq("status", "published")
        .lte("published_at", checkedAt)
        .maybeSingle();
      const outcome = readArticleShareReceipt(receipt, slug, checkedAt);
      if (outcome.state === "failed") {
        return errorResult("Could not load the published article.", "article_read_failed");
      }
      if (outcome.state === "absent") {
        return errorResult("Published article not found.", "not_found");
      }
      return jsonResult(outcome.payload);
    } catch {
      return errorResult("Could not load the published article.", "article_read_failed");
    }
  },
});
