/**
 * Recent published articles rail — powers the cross-sport "latest guides"
 * rails on sport hubs and the signed-out homepage. Pure read; no auth.
 *
 * Only articles a crawler may index: status 'published', published_at in the
 * past (or null), and session stories excluded unless explicitly indexable —
 * the same visibility rule the hubs, discovery rails and sitemaps apply.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { excludesNonIndexableSessionArticles } from "@/lib/session-article/visibility";

const Input = z.object({
  excludeSport: z.string().nullable().optional(),
  limit: z.number().int().min(1).max(12).default(6),
});

export interface RecentArticleItem {
  slug: string;
  title: string;
  excerpt: string | null;
  sport_slug: string | null;
  published_at: string | null;
}

/** Map a raw articles row to a rail item; null drops rows without slug/title. */
export function toRecentArticleItem(row: Record<string, unknown>): RecentArticleItem | null {
  const slug = typeof row.slug === "string" ? row.slug.trim() : "";
  const title = typeof row.title === "string" ? row.title.trim() : "";
  if (!slug || !title) return null;
  return {
    slug,
    title,
    excerpt: typeof row.excerpt === "string" ? row.excerpt : null,
    sport_slug: typeof row.sport_slug === "string" ? row.sport_slug : null,
    published_at: typeof row.published_at === "string" ? row.published_at : null,
  };
}

export const getRecentPublishedArticles = createServerFn({ method: "GET" })
  .inputValidator((d) => Input.parse(d))
  .handler(async ({ data }): Promise<RecentArticleItem[]> => {
    const nowIso = new Date().toISOString();
    let q = supabaseAdmin
      .from("articles")
      .select("slug, title, excerpt, sport_slug, published_at")
      .eq("status", "published")
      .or(`published_at.is.null,published_at.lte.${nowIso}`)
      .or(excludesNonIndexableSessionArticles)
      .order("published_at", { ascending: false, nullsFirst: false })
      .limit(data.limit);
    if (data.excludeSport) q = q.neq("sport_slug", data.excludeSport);
    const { data: rows, error } = await q;
    if (error) throw new Error(error.message);
    return (rows ?? [])
      .map((r) => toRecentArticleItem(r as Record<string, unknown>))
      .filter((r): r is RecentArticleItem => r !== null);
  });
