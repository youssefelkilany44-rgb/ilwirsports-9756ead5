/**
 * Google Merchant product feed (RSS 2.0 XML).
 * Public read-only. Submit URL: /api/public/store-feed/google.xml
 */
import { createFileRoute } from "@tanstack/react-router";
import {
  loadFeedItems,
  toGoogleXml,
  feedMeta,
  notModifiedResponse,
  FEED_CACHE_HEADERS,
} from "@/lib/store-feed.server";

export const Route = createFileRoute("/api/public/store-feed/google.xml")({
  server: {
    handlers: {
      HEAD: async ({ request }) => {
        const { items } = await loadFeedItems();
        const { etag, lastModified } = feedMeta(items, "google-xml");
        const nm = notModifiedResponse(request, etag, lastModified, "google-xml");
        if (nm) return nm;
        return new Response(null, {
          headers: {
            "Content-Type": "application/xml; charset=utf-8",
            ETag: etag,
            "Last-Modified": lastModified,
            ...FEED_CACHE_HEADERS,
          },
        });
      },
      GET: async ({ request }) => {
        const { items } = await loadFeedItems();
        const { etag, lastModified } = feedMeta(items, "google-xml");
        const nm = notModifiedResponse(request, etag, lastModified, "google-xml");
        if (nm) return nm;
        return new Response(toGoogleXml(items), {
          headers: {
            "Content-Type": "application/xml; charset=utf-8",
            ETag: etag,
            "Last-Modified": lastModified,
            ...FEED_CACHE_HEADERS,
          },
        });
      },
    },
  },
});
