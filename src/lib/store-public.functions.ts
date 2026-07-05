// Public read of the LIVE storefront's admin-authored content:
// homepage sections + collections. Mirrors the preview shape so the shared
// <Storefront> renders identically in live and preview. Published content only.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

export type ProductSeo = {
  slug: string;
  title: string;
  description: string | null;
  price_cents: number;
  currency: string;
  image_url: string | null;
  status: string | null;
} | null;

/** Public SEO read for a live product — used by the route loader to emit
 *  fully-populated Product/Offer JSON-LD on initial SSR. No auth. */
export const getProductSeo = createServerFn({ method: "GET" })
  .inputValidator((d: { slug: string }) =>
    z.object({ slug: z.string().min(1).max(120) }).parse(d),
  )
  .handler(async ({ data }): Promise<ProductSeo> => {
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data: row } = await supabaseAdmin
        .from("products")
        .select("slug, title, description, price_cents, currency, status, product_images(url, position)")
        .eq("slug", data.slug)
        .eq("is_active", true)
        .maybeSingle();
      if (!row) return null;
      const imgs = ((row as any).product_images ?? [])
        .slice()
        .sort((a: any, b: any) => (a.position ?? 0) - (b.position ?? 0));
      return {
        slug: row.slug,
        title: row.title,
        description: row.description ?? null,
        price_cents: row.price_cents ?? 0,
        currency: (row.currency ?? "MYR").toUpperCase(),
        image_url: imgs[0]?.url ?? null,
        status: row.status ?? null,
      };
    } catch {
      return null;
    }
  });

export const getLiveStorefrontContent = createServerFn({ method: "GET" })
  .handler(async () => {
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

      // If a version is deployed, prefer its snapshot (frozen published content).
      const { data: dep } = await supabaseAdmin
        .from("store_deployment")
        .select("active_version_id")
        .maybeSingle();

      if (dep?.active_version_id) {
        const { data: ver } = await supabaseAdmin
          .from("store_versions")
          .select("snapshot")
          .eq("id", dep.active_version_id)
          .maybeSingle();
        const snap: any = ver?.snapshot ?? null;
        if (snap) {
          return {
            sections: (snap.sections ?? []).filter(
              (s: any) => (s.status ?? "published") === "published",
            ),
            collections: (snap.collections ?? []).filter(
              (c: any) => (c.status ?? "published") === "published",
            ),
          };
        }
      }

      // Fallback: live published rows.
      const [sections, collections] = await Promise.all([
        supabaseAdmin
          .from("store_homepage_sections")
          .select("*")
          .eq("status", "published")
          .order("sort", { ascending: true }),
        supabaseAdmin
          .from("store_collections")
          .select("*")
          .eq("status", "published")
          .order("sort", { ascending: true }),
      ]);

      return {
        sections: sections.data ?? [],
        collections: collections.data ?? [],
      };
    } catch (e: any) {
      console.error("getLiveStorefrontContent:", e?.message ?? e);
      // Fail silently — never blank the live store.
      return { sections: [], collections: [] };
    }
  });
