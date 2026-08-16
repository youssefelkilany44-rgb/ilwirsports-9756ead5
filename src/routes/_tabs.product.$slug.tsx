import { createFileRoute } from "@tanstack/react-router";
import { FeatureGate } from "@/components/feature/FeatureGate";
import { ProductDetail } from "@/components/store/ProductDetail";
import { ProductUnavailable } from "@/components/store/ProductUnavailable";
import { getProductSeo, type ProductSeo } from "@/lib/store-public.functions";

export function buildProductMeta(seo: Pick<NonNullable<ProductSeo>, "title" | "seo_title" | "seo_description">): {
  title: string;
  description: string;
} {
  const seoTitleTrimmed = seo.seo_title?.trim();
  const seoDescTrimmed = seo.seo_description?.trim();

  const title =
    seoTitleTrimmed && seoTitleTrimmed.length > 0
      ? seoTitleTrimmed
      : `${seo.title} — Muslim Football & Futsal Kit · Sizes XS–6XL | ILWIR Sports`;

  const description =
    seoDescTrimmed && seoDescTrimmed.length > 0
      ? seoDescTrimmed
      : `${seo.title} — Muslim sportswear for football and futsal in Malaysia, with sizes XS-6XL.`;

  return { title, description };
}

// FAQPage JSON-LD is only emitted when the admin has authored real
// product-specific FAQ (Google rich-result guidelines forbid generic
// fallback copy being advertised as product FAQ).

// Compile-time schema-shape guard for the JSON-LD emitted below.
// `satisfies` fails the typecheck if any required key is missing or mistyped.
type LdOffer = {
  "@type": "Offer";
  url: string;
  priceCurrency: string;
  price: string;
  availability: `https://schema.org/${"InStock" | "OutOfStock" | "PreOrder"}`;
};
type LdAggregateOffer = {
  "@type": "AggregateOffer";
  url: string;
  priceCurrency: string;
  lowPrice: string;
  highPrice: string;
  offerCount: number;
  availability: `https://schema.org/${"InStock" | "OutOfStock" | "PreOrder"}`;
};
type LdAggregateRating = {
  "@type": "AggregateRating";
  ratingValue: string;
  reviewCount: number;
  bestRating: "5";
  worstRating: "1";
};
type LdReview = {
  "@type": "Review";
  reviewRating: { "@type": "Rating"; ratingValue: string; bestRating: "5"; worstRating: "1" };
  author: { "@type": "Person"; name: string };
  datePublished: string;
  reviewBody?: string;
};
type LdProduct = {
  "@type": "Product";
  "@id": string;
  name: string;
  url: string;
  description?: string;
  image?: string;
  sku?: string;
  brand: { "@type": "Brand"; name: string };
  offers: LdOffer | LdAggregateOffer;
  aggregateRating?: LdAggregateRating;
  review?: LdReview[];
};
type LdListItem = { "@type": "ListItem"; position: number; name: string; item: string };
type LdBreadcrumb = { "@type": "BreadcrumbList"; "@id": string; itemListElement: LdListItem[] };
type LdQuestion = {
  "@type": "Question";
  name: string;
  acceptedAnswer: { "@type": "Answer"; text: string };
};
type LdFaq = { "@type": "FAQPage"; "@id": string; mainEntity: LdQuestion[] };
type LdGraph = {
  "@context": "https://schema.org";
  "@graph": Array<LdProduct | LdBreadcrumb | LdFaq>;
};

export const Route = createFileRoute("/_tabs/product/$slug")({
  loader: ({ params }) => getProductSeo({ data: { slug: params.slug } }),
  head: ({ params, loaderData }) => {
    const url = `https://ilwirsports.app/product/${params.slug}`;
    const seo = loaderData as ProductSeo;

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
    const price = (seo.min_price_cents / 100).toFixed(2);
    const highPrice = (seo.max_price_cents / 100).toFixed(2);
    const availability = seo.preorder
      ? "https://schema.org/PreOrder"
      : seo.total_stock > 0
        ? "https://schema.org/InStock"
        : "https://schema.org/OutOfStock";
    // Fallback share image when a product has no gallery images yet — the
    // ILWIR site logo keeps social previews on-brand instead of a blank card.
    const DEFAULT_SHARE_IMAGE = "https://ilwirsports.app/og-default.jpg";
    const shareImage = seo.image_url ?? DEFAULT_SHARE_IMAGE;

    // Honest FAQPage: only emit the JSON-LD node when the admin has
    // authored real product-specific FAQ. Generic fallback copy is fine
    // for the on-page accordion but must NOT be advertised to Google as
    // if it were product FAQ (violates rich-result guidelines).
    const realFaq = seo.faq && seo.faq.length > 0 ? seo.faq : null;

    const productNode: LdProduct = {
      "@type": "Product",
      "@id": `${url}#product`,
      name: seo.title,
      url,
      description: seo.description ?? undefined,
      image: seo.image_url ?? undefined,
      sku: seo.slug,
      brand: { "@type": "Brand", name: "ILWIR" },
      offers: {
        "@type": "AggregateOffer",
        url,
        priceCurrency: seo.currency,
        lowPrice: price,
        highPrice,
        offerCount: seo.offer_count,
        availability,
      },
    };

    // CH2: honest AggregateRating + Review nodes — ONLY when real reviews exist.
    // Uses the true average (no rounding up), so Google shows what players said.
    if (seo.rating_count > 0 && seo.rating_average != null) {
      productNode.aggregateRating = {
        "@type": "AggregateRating",
        ratingValue: seo.rating_average.toFixed(1),
        reviewCount: seo.rating_count,
        bestRating: "5",
        worstRating: "1",
      };
      if (seo.reviews_sample.length > 0) {
        productNode.review = seo.reviews_sample.map((r) => ({
          "@type": "Review",
          reviewRating: {
            "@type": "Rating",
            ratingValue: String(r.rating),
            bestRating: "5",
            worstRating: "1",
          },
          author: { "@type": "Person", name: r.author },
          datePublished: r.created_at,
          ...(r.body ? { reviewBody: r.body } : {}),
        }));
      }
    }

    const graphNodes: Array<LdProduct | LdBreadcrumb | LdFaq> = [
      productNode,
      {
        "@type": "BreadcrumbList",
        "@id": `${url}#crumbs`,
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Home", item: "https://ilwirsports.app/" },
          {
            "@type": "ListItem",
            position: 2,
            name: "Store",
            item: "https://ilwirsports.app/store",
          },
          { "@type": "ListItem", position: 3, name: seo.title, item: url },
        ],
      },
    ];
    if (realFaq) {
      graphNodes.push({
        "@type": "FAQPage",
        "@id": `${url}#faq`,
        mainEntity: realFaq.map((f: { q: string; a: string }) => ({
          "@type": "Question",
          name: f.q,
          acceptedAnswer: { "@type": "Answer", text: f.a },
        })),
      });
    }
    const graph = {
      "@context": "https://schema.org",
      "@graph": graphNodes,
    } satisfies LdGraph;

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
  const loaderData = Route.useLoaderData();
  const { slug } = Route.useParams();
  return (
    <FeatureGate feature="store">
      {!loaderData ? (
        <ProductUnavailable />
      ) : (
        <ProductDetail slug={slug} source="live" mode="real" />
      )}
    </FeatureGate>
  );
}
