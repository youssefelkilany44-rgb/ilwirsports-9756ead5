/**
 * TikTok catalog feed (CSV).
 * Public read-only. Submit URL: /api/public/store-feed/tiktok.csv
 */
import { createFileRoute } from "@tanstack/react-router";
import {
  loadFeedItems,
  toTikTokCsv,
  feedMeta,
  notModifiedResponse,
  FEED_CACHE_HEADERS,
} from "@/lib/store-feed.server";

export const Route = createFileRoute("/api/public/store-feed/tiktok.csv")({
  server: {
    handlers: {
      HEAD: async ({ request }) => {
        const feed = await loadFeedItems();
        if (feed.error) {
          return new Response(null, {
            status: 503,
            headers: {
              "Content-Type": "text/plain; charset=utf-8",
              "Cache-Control": "no-store",
            },
          });
        }
        const { etag, lastModified } = feedMeta(feed.items, "tiktok-csv");
        const nm = notModifiedResponse(request, etag, lastModified, "tiktok-csv");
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
        const feed = await loadFeedItems();
        if (feed.error) {
          return new Response("Service Unavailable", {
            status: 503,
            headers: {
              "Content-Type": "text/plain; charset=utf-8",
              "Cache-Control": "no-store",
            },
          });
        }
        const { etag, lastModified } = feedMeta(feed.items, "tiktok-csv");
        const nm = notModifiedResponse(request, etag, lastModified, "tiktok-csv");
        if (nm) return nm;
        return new Response(toTikTokCsv(feed.items), {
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
