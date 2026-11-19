/** Public static sitemap, with city pages gated by the SAME data that
 * controls their live SSR noindex head. No city-less template spam. */
import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";
import { STATIC_PAGE_ENTRIES, renderUrlset, renderSitemapUnavailable } from "@/lib/sitemap-shared";
import { resolveLegacyCitySitemapEntries } from "@/lib/sitemap-legacy-city-policy";
import { getCitySeoData } from "@/lib/seo-public.functions";

export const Route = createFileRoute("/sitemap-pages.xml")({
  server: {
    handlers: {
      GET: async () => {
        try {
          const entries = await resolveLegacyCitySitemapEntries(
            STATIC_PAGE_ENTRIES,
            ({sportSlug,citySlug})=>getCitySeoData({data:{sportSlug,citySlug}}),
          );
          return renderUrlset(entries);
        } catch {
          // A failed source must not tell Google that a partially generated
          // sitemap is complete. Avoid a cached HTTP 200 false inventory.
          return renderSitemapUnavailable();
        }
      },
    },
  },
});
