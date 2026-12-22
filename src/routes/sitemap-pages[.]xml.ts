/** Public static sitemap, with city pages gated by the SAME data that
 * controls their live SSR noindex head. No city-less template spam. */
import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";
import { STATIC_PAGE_ENTRIES, renderUrlset, renderSitemapUnavailable } from "@/lib/sitemap-shared";
import { resolveLegacyCitySitemapEntriesBatched } from "@/lib/sitemap-city-gate.server";

export const Route = createFileRoute("/sitemap-pages.xml")({
  server: {
    handlers: {
      GET: async () => {
        try {
          const entries = await resolveLegacyCitySitemapEntriesBatched(STATIC_PAGE_ENTRIES);
          // 60s, not the shared 3600: a burst of crawler hits should cost one
          // batch of reads, and a city flipping its gate should show up within
          // a minute rather than an hour.
          return renderUrlset(entries, { maxAgeSeconds: 60 });
        } catch {
          // A failed source must not tell Google that a partially generated
          // sitemap is complete. Avoid a cached HTTP 200 false inventory.
          return renderSitemapUnavailable();
        }
      },
    },
  },
});
