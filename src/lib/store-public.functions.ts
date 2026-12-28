import { resolveProductMedia } from "@/lib/store/product-media-resolver";
import { resolveQuantityBreaks } from "@/lib/store/quantity-breaks";
// Public read of the LIVE storefront's admin-authored content:
// homepage sections + collections. Mirrors the preview shape so the shared
// <Storefront> renders identically in live and preview. Published content only.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { sumAvailable } from "@/lib/store-availability";
import type { HomepageSection } from "@/lib/store/homepage-theme";
import type { Database } from "@/integrations/supabase/types";

export type ProductSeoReview = {
  rating: number;
  body: string | null;
  author: string;
  created_at: string;
};
export type ProductSeo = {
  /** Public product id, so the PDP route loader can start its checkout-rail
   *  read as soon as SEO answers instead of chaining it behind the fuller
   *  product read (perf 2026-12-23). Optional for older callers/tests. */
  product_id?: string | null;
  slug: string;
  title: string;
  description: string | null;
  price_cents: number;
  /**
   * The price the product page OPENS on: the badged quantity-break tier (e.g.
   * "Most popular") when the product has one, else the first variant. This is
   * what ProductDetail prints under data-price-source="catalog", so structured
   * data must use it too - using the aggregate low made the page's
   * product:price:amount disagree with the price on screen.
   */
  opening_price_cents: number;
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
  // Capability columns (Spec 015) — already projected by the public view; used
  // by the PDP head to build per-kind JSON-LD and deterministic SEO copy.
  product_kind?: string | null;
  billing_model?: string | null;
  external_url?: string | null;
  delivery_method?: string | null;
  fulfillment_type?: string | null;
  download_limit?: number | null;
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
    const { getPublicStoreClient } = await import("@/lib/store-public-client.server");
    const { PUBLIC_PRODUCTS_VIEW, hydratePublicProductChildren, readPublicProductRows } =
      await import("@/lib/store-public-catalogue.server");
    const publicClient = getPublicStoreClient();
    // Spec 015: the capability columns ride along so the PDP can render the
    // right surface for each kind (download / external link / free).
    const rows = await readPublicProductRows<any>((columns) =>
      publicClient.from(PUBLIC_PRODUCTS_VIEW).select(columns).eq("slug", data.slug),
    );
    const row = rows[0] ?? null;
    if (!row) return null;

    // Perf 2026-12-23: children hydration and the review aggregate depend only
    // on the row, so run them in one wave instead of eagerly awaiting one then
    // the other (each round trip is ~185ms on the PDP loader's critical path).
    // Reviews aggregate — REAL visible reviews only. Batch-lookup profiles
    // because reviews.user_id -> auth.users(id).
    const hydratePromise = hydratePublicProductChildren(publicClient, [row as any]);
    const reviewsPromise = (async () => {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data: reviewRows } = await (supabaseAdmin as any)
        .from("reviews")
        .select("rating, body, created_at, user_id")
        .eq("product_id", (row as any).id)
        .eq("status", "visible")
        .order("created_at", { ascending: false })
        .limit(50);
      const rawReviews = (reviewRows ?? []) as any[];
      const seoReviewerIds = Array.from(
        new Set(rawReviews.map((r) => r.user_id).filter(Boolean)),
      ) as string[];
      const seoProfMap = new Map<string, string>();
      if (seoReviewerIds.length > 0) {
        const { data: profs } = await supabaseAdmin
          .from("profiles")
          .select("id, display_name")
          .in("id", seoReviewerIds);
        for (const p of (profs ?? []) as any[]) {
          if (p?.id && p?.display_name) seoProfMap.set(p.id, String(p.display_name));
        }
      }
      return { rawReviews, seoProfMap };
    })();
    const [[product], { rawReviews: reviews, seoProfMap }] = await Promise.all([
      hydratePromise,
      reviewsPromise,
    ]);
    const publicProduct = product as any;
    const imgs = (publicProduct.product_images ?? []) as any[];
    const meta: any = publicProduct.metadata ?? {};
    const faqRaw = publicProduct.faq;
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
      publicProduct.primary_media === "video" ? "video" : "image";
    const videoPoster = publicProduct.video_poster_url ?? null;
    // Share image: when video is the cover, prefer the poster frame so the
    // shared card matches what the storefront actually shows. Fall back to
    // first product image, else null (route head substitutes /og-default.jpg).
    const shareImage =
      resolveProductMedia(publicProduct).socialOverride ?? (primaryMedia === "video"
        ? (videoPoster ?? imgs[0]?.url ?? null)
        : (imgs[0]?.url ?? videoPoster ?? null));
    const activeVariants = (publicProduct.product_variants ?? []) as any[];
    const fallbackPrice = Math.max(0, Number(publicProduct.price_cents) || 0);
    const variantPrices = activeVariants
      .map((variant) =>
        variant?.price_cents == null ? fallbackPrice : Number(variant.price_cents),
      )
      .filter((price) => Number.isFinite(price) && price >= 0);
    const minPrice = variantPrices.length > 0 ? Math.min(...variantPrices) : fallbackPrice;
    const maxPrice = variantPrices.length > 0 ? Math.max(...variantPrices) : fallbackPrice;
    // Same opening-variant rule the PDP uses (ProductDetail + Storefront):
    // the badged quantity-break tier, else the first variant.
    const openingBreaks = resolveQuantityBreaks(
      publicProduct.metadata,
      activeVariants.map((variant) => ({
        id: String(variant?.id ?? ""),
        sku: variant?.sku ?? null,
        price_cents: variant?.price_cents ?? null,
      })),
      fallbackPrice,
    );
    const openingVariantId = openingBreaks?.find((tier) => tier.badge)?.variantId;
    const openingVariant =
      (openingVariantId ? activeVariants.find((v) => v?.id === openingVariantId) : undefined) ??
      activeVariants[0];
    const openingPrice = Math.max(
      0,
      Number(openingVariant?.price_cents ?? fallbackPrice) || 0,
    );
    // Sellable units, not on-hand `stock`. This feeds structured data / SEO
    // availability, so advertising reserved units as purchasable would also
    // make the merchant feed disagree with what the server will accept.
    const totalStock = sumAvailable(activeVariants) ?? 0;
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
      author: seoProfMap.get(r.user_id) ?? "ILWIR player",
      created_at: r.created_at,
    }));

    return {
      product_id: String(publicProduct.id),
      slug: publicProduct.slug,
      title: publicProduct.title,
      description: publicProduct.description ?? null,
      price_cents: publicProduct.price_cents ?? 0,
      opening_price_cents: openingPrice,
      min_price_cents: minPrice,
      max_price_cents: maxPrice,
      offer_count: Math.max(1, variantPrices.length),
      compare_at_price_cents: publicProduct.compare_at_price_cents ?? null,
      currency: (publicProduct.currency ?? "MYR").toUpperCase(),
      image_url: shareImage,
      status: publicProduct.status ?? null,
      preorder: Boolean(publicProduct.preorder),
      total_stock: totalStock,
      seo_title: meta.seo_title ?? null,
      seo_description: meta.seo_description ?? null,
      keywords,
      product_kind: publicProduct.product_kind ?? null,
      billing_model: publicProduct.billing_model ?? null,
      external_url: publicProduct.external_url ?? null,
      delivery_method: publicProduct.delivery_method ?? null,
      fulfillment_type: publicProduct.fulfillment_type ?? null,
      download_limit: publicProduct.download_limit ?? null,
      faq,
      video_url: publicProduct.video_url ?? null,
      video_poster_url: videoPoster,
      video_width: publicProduct.video_width ?? null,
      video_height: publicProduct.video_height ?? null,
      primary_media: primaryMedia,
      rating_average,
      rating_count,
      reviews_sample,
    };
  });

