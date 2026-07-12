/**
 * Sitemap child for content-gated /sports/$sport(/$city) hubs.
 * Only emits tuples that have real backing content.
 */
import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";
import { renderUrlset, type SitemapEntry } from "@/lib/sitemap-shared";
import { listSportHubCoverage } from "@/lib/sports-hub.functions";
import { getSport } from "@/lib/seo-taxonomy";

export const Route = createFileRoute("/sitemap-sports.xml")({
  server: {
    handlers: {
      GET: async () => {
        const coverage = await listSportHubCoverage();
        const entries: SitemapEntry[] = [];
        const seen = new Set<string>();
        for (const c of coverage) {
          const sport = getSport(c.sport);
          if (!sport) continue;
          // Skip Malaysia legacy flat URLs (already in sitemap-pages).
          const path = c.city ? `/sports/${sport.slug}/${c.city}` : `/sports/${sport.slug}`;
          if (seen.has(path)) continue;
          seen.add(path);
          entries.push({
            path,
            lastmod: c.lastmod,
            changefreq: "weekly",
            priority: c.city ? "0.7" : "0.8",
          });
        }
        return renderUrlset(entries);
      },
    },
  },
});
