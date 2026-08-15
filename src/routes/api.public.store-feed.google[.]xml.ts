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
        const { etag, lastModified } = feedMeta(feed.items, "google-xml");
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
        const { etag, lastModified } = feedMeta(feed.items, "google-xml");
        const nm = notModifiedResponse(request, etag, lastModified, "google-xml");
        if (nm) return nm;
        return new Response(toGoogleXml(feed.items), {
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
