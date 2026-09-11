import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";
import { getPublicStoreClient } from "@/lib/store-public-client.server";
import { reportServerError, toReport } from "@/lib/error-reporter.server";
import { renderSitemapUnavailable, renderUrlset, type SitemapEntry } from "@/lib/sitemap-shared";

export const Route = createFileRoute("/sitemap-products.xml")({
  server: {
    handlers: {
      GET: async () => {
        try {
          const { data, error } = await getPublicStoreClient()
            .from("store_public_products")
            .select("slug, updated_at")
            .not("slug", "is", null)
            .order("updated_at", { ascending: false })
            .limit(2000);
          if (error) throw error;

          const entries: SitemapEntry[] = (data ?? []).flatMap((product) =>
            product.slug
              ? [
                  {
                    path: `/product/${encodeURIComponent(product.slug)}`,
                    lastmod: product.updated_at?.slice(0, 10),
                    changefreq: "daily" as const,
                    priority: "0.8",
                  },
                ]
              : [],
          );
          return renderUrlset(entries);
        } catch (error) {
          await reportServerError({
            source: "sitemap-products",
            route: "/sitemap-products.xml",
            ...toReport(error),
          });
          return renderSitemapUnavailable();
        }
      },
    },
  },
});
