/**
 * Article sitemap: public, published AND explicitly index-eligible records.
 *
 * Fail closed when the database is unavailable or only a partial page was
 * returned. Never tell crawlers "200 OK, empty sitemap" during an outage.
 */
import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";
import { renderUrlset, renderSitemapUnavailable, type SitemapEntry } from "@/lib/sitemap-shared";
import { isSitemapEligiblePublishedArticle } from "@/lib/seo-editorial-evidence-policy";

type ArticleSitemapRow = {
  slug: string;
  status: string;
  metadata: unknown;
  updated_at?: string | null;
  published_at?: string | null;
  content_updated_at?: string | null;
};

export const Route = createFileRoute("/sitemap-articles.xml")({
  server: {
    handlers: {
      GET: async () => {
        try {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          // lastmod must describe the CONTENT, not the bookkeeping.
          // `updated_at` moves whenever any job touches the row (hero
          // maintenance, evidence refresh, autopilot status), which stamped 33
          // of 54 URLs with the same day on 12 Dec 2026 while nothing had
          // changed. content_updated_at is added by migration 20261212230000
          // and is not in the generated Database types yet, so this reader is
          // typed loosely on purpose.
          const reader = supabaseAdmin as unknown as {
            from: (table: string) => {
              select: (columns: string, options: { count: "exact" }) => {
                eq: (column: string, value: string) => {
                  order: (column: string, options: { ascending: boolean }) => {
                    limit: (rows: number) => Promise<{
                      data: unknown; error: unknown; count: number | null;
                    }>;
                  };
                };
              };
            };
          };
          // Exact source size protects against Supabase row caps and truncation.
          // Excluded session stories and explicit editor noindex must NOT be
          // re-added to XML merely because their status remains published.
          const load = (columns: string) => reader.from("articles")
            .select(columns, { count: "exact" })
            .eq("status", "published")
            .order("published_at", { ascending: false })
            .limit(5000);
          let result = await load(
            "slug, updated_at, published_at, content_updated_at, status, metadata",
          );
          if (result.error) {
            // The column is not on this environment yet: fall back to the
            // published date rather than serving no sitemap at all.
            result = await load("slug, updated_at, published_at, status, metadata");
          }
          const { data, error, count } = result;
          if (error || !Array.isArray(data) || count === null || count !== data.length) {
            return renderSitemapUnavailable();
          }
          const entries: SitemapEntry[] = (data as ArticleSitemapRow[])
            .filter(isSitemapEligiblePublishedArticle)
            .map((row) => {
              const stamp = row.content_updated_at ?? row.published_at ?? row.updated_at;
              return {
                path: `/blog/${row.slug}`,
                lastmod: stamp ? stamp.slice(0, 10) : undefined,
                changefreq: "monthly" as const,
                priority: "0.8",
              };
            });
          return renderUrlset(entries);
        } catch {
          return renderSitemapUnavailable();
        }
      },
    },
  },
});