/** Safe public failure classification; never includes database details. */
export type LiveStorefrontContentError = {
  code: "homepage_unavailable";
  stage: "deployment" | "version" | "references" | "transport";
};

type PublicStoreViews = Database["public"]["Views"];
type PublicReferenceRow = PublicStoreViews["store_public_products"]["Row"];
type PublicReferenceVariant = PublicStoreViews["store_public_product_variants"]["Row"];
type OptionalPublicCapability =
  | "fulfillment_type"
  | "billing_model"
  | "inventory_policy"
  | "delivery_method"
  | "payment_policy"
  | "external_url"
  | "requires_package"
  | "free_claim_limit"
  | "download_limit";

/** The explicit public projection and its hydrated children contain DB JSON/scalars.
 * Capability columns and variant availability remain optional for the catalogue
 * reader's existing missing-column fallbacks; no unknown fields cross ServerFn. */
type ReferencedPublicProduct = Omit<PublicReferenceRow, OptionalPublicCapability> &
  Partial<Pick<PublicReferenceRow, OptionalPublicCapability>> & {
    product_images?: PublicStoreViews["store_public_product_images"]["Row"][];
    product_variants?: Array<
      Omit<PublicReferenceVariant, "available"> & {
        available?: PublicReferenceVariant["available"];
        product_packages: PublicStoreViews["store_public_product_packages"]["Row"] | null;
      }
    >;
  };

