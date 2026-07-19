// Public read of the LIVE storefront's admin-authored content:
// homepage sections + collections. Mirrors the preview shape so the shared
// <Storefront> renders identically in live and preview. Published content only.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

export type ProductSeoReview = {
  rating: number;
  body: string | null;
  author: string;
  created_at: string;
};
export type ProductSeo = {
  slug: string;
  title: string;
  description: string | null;
  price_cents: number;
  min_price_cents: number;
  max_price_cents: number;
  offer_count: number;
  compare_at_price_cents: number | null;
  currency: string;
  image_url: string | null;
  status: string | null;
  preorder: boolean;
  total_stock: number;
  seo_title: string | null;
  seo_description: string | null;
  keywords: string[];
  faq: Array<{ q: string; a: string }>;
  video_url: string | null;
  video_poster_url: string | null;
  video_width: number | null;
  video_height: number | null;
  primary_media: "image" | "video";
  rating_average: number | null;
  rating_count: number;
  reviews_sample: ProductSeoReview[];
} | null;

/** Public SEO read for a live product — used by the route loader to emit
 *  fully-populated Product/Offer + FAQPage JSON-LD on initial SSR. No auth. */
export const getProductSeo = createServerFn({ method: "GET" })
  .inputValidator((d: { slug: string }) => z.object({ slug: z.string().min(1).max(120) }).parse(d))
  .handler(async ({ data }): Promise<ProductSeo> => {
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data: row } = await supabaseAdmin
        .from("products")
        .select(
          "id, slug, title, description, price_cents, compare_at_price_cents, currency, status, preorder, metadata, faq, video_url, video_poster_url, video_width, video_height, primary_media, product_images(url, position), product_variants(price_cents, stock, is_active)",
        )
        .eq("slug", data.slug)
        .eq("is_active", true)
        .is("archived_at", null)
        .is("draft_of", null)
        .or("status.eq.published,status.eq.active,status.is.null")
        .or(`publish_at.is.null,publish_at.lte.${new Date().toISOString()}`)
        .maybeSingle();
      if (!row) return null;
      const imgs = ((row as any).product_images ?? [])
        .slice()
        .sort((a: any, b: any) => (a.position ?? 0) - (b.position ?? 0));
      const meta: any = (row as any).metadata ?? {};
      const faqRaw = (row as any).faq;
      const faq: Array<{ q: string; a: string }> = Array.isArray(faqRaw)
        ? faqRaw
            .filter(
              (r: any) =>
                r && typeof r.q === "string" && typeof r.a === "string" && r.q.trim() && r.a.trim(),
            )
            .map((r: any) => ({ q: String(r.q), a: String(r.a) }))
        : [];
      const keywords: string[] = Array.isArray(meta.seo_keywords)
        ? meta.seo_keywords.filter((k: any) => typeof k === "string" && k.trim())
        : [];
      const primaryMedia: "image" | "video" =
        (row as any).primary_media === "video" ? "video" : "image";
      const videoPoster = (row as any).video_poster_url ?? null;
      // Share image: when video is the cover, prefer the poster frame so the
      // shared card matches what the storefront actually shows. Fall back to
      // first product image, else null (route head substitutes /og-default.jpg).
      const shareImage =
        primaryMedia === "video"
          ? (videoPoster ?? imgs[0]?.url ?? null)
          : (imgs[0]?.url ?? videoPoster ?? null);
      const activeVariants = (((row as any).product_variants ?? []) as any[]).filter(
        (variant) => variant?.is_active !== false,
      );
      const variantPrices = activeVariants
        .map((variant) => Number(variant?.price_cents))
        .filter((price) => Number.isFinite(price) && price >= 0);
      const fallbackPrice = Math.max(0, Number((row as any).price_cents) || 0);
      const minPrice = variantPrices.length > 0 ? Math.min(...variantPrices) : fallbackPrice;
      const maxPrice = variantPrices.length > 0 ? Math.max(...variantPrices) : fallbackPrice;
      const totalStock = activeVariants.reduce(
        (sum, variant) => sum + Math.max(0, Number(variant?.stock) || 0),
        0,
      );
      // Reviews aggregate — REAL data only. Never fake a rating.
      const { data: reviewRows } = await supabaseAdmin
        .from("reviews")
        .select("rating, body, created_at, profiles:user_id(display_name)")
        .eq("product_id", (row as any).id)
        .order("created_at", { ascending: false })
        .limit(50);
      const reviews = (reviewRows ?? []) as any[];
      const rating_count = reviews.length;
      const rating_average =
        rating_count > 0
          ? Math.round(
              (reviews.reduce((a, r) => a + (Number(r.rating) || 0), 0) / rating_count) * 10,
            ) / 10
          : null;
      const reviews_sample: ProductSeoReview[] = reviews.slice(0, 5).map((r) => ({
        rating: Number(r.rating) || 0,
        body: r.body ?? null,
        author: r.profiles?.display_name ?? "ILWIR player",
        created_at: r.created_at,
      }));

      return {
        slug: row.slug,
        title: row.title,
        description: row.description ?? null,
        price_cents: row.price_cents ?? 0,
        min_price_cents: minPrice,
        max_price_cents: maxPrice,
        offer_count: Math.max(1, variantPrices.length),
        compare_at_price_cents: (row as any).compare_at_price_cents ?? null,
        currency: (row.currency ?? "MYR").toUpperCase(),
        image_url: shareImage,
        status: row.status ?? null,
        preorder: Boolean((row as any).preorder),
        total_stock: totalStock,
        seo_title: meta.seo_title ?? null,
        seo_description: meta.seo_description ?? null,
        keywords,
        faq,
        video_url: (row as any).video_url ?? null,
        video_poster_url: videoPoster,
        video_width: (row as any).video_width ?? null,
        video_height: (row as any).video_height ?? null,
        primary_media: primaryMedia,
        rating_average,
        rating_count,
        reviews_sample,
      };
    } catch {
      return null;
    }
  });

export const getLiveStorefrontContent = createServerFn({ method: "GET" }).handler(async () => {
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
