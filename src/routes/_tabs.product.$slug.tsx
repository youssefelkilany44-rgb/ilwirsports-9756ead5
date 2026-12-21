import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { RefreshCw, ArrowRight, ShoppingBag } from "lucide-react";
import { FeatureGate } from "@/components/feature/FeatureGate";
import { ProductDetail } from "@/components/store/ProductDetail";
import { ProductUnavailable } from "@/components/store/ProductUnavailable";
import { QueryErrorBoundary } from "@/components/QueryErrorBoundary";
import { getProductSeo, type ProductSeo } from "@/lib/store-public.functions";
import { getResolvedCheckoutRails } from "@/lib/payment-methods.functions";
import type { ResolvedCheckoutRails } from "@/lib/payment-rails.server";
import { fillProductSeo } from "@/lib/store/product-seo";
import { buildProductJsonLdGraph } from "@/lib/store/product-jsonld";
import { withDeadline } from "@/lib/ssr-deadline";
import { fetchLiveStorefrontProduct, storefrontProductKey, type StorefrontProductData } from "@/components/store/useStorefrontData";

/**
 * The SEO read FAILED (deadline or backend error), which is not the same as
 * "this product does not exist" (`null`). A failed read must still mount the
 * PDP, whose own query retries and has an error state, and must never emit
 * "Unavailable" + noindex (Phase D v5, 2026-10-11).
 */
export const SEO_DEGRADED = { __seoDegraded: true } as const;
export type SeoDegraded = typeof SEO_DEGRADED;
export const isSeoDegraded = (v: unknown): v is SeoDegraded =>
  !!v && typeof v === "object" && (v as { __seoDegraded?: unknown }).__seoDegraded === true;

type ProductMetaInput = Pick<
  NonNullable<ProductSeo>,
  "title" | "seo_title" | "seo_description"
> &
  Partial<
    Pick<
      NonNullable<ProductSeo>,
      | "slug"
      | "description"
      | "price_cents"
      | "currency"
      | "product_kind"
      | "billing_model"
      | "external_url"
      | "delivery_method"
      | "fulfillment_type"
      | "download_limit"
    >
  >;

export function buildProductMeta(seo: ProductMetaInput): {
  title: string;
  description: string;
} {
  const seoTitleTrimmed = seo.seo_title?.trim();
  const seoDescTrimmed = seo.seo_description?.trim();

  // Admin `seo_title` / `seo_description` always win. When they are absent, the
  // deterministic per-kind copy from `fillProductSeo` (T202) is used instead of
  // the old hard-coded apparel string that was wrong for every other kind.
  if (seoTitleTrimmed && seoDescTrimmed) {
    return { title: seoTitleTrimmed, description: seoDescTrimmed };
  }

  const filled = fillProductSeo({
    title: seo.title,
    slug: seo.slug ?? "",
    product_kind: seo.product_kind ?? null,
    billing_model: seo.billing_model ?? null,
    price_cents: seo.price_cents ?? null,
    currency: seo.currency ?? null,
    description: seo.description ?? null,
    external_url: seo.external_url ?? null,
    delivery_method: seo.delivery_method ?? null,
    fulfillment_type: seo.fulfillment_type ?? null,
    download_limit: seo.download_limit ?? null,
  });

  const title =
    seoTitleTrimmed && seoTitleTrimmed.length > 0
      ? seoTitleTrimmed
      : typeof filled.metadata.seo_title === "string"
        ? filled.metadata.seo_title
        : seo.title;

  const description =
    seoDescTrimmed && seoDescTrimmed.length > 0
      ? seoDescTrimmed
      : typeof filled.metadata.seo_description === "string"
        ? filled.metadata.seo_description
        : `Shop the ${seo.title} at ILWIR Sports.`;

  return { title, description };
}

// FAQPage JSON-LD is only emitted when the admin has authored real
// product-specific FAQ (Google rich-result guidelines forbid generic
// fallback copy being advertised as product FAQ).