export const getLiveStorefrontContent = createServerFn({ method: "GET" }).handler(async () => {
  let stage: LiveStorefrontContentError["stage"] = "deployment";
  let sections: HomepageSection[] = [];
  const unavailable = () => ({
    sections,
    collections: [],
    content_error: { code: "homepage_unavailable" as const, stage },
  });
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    // If a version is deployed, prefer its snapshot (frozen published content).
    //
    // ONE round trip, not two: `store_deployment.active_version_id` is a real FK
    // to `store_versions(id)`, so PostgREST can embed the snapshot in the same
    // response. A failed embed comes back as an ERROR (PGRST200, relationship
    // not found), never as a silent null, so the original two-read path stays
    // below as the fallback and behaviour is identical either way. Only the
    // number of round trips changes: two reads of one snapshot was ~300ms of
    // the storefront's deadline.
    const embedded = await supabaseAdmin
      .from("store_deployment")
      .select("active_version_id, store_versions(snapshot)")
      .maybeSingle();

    let dep: any = embedded.data ?? null;
    let deploymentError: any = embedded.error ?? null;
    let versionError: any = null;
    let snap: any = null;

    if (deploymentError) {
      // Fallback: the pre-existing two-read path, unchanged.
      const legacy = await supabaseAdmin
        .from("store_deployment")
        .select("active_version_id")
        .maybeSingle();
      dep = legacy.data ?? null;
      deploymentError = legacy.error ?? null;
      if (deploymentError) return unavailable();
      if (dep?.active_version_id) {
        stage = "version";
        const { data: ver, error: verError } = await supabaseAdmin
          .from("store_versions")
          .select("snapshot")
          .eq("id", dep.active_version_id)
          .maybeSingle();
        versionError = verError;
        snap = ver?.snapshot ?? null;
      }
    } else if (dep?.active_version_id) {
      stage = "version";
      const embeddedVersion = Array.isArray(dep.store_versions)
        ? dep.store_versions[0]
        : dep.store_versions;
      snap = embeddedVersion?.snapshot ?? null;
    }

    if (!deploymentError && dep?.active_version_id) {
      // A missing deployed version is unavailable, not an intentionally empty theme.
      if (versionError || !snap || typeof snap !== "object" || Array.isArray(snap))
        return unavailable();
      if (snap) {
        // Launch lock: stale frozen versions must not revive old catalog content.
        // Opt-in typed theme rows only; no products or collections from snapshots.
        const { projectReleasedHomepageSections } = await import("@/lib/store/homepage-theme");
        sections = projectReleasedHomepageSections(snap);
        stage = "references";
        // The released projection contains at most 24 sections. Resolve only
        // their product references, independently of the latest-40 catalog.
        // Never trust products frozen into a theme snapshot: visibility,
        // artwork and price must come from the current public catalog views.
        const heroes = sections.filter((section) => section.kind === "hero_banner");
        const ids = [
          ...new Set(
            heroes.flatMap((section) =>
              typeof section.payload.featured_product_id === "string"
                ? [section.payload.featured_product_id]
                : [],
            ),
          ),
        ];
        const slugs = [
          ...new Set(
            heroes.flatMap((section) => {
              const href = section.payload.cta_url || section.payload.cta_href;
              return typeof href === "string" && href.startsWith("/product/")
                ? [href.slice("/product/".length)]
                : [];
            }),
          ),
        ];
        if (!ids.length && !slugs.length) return { sections, collections: [] };
        const { getPublicStoreClient } = await import("@/lib/store-public-client.server");
        const { PUBLIC_PRODUCTS_VIEW, readPublicProductRows, hydratePublicProductChildren } =
          await import("@/lib/store-public-catalogue.server");
        const publicClient = getPublicStoreClient();
        const [byId, bySlug] = await Promise.all([
          ids.length
            ? readPublicProductRows<ReferencedPublicProduct>((columns) =>
                publicClient
                  .from(PUBLIC_PRODUCTS_VIEW)
                  .select(columns)
                  .in("id", ids)
                  .limit(ids.length)
                  .returns<ReferencedPublicProduct[]>(),
              )
            : [],
          slugs.length
            ? readPublicProductRows<ReferencedPublicProduct>((columns) =>
                publicClient
                  .from(PUBLIC_PRODUCTS_VIEW)
                  .select(columns)
                  .in("slug", slugs)
                  .limit(slugs.length)
                  .returns<ReferencedPublicProduct[]>(),
              )
            : [],
        ]);
        const rows = [
          ...new Map([...byId, ...bySlug].map((product) => [product.id, product])).values(),
        ];
        const sectionProducts = await hydratePublicProductChildren(publicClient, rows);
        return { sections, collections: [], section_products: sectionProducts };
      }
    }

    // No active deployment is a successful empty homepage.
    return { sections: [], collections: [] };
  } catch {
    // Consumers report the safe failure stage through the existing load-error event.
    // Retain already projected sections without substituting snapshot products.
    return unavailable();
  }
});

