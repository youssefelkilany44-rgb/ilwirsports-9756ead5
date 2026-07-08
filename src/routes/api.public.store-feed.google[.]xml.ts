/**
 * Google Merchant product feed (RSS 2.0 XML).
 * Public read-only. Submit URL: /api/public/store-feed/google.xml
 */
import { createFileRoute } from "@tanstack/react-router";
import {
  loadFeedItems,
  toGoogleXml,
  FEED_CACHE_HEADERS,
} from "@/lib/store-feed.server";

export const Route = createFileRoute("/api/public/store-feed/google.xml")({
  server: {
    handlers: {
      GET: async () => {
        const { items } = await loadFeedItems();
        return new Response(toGoogleXml(items), {
          headers: {
            "Content-Type": "application/xml; charset=utf-8",
            ...FEED_CACHE_HEADERS,
          },
        });
      },
    },
  },
});