export const Route = createFileRoute("/_tabs/product/$slug")({
  // 301: the flagship jersey's slug was renamed ilwir-home-kit ->
  // ilwir-obsidian-energy (migration 20260822010000). Permanently redirect the
  // old URL so indexed links, ads, and shared receipts keep their SEO equity.
  // 301: the erroneous 2026-09-16 placeholder product slug (archived by
  // owner decision 2026-09-17) was retired; redirect it to the restored
  // flagship so no public URL 404s and equity consolidates on one canonical.
  beforeLoad: ({ params }) => {
    if (params.slug === "ilwir-home-kit") {
      throw redirect({
        to: "/product/$slug",
        params: { slug: "ilwir-obsidian-energy" },
        statusCode: 301,
      });
    }
    if (params.slug === "ilwir-house-jersey-obsidian") {
      throw redirect({
        to: "/product/$slug",
        params: { slug: "ilwir-obsidian-energy" },
        statusCode: 301,
      });
    }
  },
  loader: async ({ params, context }) => {
    // The component renders ProductUnavailable for null, but a throw in the
    // backend (missing env key, DB outage) would bypass it to the root
    // error screen on a revenue surface. Degrade to null instead.
    // Bound the SSR wait: a slow/unreachable database must never hold the
    // edge request open until the connection is dropped (ERR_CONNECTION_CLOSED
    // on 2026-09-30). The client still loads the product through its own
    // queries with retry; SEO simply degrades for that one render.
    // Only a resolved `null` means "no such product". A deadline or a throw is
    // SEO_DEGRADED: the PDP still mounts and loads the product itself.
    // SSR (crawlers, first paint) may wait up to 6 s for SEO. In the browser this
    // read only feeds <head>; waiting on it froze the previous screen for 4-6 s
    // on every product tap (measured live 2026-10-11), so cap it at 800 ms.
    const isServer = typeof window === "undefined";
    const deadlineMs = isServer ? 6_000 : 800;
    // In the browser, start the product read NOW, in parallel with SEO; the
    // PDP's useQuery (same key) picks up the in-flight request.
    if (typeof window !== "undefined") {
      const qc = (context as { queryClient?: { prefetchQuery: (o: unknown) => Promise<void> } } | undefined)?.queryClient;
      void qc?.prefetchQuery({
        queryKey: storefrontProductKey("live", params.slug),
        queryFn: () => fetchLiveStorefrontProduct(params.slug),
        staleTime: 0,
      });
    }
    // 2026-12-17: the PDP body renders from this same read. On the server only,
    // fetch it here so the HTML a crawler receives carries the real name, price,
    // description and availability instead of an empty shell. The browser path is
    // untouched: it still prefetches in parallel and renders exactly as before.
    // A slow or failing store read resolves null and the page renders what it
    // renders today (skeleton + client fetch), never a throw.
    const productPromise: Promise<StorefrontProductData | null> = isServer
      ? withDeadline<StorefrontProductData | null, null>(
          fetchLiveStorefrontProduct(params.slug).catch(() => null),
          deadlineMs,
          null,
          "product.$slug product",
        )
      : Promise.resolve(null);

    let seo: ProductSeo | SeoDegraded;
    try {
      seo = await withDeadline<ProductSeo, SeoDegraded>(
        getProductSeo({ data: { slug: params.slug } }),
        deadlineMs,
        SEO_DEGRADED,
        "product.$slug seo",
      );
    } catch (err) {
      console.error("[product.$slug] seo loader degraded (PDP still mounts)", err);
      seo = SEO_DEGRADED;
    }
    // 2026-12-22: the payment row can only appear after hydration, because the
    // document carries no rail value at all - measured at 1.96s and 2.44s after
    // navigation on a healthy origin, and the row's own round trip is 0.6-0.8s
    // of that. Resolve the same rails here, through the SAME resolver the client
    // calls with the same inputs (getResolvedCheckoutRails, domain store,
    // product_id, quantity 1), so the document's value is the quote's value and
    // not a second computation. This adds no price, no total and no quote - only
    // the rail names the row already shows.
    // Chained off the product read so a slow SEO read overlaps it. Any failure
    // (deadline, throw) resolves null and the page renders exactly as today.
    const railsPromise: Promise<ResolvedCheckoutRails | null> = isServer
      ? productPromise.then((p) =>
          p?.product?.id
            ? withDeadline<ResolvedCheckoutRails | null, null>(
                getResolvedCheckoutRails({
                  data: { domain: "store", items: [{ product_id: p.product.id, quantity: 1 }] },
                }).catch(() => null),
                1_200,
                null,
                "product.$slug rails",
              )
            : null,
        )
      : Promise.resolve(null);

    const product = await productPromise;
    const initialRails = await railsPromise;
    return { seo, product, initialRails };
  },
  head: ({ params, loaderData }) => {
    const url = `https://ilwirsports.app/product/${params.slug}`;
    const seoState = (loaderData as { seo?: ProductSeo | SeoDegraded } | undefined)?.seo;

    // Degraded read: a neutral, indexable head. Never "Unavailable" + noindex
    // for a product that may be live; a slow database must not de-index it.
    if (isSeoDegraded(seoState)) {
      return {
        meta: [
          { title: "ILWIR Store" },
          { property: "og:url", content: url },
          { property: "og:type", content: "product" },
        ],
        links: [{ rel: "canonical", href: url }],
      };
    }
    const seo = seoState as ProductSeo;

    // Not-found fallback: keep the page indexable-friendly for humans but
    // noindex so crawlers don't cache an empty product listing.
    if (!seo) {
      return {
        meta: [
          { title: "Unavailable — ILWIR Store" },
          { name: "description", content: "This product is no longer available." },
          { name: "robots", content: "noindex,follow" },
          { property: "og:url", content: url },
          { property: "og:type", content: "product" },
        ],
        links: [{ rel: "canonical", href: url }],
      };
    }

    const { title, description } = buildProductMeta(seo);
    const keywords = [
      "Muslim sportswear",
      "football kit Malaysia",
      "futsal kit Malaysia",
      "sportswear Malaysia",
      "sizes XS-6XL",
      ...seo.keywords,
    ].filter((keyword, index, all) => all.indexOf(keyword) === index);
    // Structured data must print the price the page OPENS on, not the
    // aggregate low. On a product whose opening pack is the badged tier (the
    // 5-in-1 set opens on the 2-set pack at MYR 69 while the cheapest is 39)
    // the aggregate low made product:price:amount disagree with the page.
    const price = ((seo.opening_price_cents ?? seo.min_price_cents) / 100).toFixed(2);
    // Fallback share image when a product has no gallery images yet — the
    // ILWIR site logo keeps social previews on-brand instead of a blank card.
    const DEFAULT_SHARE_IMAGE = "https://ilwirsports.app/og-default.jpg";
    // CRISP PREVIEW RULE (owner rule 2026-12-06): every product's og:image /
    // share preview uses the product's OWN original full-quality gallery image
    // (seo.image_url) served directly. No downscaling, no re-encoding, no size
    // caps, no designed-card overrides without the owner's explicit approval.
    // TEMPORARY EXCEPTIONS pending proper original gallery images: the four
    // products below keep their #396 JPEG cards until their galleries carry
    // full-quality originals - flag them in every og audit.
    const SHARE_IMAGE_OVERRIDES: Record<string, string> = {
      "ilwir-obsidian-energy":
        "https://ilwirsports.app/og/products/ilwir-obsidian-energy-1200x630.jpg",
      "relentless-3x-xp-30-days":
        "https://ilwirsports.app/og/products/relentless-3x-xp-30-days-1200x630.jpg",
      "momentum-2x-xp-24h":
        "https://ilwirsports.app/og/products/momentum-2x-xp-24h-1200x630.jpg",
      "ascend-2x-xp-7-days":
        "https://ilwirsports.app/og/products/ascend-2x-xp-7-days-1200x630.jpg",
    };
    const shareImage = SHARE_IMAGE_OVERRIDES[seo.slug] ?? seo.image_url ?? DEFAULT_SHARE_IMAGE;
    // D-341: the root layout advertises og:image:type image/jpeg for its own
    // default card. A PDP whose og:image is a .webp contradicted that. Derive
    // the type from the real asset extension and let it override the root.
    const shareImageType = (() => {
      const lower = shareImage.split("?")[0].toLowerCase();
      if (lower.endsWith(".webp")) return "image/webp";
      if (lower.endsWith(".png")) return "image/png";
      if (lower.endsWith(".avif")) return "image/avif";
      if (lower.endsWith(".gif")) return "image/gif";
      if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
      return null;
    })();

    // ONE shared per-kind builder (FR-019-05) — the same source the MCP
    // `validate_product_jsonld` tool uses, so emitted and validated graphs
    // cannot drift. Honest nodes only: no rating/review unless real data is
    // present, no FAQPage without authored FAQ, no shipping on a digital item.
    const graph = buildProductJsonLdGraph(
      {
        slug: seo.slug,
        title: seo.title,
        description: seo.description,
        currency: seo.currency,
        priceCents: seo.price_cents,
        minPriceCents: seo.min_price_cents,
        maxPriceCents: seo.max_price_cents,
        offerCount: seo.offer_count,
        totalStock: seo.total_stock,
        preorder: seo.preorder,
        imageUrl: seo.image_url,
        productKind: seo.product_kind,
        billingModel: seo.billing_model,
        externalUrl: seo.external_url,
        faq: seo.faq,
        ratingAverage: seo.rating_average,
        ratingCount: seo.rating_count,
        reviews: seo.reviews_sample.map((r) => ({
          rating: r.rating,
          author: r.author,
          createdAt: r.created_at,
          body: r.body,
        })),
      },
      { url },
    );

    const videoMime = (() => {
      if (!seo.video_url) return null;
      const lower = seo.video_url.split("?")[0].toLowerCase();
      if (lower.endsWith(".webm")) return "video/webm";
      if (lower.endsWith(".mov")) return "video/quicktime";
      return "video/mp4";
    })();

    const meta = [
      { title },
      { name: "description", content: description },
      { name: "keywords", content: keywords.join(", ") },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
      { property: "og:url", content: url },
      { property: "og:type", content: "product" },
      { property: "og:site_name", content: "ILWIR Store" },
      { property: "product:price:amount", content: price },
      { property: "product:price:currency", content: seo.currency },
      { property: "og:image", content: shareImage },
      { property: "og:image:secure_url", content: shareImage },
      { property: "og:image:alt", content: seo.title },
      { name: "twitter:image:alt", content: seo.title },
      ...(shareImageType ? [{ property: "og:image:type", content: shareImageType }] : []),
      { name: "twitter:image", content: shareImage },
      // Video-as-cover: emit og:video + twitter:player so FB/Twitter can
      // play the video inline; WhatsApp/Discord still get the poster card.
      ...(seo.video_url && videoMime
        ? [
            { property: "og:video", content: seo.video_url },
            { property: "og:video:secure_url", content: seo.video_url },
            { property: "og:video:type", content: videoMime },
            ...(seo.video_width
              ? [{ property: "og:video:width", content: String(seo.video_width) }]
              : []),
            ...(seo.video_height
              ? [{ property: "og:video:height", content: String(seo.video_height) }]
              : []),
            { name: "twitter:card", content: "player" },
            { name: "twitter:player", content: seo.video_url },
            { name: "twitter:player:stream", content: seo.video_url },
            { name: "twitter:player:stream:content_type", content: videoMime },
            ...(seo.video_width
              ? [{ name: "twitter:player:width", content: String(seo.video_width) }]
              : [{ name: "twitter:player:width", content: "1280" }]),
            ...(seo.video_height
              ? [{ name: "twitter:player:height", content: String(seo.video_height) }]
              : [{ name: "twitter:player:height", content: "720" }]),
          ]
        : [{ name: "twitter:card", content: "summary_large_image" }]),
      { name: "twitter:title", content: title },
      { name: "twitter:description", content: description },
      // 2026-12-15 (owner decision, via Main): the product route renders its
      // body client-side, so the AdSense crawler (Mediapartners-Google, which
      // does not run JavaScript) sees an essentially empty page for all six
      // products. Keep them out of the index until the route is server-
      // rendered; /store stays indexable and carries real content. This is the
      // LAST robots entry in the array on purpose: it previously read
      // index,follow here and silently overrode an earlier noindex tag.
      { name: "robots", content: "noindex,follow" },
    ];

    // LCP: the hero URL is already known from the SEO read, so start fetching
    // it from <head> instead of after the client-side product fetch. Same
    // srcset/sizes as the gallery <img> so the browser reuses the preload.
    // Only for an image-first product (a video cover's first still is not the LCP).
    // 2026-12-21: the preload used to carry a render-endpoint srcset. Storage
    // transforms are not enabled on this project, so that srcset only produced
    // 403s; the hero now preloads the stored object URL on its own.
    const heroPreload = seo.primary_media === "image" && seo.image_url
      ? [{
          rel: "preload",
          as: "image",
          href: seo.image_url,
          fetchPriority: "high" as const,
        }]
      : [];

    return {
      meta,
      links: [{ rel: "canonical", href: url }, ...heroPreload],
      scripts: [{ type: "application/ld+json", children: JSON.stringify(graph) }],
    };
  },
  component: ProductRoute,
});

