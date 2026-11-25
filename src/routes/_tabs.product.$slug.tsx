import { EntityTemplateLayout } from "@/components/store/EntityTemplateLayout";
import { loadProductTemplate } from "@/lib/store/visual-template.loader";
import { loadStoreNavigation } from "@/lib/store/store-navigation.loader";
import { StoreNavigation } from "@/components/store/StoreNavigation";
import { entitySocialMeta, entitySocialImage } from "@/lib/store/entity-social-meta";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { RefreshCw, ArrowRight, ShoppingBag } from "lucide-react";
import { FeatureGate } from "@/components/feature/FeatureGate";
import { ProductDetail } from "@/components/store/ProductDetail";
import { ProductUnavailable } from "@/components/store/ProductUnavailable";
import { QueryErrorBoundary } from "@/components/QueryErrorBoundary";
import { getProductSeo, type ProductSeo } from "@/lib/store-public.functions";
import { fillProductSeo } from "@/lib/store/product-seo";
import { buildProductJsonLdGraph } from "@/lib/store/product-jsonld";
import { withDeadline } from "@/lib/ssr-deadline";
import {
  fetchLiveStorefrontProduct,
  storefrontProductKey,
} from "@/components/store/useStorefrontData";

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

type ProductMetaInput = Pick<NonNullable<ProductSeo>, "title" | "seo_title" | "seo_description"> &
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
    const navigationRead = loadStoreNavigation();
    const templateRead = loadProductTemplate(params.slug);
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
    const deadlineMs = typeof window === "undefined" ? 6_000 : 800;
    // In the browser, start the product read NOW, in parallel with SEO; the
    // PDP's useQuery (same key) picks up the in-flight request.
    if (typeof window !== "undefined") {
      const qc = (
        context as { queryClient?: { prefetchQuery: (o: unknown) => Promise<void> } } | undefined
      )?.queryClient;
      void qc?.prefetchQuery({
        queryKey: storefrontProductKey("live", params.slug),
        queryFn: () => fetchLiveStorefrontProduct(params.slug),
        staleTime: 0,
      });
    }
    try {
      const seo = await withDeadline<ProductSeo, SeoDegraded>(
        getProductSeo({ data: { slug: params.slug } }),
        deadlineMs,
        SEO_DEGRADED,
        "product.$slug seo",
      );
      const selection = await templateRead;
      return {
        seo,
        navigation: await navigationRead,
        template: seo ? (selection?.template ?? null) : null,
        templateEntity: selection?.entity ?? null,
      };
    } catch (err) {
      console.error("[product.$slug] seo loader degraded (PDP still mounts)", err);
      const selection = await templateRead;
      return {
        seo: SEO_DEGRADED,
        navigation: await navigationRead,
        template: selection?.template ?? null,
        templateEntity: selection?.entity ?? null,
      };
    }
  },
  head: ({ params, loaderData: loaded }) => {
    const loaderData = loaded?.seo;
    const url = `https://ilwirsports.app/product/${params.slug}`;

    // Degraded read: a neutral, indexable head. Never "Unavailable" + noindex
    // for a product that may be live; a slow database must not de-index it.
    if (isSeoDegraded(loaderData)) {
      return {
        meta: [
          { title: "ILWIR Store" },
          { property: "og:title", content: "ILWIR Store" },
          { property: "og:url", content: url },
          { property: "og:type", content: "product" },
          ...entitySocialMeta({
            title: "ILWIR Store",
            description: "Explore ILWIR SPORTS products and their current details.",
            image: null,
            alt: "ILWIR SPORTS",
          }),
        ],
        links: [{ rel: "canonical", href: url }],
      };
    }
    const seo = loaderData as ProductSeo;

    // Not-found fallback: keep the page indexable-friendly for humans but
    // noindex so crawlers don't cache an empty product listing.
    if (!seo) {
      return {
        meta: [
          { title: "Unavailable — ILWIR Store" },
          { name: "description", content: "This product is no longer available." },
          { name: "robots", content: "noindex,follow" },
          { property: "og:title", content: "Unavailable — ILWIR Store" },
          { property: "og:url", content: url },
          { property: "og:type", content: "product" },
          ...entitySocialMeta({
            title: "Unavailable — ILWIR Store",
            description: "This product is no longer available.",
            image: null,
            alt: "ILWIR SPORTS",
          }),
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
    const price = (seo.min_price_cents / 100).toFixed(2);
    // Fallback share image when a product has no gallery images yet — the
    // ILWIR site logo keeps social previews on-brand instead of a blank card.
    const shareImage = entitySocialImage(seo.image_url);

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
      ...entitySocialMeta({ title, description, image: shareImage, alt: seo.title }),
      { name: "robots", content: "index,follow" },
    ];

    return {
      meta,
      links: [{ rel: "canonical", href: url }],
      scripts: [{ type: "application/ld+json", children: JSON.stringify(graph) }],
    };
  },
  component: ProductRoute,
});

function ProductRoute() {
  const { seo: loaderData, navigation, template, templateEntity } = Route.useLoaderData();
  const { slug } = Route.useParams();
  return (
    <FeatureGate feature="store">
      {!loaderData ? (
        <ProductUnavailable />
      ) : (
        // A PDP render crash must degrade to a recoverable in-page card (never
        // the blank root error screen). The fallback surfaces error.message in
        // DEV builds so the exact throw is diagnosable, and the boundary
        // reports the stack — customers never see internal error text.
        <QueryErrorBoundary
          fallback={(reset, error) => <ProductErrorCard reset={reset} error={error} />}
        >
          <StoreNavigation initialNavigation={navigation} placement="header" />
          <EntityTemplateLayout
            entity={
              templateEntity ?? {
                kind:
                  !isSeoDegraded(loaderData) && loaderData?.product_kind === "digital_download"
                    ? "digital_product"
                    : "product",
                slug,
              }
            }
            template={template}
          >
            <ProductDetail slug={slug} source="live" mode="real" />
          </EntityTemplateLayout>
          <StoreNavigation initialNavigation={navigation} placement="footer" />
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
