import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { reportServerError, toReport } from "@/lib/error-reporter.server";
import { renderSitemapUnavailable, renderUrlset, type SitemapEntry } from "@/lib/sitemap-shared";

export const Route = createFileRoute("/sitemap-products.xml")({
  server: {
    handlers: {
      GET: async () => {
        try {
          const { data, error } = await supabaseAdmin
            .from("products")
            .select("slug, updated_at")
            .eq("is_active", true)
            .eq("status", "published")
            .is("archived_at", null)
            .is("draft_of", null)
            // Same rule as store_public_products and as getProduct: a product
            // the owner has taken off the grid must not be advertised to
            // Google either. Power-Ups are catalog_visible = false by design
            // and DO have public PDPs, so they stay.
            .or("catalog_visible.eq.true,product_kind.eq.power_up")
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
