/**
 * /sitemap-products.xml — public, active products.
 * Public read on `products` uses the existing is_active=true filter; we read
 * via the service-role client to bypass RLS for crawler-facing output.
 */
import { createFileRoute } from "@tanstack/react-router";

const BASE_URL = "https://ilwirsports.app";

export const Route = createFileRoute("/sitemap-products.xml")({
  server: {
    handlers: {
      GET: async () => {
        let rows: Array<{ slug: string; updated_at?: string | null }> = [];
        try {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const { data } = await supabaseAdmin
            .from("products")
            .select("slug, updated_at")
            .eq("is_active", true)
            .order("updated_at", { ascending: false })
            .limit(2000);
          rows = (data ?? []) as any;
        } catch {
          rows = [];
        }
        const xml = [
          `<?xml version="1.0" encoding="UTF-8"?>`,
          `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">`,
          ...rows.map((r) => {
            const lastmod = (r.updated_at ?? new Date().toISOString()).slice(0, 10);
            return `  <url>\n    <loc>${BASE_URL}/product/${r.slug}</loc>\n    <lastmod>${lastmod}</lastmod>\n  </url>`;
          }),
          `</urlset>`,
        ].join("\n");
        return new Response(xml, {
          headers: {
            "Content-Type": "application/xml",
            "Cache-Control": "public, max-age=3600",
          },
        });
      },
    },
  },
});