function ProductRoute() {
  const loaderData = Route.useLoaderData();
  const { slug } = Route.useParams();
  const seo = loaderData?.seo;
  const initialProduct = loaderData?.product ?? null;
  const initialRails = (loaderData as { initialRails?: ResolvedCheckoutRails | null } | undefined)?.initialRails ?? null;
  return (
    <FeatureGate feature="store">
      {!seo ? (
        <ProductUnavailable />
      ) : (
        // A PDP render crash must degrade to a recoverable in-page card (never
        // the blank root error screen). The fallback surfaces error.message in
        // DEV builds so the exact throw is diagnosable, and the boundary
        // reports the stack — customers never see internal error text.
        <QueryErrorBoundary fallback={(reset, error) => <ProductErrorCard reset={reset} error={error} />}>
          <ProductDetail slug={slug} source="live" mode="real" initialProduct={initialProduct} initialRails={initialRails} />
        </QueryErrorBoundary>
      )}
    </FeatureGate>
  );
}

function ProductErrorCard({ reset, error }: { reset: () => void; error: Error }) {
  return (
    <div className="mx-auto max-w-md p-6 pt-16 text-center">
      <div className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-gold/10 ring-1 ring-gold/30">
        <ShoppingBag className="h-6 w-6 text-gold" />
      </div>
      <h1 className="mt-4 font-display text-2xl font-bold text-pearl">This piece hit a snag</h1>
      <p className="mt-2 text-sm text-mist">Try again, or head back to the store.</p>
      <div className="mt-6 flex flex-col gap-2">
        <button
          onClick={reset}
          className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-gold to-amber-400 px-6 text-sm font-semibold text-emerald-950 transition hover:from-amber-300 hover:to-gold"
        >
          <RefreshCw className="h-4 w-4" /> Try again
        </button>
        <Link
          to="/store"
          className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-full border border-border text-sm text-mist transition hover:text-gold"
        >
          Browse the store <ArrowRight className="h-4 w-4" />
        </Link>
      </div>
      {import.meta.env.DEV && error?.message && (
        <pre className="mt-6 max-h-24 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-black/40 p-3 text-left text-[10px] leading-snug text-mist">
          {error.message}
        </pre>
      )}
    </div>
  );
}
