import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { isPreviousArticleSlug, safeArticleSlug } from "./article-slug-alias";

/** Read only. The owner records previous_slugs only after this redirect is deployed. */
export const resolvePublicArticleAlias = createServerFn({ method: "GET" })
  .inputValidator((d: unknown) => z.object({ slug: z.string().min(1).max(160).refine(safeArticleSlug) }).strict().parse(d))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const now = new Date().toISOString();
    // Exact current rows always take precedence over an old alias.
    const exact = await supabaseAdmin.from("articles").select("slug").eq("slug", data.slug)
      .in("status", ["published", "scheduled"]).lte("published_at", now).maybeSingle();
    if (exact.error) throw new Error("article_alias_unavailable");
    if (exact.data) return null;
    const aliases = await supabaseAdmin.from("articles").select("slug,metadata")
      .contains("metadata", { previous_slugs: [data.slug] }).in("status", ["published", "scheduled"])
      .lte("published_at", now).limit(2);
    if (aliases.error) throw new Error("article_alias_unavailable");
    if (aliases.data?.length !== 1) return null;
    const article = aliases.data[0];
    return isPreviousArticleSlug(article.metadata, data.slug, article.slug) ? article.slug : null;
  });