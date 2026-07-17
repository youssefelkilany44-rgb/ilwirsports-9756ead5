/**
 * Meta / Facebook / Instagram catalog feed (CSV).
 * Public read-only. Submit URL: /api/public/store-feed/meta.csv
 */
import { createFileRoute } from "@tanstack/react-router";
import {
  loadFeedItems,
  toMetaCsv,
  feedMeta,
  notModifiedResponse,
  FEED_CACHE_HEADERS,
} from "@/lib/store-feed.server";

export const Route = createFileRoute("/api/public/store-feed/meta.csv")({
  server: {
    handlers: {
      HEAD: async ({ request }) => {
        const { items } = await loadFeedItems();
        const { etag, lastModified } = feedMeta(items, "meta-csv");
        const nm = notModifiedResponse(request, etag, lastModified, "meta-csv");
        if (nm) return nm;
        return new Response(null, {
          headers: {
            "Content-Type": "text/csv; charset=utf-8",
            ETag: etag,
            "Last-Modified": lastModified,
            ...FEED_CACHE_HEADERS,
          },
        });
      },
      GET: async ({ request }) => {
        const { items } = await loadFeedItems();
        const { etag, lastModified } = feedMeta(items, "meta-csv");
        const nm = notModifiedResponse(request, etag, lastModified, "meta-csv");
        if (nm) return nm;
        return new Response(toMetaCsv(items), {
          headers: {
            "Content-Type": "text/csv; charset=utf-8",
            ETag: etag,
            "Last-Modified": lastModified,
            ...FEED_CACHE_HEADERS,
          },
        });
      },
    },
  },
});