/**
 * The crawlable product list — deliberately cheap.
 *
 * `/store` builds its CollectionPage / ItemList JSON-LD in `head()` from the
 * products the route loader returned. When the full storefront projection
 * misses its 1,500ms deadline the loader resolves `null`, and until now that
 * left the structured data with `numberOfItems: 0` and an empty list on a 200
 * response — the store telling a crawler it sells nothing, on the one URL
 * search engines read first.
 *
 * This read is six plain columns off the same released view: no `metadata`
 * jsonb (26.5KB of the projection's 38KB), no images, no variants, no
 * hydration, no badges. Measured at the view's floor (~290-430ms) against the
 * full projection's five sequential round trips. It never feeds the rendered
 * grid; it exists only so the structured data can be truthful when the
 * visitor-facing projection is slow.
 */
export const getStorefrontSeoProducts = createServerFn({ method: "GET" }).handler(async () => {
  try {
    const { readEdgeCachedPublicSetting } = await import("@/lib/edge-public-settings.server");
    const { isPublicCatalogueEligible } = await import("@/lib/store-public-catalogue-eligibility");
    // caches.default is shared across isolates in a colo, so a fresh isolate
    // serves the crawlable list from the edge instead of paying a cold
    // Supabase round trip inside head()'s deadline.
    return await readEdgeCachedPublicSetting<Array<Record<string, any>>>(
      "store:seo-products:v1",
      async () => {
        const { getPublicStoreClient } = await import("@/lib/store-public-client.server");
        const { PUBLIC_PRODUCTS_VIEW } = await import("@/lib/store-public-catalogue.server");
        const client = getPublicStoreClient();
        const { data, error } = await client
          .from(PUBLIC_PRODUCTS_VIEW)
          .select("slug, title, price_cents, currency, thumb_url, preorder")
          .order("created_at", { ascending: false })
          .limit(50);
        if (error) {
          console.warn("[store] seo product list failed:", error.message);
          // Throw so the edge cache stores nothing for a failed read.
          throw new Error(error.message);
        }
        return ((data ?? []) as Array<Record<string, any>>)
          .filter(isPublicCatalogueEligible)
          .filter((p) => typeof p?.slug === "string" && p.slug.length > 0);
      },
      [] as Array<Record<string, any>>,
    );
  } catch (e) {
    console.warn("[store] seo product list threw:", (e as Error).message);
    return [];
  }
});
