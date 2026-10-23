import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { APP_ORIGIN } from "@/lib/routes";
import { errorResult, jsonResult, supabaseForUser } from "./_admin";

export default defineTool({
  name: "share_article",
  title: "Share a published ILWIR article",
  description:
    "Returns the public article URL, its Open Graph card details and share destinations. Instagram requires the user to copy the article URL into the app; it has no universal web share intent for an arbitrary link.",
  inputSchema: { slug: z.string().min(1).max(200) },
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: async ({ slug }, ctx) => {
    // Public read under RLS as the calling user (Phase C: no service role for public data).
    const sb = supabaseForUser(ctx);
    const { data: article, error } = await sb
      .from("articles")
      .select("id, slug, title, excerpt, status, published_at, hero_url")
      .eq("slug", slug)
      .eq("status", "published")
      .lte("published_at", new Date().toISOString())
      .maybeSingle();
    if (error) return errorResult("Could not load the published article.", "article_read_failed");
    if (!article) return errorResult("Published article not found.", "not_found");

    const articleUrl = new URL(`/blog/${encodeURIComponent(article.slug)}`, APP_ORIGIN).toString();
    const ogImage = article.hero_url
      ? new URL(article.hero_url, APP_ORIGIN).toString()
      : `${APP_ORIGIN}/og-default.jpg?v=3`;
    const text = `Read ${article.title} from ILWIR SPORTS`;
    return jsonResult({
      article_url: articleUrl,
      og_image: ogImage,
      og_card: {
        title: article.title,
        description: article.excerpt ?? article.title,
        image: ogImage,
        url: articleUrl,
      },
      links: {
        whatsapp: `https://wa.me/?text=${encodeURIComponent(`${text}: ${articleUrl}`)}`,
        x: `https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent(articleUrl)}`,
        instagram: "https://www.instagram.com/",
      },
      instagram_share_note: "Copy the article URL and share it from Instagram; this tool does not publish or prefill an Instagram post.",
    });
  },
});
