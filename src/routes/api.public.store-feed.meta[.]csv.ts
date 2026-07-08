/**
 * Meta / Facebook / Instagram catalog feed (CSV).
 * Public read-only. Submit URL: /api/public/store-feed/meta.csv
 */
import { createFileRoute } from "@tanstack/react-router";
import {
  loadFeedItems,
  toMetaCsv,
  FEED_CACHE_HEADERS,
} from "@/lib/store-feed.server";

export const Route = createFileRoute("/api/public/store-feed/meta.csv")({
  server: {
    handlers: {
      GET: async () => {
        const { items } = await loadFeedItems();
        return new Response(toMetaCsv(items), {
          headers: {
            "Content-Type": "text/csv; charset=utf-8",
            ...FEED_CACHE_HEADERS,
          },
        });
      },
    },
  },
});
