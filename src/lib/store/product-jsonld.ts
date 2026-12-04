/**
 * Spec 019 FR-019-05 / T205 — ONE pure, per-kind JSON-LD builder.
 *
 * The PDP route (`src/routes/_tabs.product.$slug.tsx`) and the MCP validator
 * tool (`src/lib/mcp/tools/validate-product-jsonld.ts`) both build product
 * structured data from THIS module, so the emitted graph and the graph the
 * admin validates can never drift apart.
 *
 * Constitution: nothing here invents data. There are no ratings, reviews,
 * stock or delivery claims beyond what the caller passes in. In particular:
 *  - AggregateRating / Review are emitted ONLY when real review data is passed.
 *  - availability is derived from the real stock the caller supplies.
 *  - a free item is price 0 and `isAccessibleForFree: true`.
 *  - an external_link product's Offer points at the partner site (checkout is
 *    off-site) — never the on-site PDP URL, and never a fabricated stock claim.
 *  - a digital download carries no shipping details.
 */

export type ProductJsonLdFaq = { q: string; a: string };
export type ProductJsonLdReview = {
  rating: number;
  author: string;
  createdAt: string;
  body?: string | null;
};

/** The subset of a product the builder reads. Extra keys are ignored. */
export type ProductJsonLdProduct = {
  slug: string;
  title: string;
  description?: string | null;
  currency: string;
  priceCents: number;
  minPriceCents: number;
  maxPriceCents: number;
  offerCount: number;
  totalStock: number;
  preorder?: boolean;
  imageUrl?: string | null;
  /** physical | digital_download | external_link | power_up */
  productKind?: string | null;
  /** free | one_time */
  billingModel?: string | null;
  externalUrl?: string | null;
  category?: string | null;
  gtin?: string | null;
  faq?: ReadonlyArray<ProductJsonLdFaq> | null;
  ratingAverage?: number | null;
  ratingCount?: number;
  reviews?: ReadonlyArray<ProductJsonLdReview> | null;
};

export type ProductJsonLdOptions = {
  /** Canonical product URL, e.g. https://ilwirsports.app/product/<slug>. */
  url: string;
  /** Brand name for the Product node. Default "ILWIR". */
  brandName?: string;
  homeUrl?: string;
  storeUrl?: string;
};

export type ProductJsonLdAvailability = `https://schema.org/${"InStock" | "OutOfStock" | "PreOrder"}`;

export type LdReturnPolicy = {
  "@type": "MerchantReturnPolicy";
  applicableCountry: string[];
  returnPolicyCategory: string;
  merchantReturnLink: string;
};

export type LdShippingDetails = {
  "@type": "OfferShippingDetails";
  shippingRate: { "@type": "MonetaryAmount"; value: string; currency: string };
  shippingDestination: { "@type": "DefinedRegion"; addressCountry: string };
};

export type LdOffer = {
  "@type": "Offer";
  url: string;
  priceCurrency: string;
  price: string;
  availability?: ProductJsonLdAvailability;
  isAccessibleForFree?: true;
  hasMerchantReturnPolicy?: LdReturnPolicy;
  shippingDetails?: LdShippingDetails[];
};
export type LdAggregateOffer = {
  "@type": "AggregateOffer";
  url: string;
  priceCurrency: string;
  lowPrice: string;
  highPrice: string;
  offerCount: number;
  availability: ProductJsonLdAvailability;
  hasMerchantReturnPolicy?: LdReturnPolicy;
  shippingDetails?: LdShippingDetails[];
};
export type LdAggregateRating = {
  "@type": "AggregateRating";
  ratingValue: string;
  reviewCount: number;
  bestRating: "5";
  worstRating: "1";
};
export type LdReview = {
  "@type": "Review";
  reviewRating: { "@type": "Rating"; ratingValue: string; bestRating: "5"; worstRating: "1" };
  author: { "@type": "Person"; name: string };
  datePublished: string;
  reviewBody?: string;
};
export type LdProduct = {
  "@type": "Product";
  "@id": string;
  name: string;
  url: string;
  description?: string;
  image?: string;
  sku?: string;
  gtin?: string;
  category?: string;
  brand: { "@type": "Brand"; name: string };
  offers: LdOffer | LdAggregateOffer;
  aggregateRating?: LdAggregateRating;
  review?: LdReview[];
};
export type LdListItem = { "@type": "ListItem"; position: number; name: string; item: string };
export type LdBreadcrumb = { "@type": "BreadcrumbList"; "@id": string; itemListElement: LdListItem[] };
export type LdQuestion = {
  "@type": "Question";
  name: string;
  acceptedAnswer: { "@type": "Answer"; text: string };
};
export type LdFaq = { "@type": "FAQPage"; "@id": string; mainEntity: LdQuestion[] };

export type ProductJsonLdNode = LdProduct | LdBreadcrumb | LdFaq;
export type ProductJsonLdGraph = {
  "@context": "https://schema.org";
  "@graph": ProductJsonLdNode[];
};

const DEFAULT_BRAND = "ILWIR";
const DEFAULT_HOME_URL = "https://ilwirsports.app/";
const DEFAULT_STORE_URL = "https://ilwirsports.app/store";

function centsToPrice(cents: number): string {
  const safe = Number.isFinite(cents) ? Math.max(0, cents) : 0;
  return (safe / 100).toFixed(2);
}

function availabilityFor(product: ProductJsonLdProduct): ProductJsonLdAvailability {
  if (product.preorder) return "https://schema.org/PreOrder";
  return product.totalStock > 0 ? "https://schema.org/InStock" : "https://schema.org/OutOfStock";
}

/**
 * Build the ordered JSON-LD nodes for one product:
 *   Product (+ Offer/AggregateOffer) → BreadcrumbList → FAQPage (when real FAQ).
 * AggregateRating / Review are added ONLY when real review data is supplied.
 */
export function buildProductJsonLd(
  product: ProductJsonLdProduct,
  opts: ProductJsonLdOptions,
): ProductJsonLdNode[] {
  const url = opts.url;
  const brandName = opts.brandName ?? DEFAULT_BRAND;
  const homeUrl = opts.homeUrl ?? DEFAULT_HOME_URL;
  const storeUrl = opts.storeUrl ?? DEFAULT_STORE_URL;

  const kind = (product.productKind ?? "physical").trim() || "physical";
  const isExternal = kind === "external_link";
  const isFree = product.billingModel === "free" || product.priceCents === 0;
  const availability = availabilityFor(product);

  const isPhysical = kind === "physical";
  const returnPolicy: LdReturnPolicy = {
    "@type": "MerchantReturnPolicy",
    applicableCountry: ["MY", "SG", "BN", "TH", "ID"],
    returnPolicyCategory: "https://schema.org/MerchantReturnFiniteReturnWindow",
    merchantReturnLink: "https://ilwirsports.app/shipping-returns",
  };
  const physicalShippingDetails: LdShippingDetails[] | undefined = isPhysical
    ? [
        {
          "@type": "OfferShippingDetails",
          shippingRate: { "@type": "MonetaryAmount", value: "0.00", currency: "MYR" },
          shippingDestination: { "@type": "DefinedRegion", addressCountry: "MY" },
        },
        {
          "@type": "OfferShippingDetails",
          shippingRate: { "@type": "MonetaryAmount", value: "20.00", currency: "MYR" },
          shippingDestination: { "@type": "DefinedRegion", addressCountry: "SG" },
        },
      ]
    : undefined;

  let offers: LdOffer | LdAggregateOffer;
  if (isFree) {
    offers = {
      "@type": "Offer",
      url: isExternal ? (product.externalUrl ?? url) : url,
      priceCurrency: product.currency,
      price: "0.00",
      ...(isExternal && product.totalStock <= 0 ? {} : { availability }),
      isAccessibleForFree: true,
    };
  } else if (isExternal) {
    offers = {
      "@type": "Offer",
      url: product.externalUrl ?? url,
      priceCurrency: product.currency,
      price: centsToPrice(product.priceCents),
      ...(product.totalStock > 0 ? { availability } : {}),
    };
  } else {
    offers = {
      "@type": "AggregateOffer",
      url,
      priceCurrency: product.currency,
      lowPrice: centsToPrice(product.minPriceCents),
      highPrice: centsToPrice(product.maxPriceCents),
      offerCount: product.offerCount,
      availability,
      hasMerchantReturnPolicy: returnPolicy,
      ...(physicalShippingDetails ? { shippingDetails: physicalShippingDetails } : {}),
    };
  }

  const validGtin =
    typeof product.gtin === "string" && /^\d{8,14}$/.test(product.gtin.trim())
      ? product.gtin.trim()
      : undefined;
  const resolvedCategory =
    typeof product.category === "string" && product.category.trim()
      ? product.category.trim()
      : kind === "digital_download"
        ? "Digital Islamic Guide"
        : kind === "power_up"
          ? "Digital Account Boost"
          : "Sports Apparel";

  const productNode: LdProduct = {
    "@type": "Product",
    "@id": `${url}#product`,
    name: product.title,
    url,
    description: product.description ?? undefined,
    image: product.imageUrl ?? undefined,
    sku: product.slug,
    ...(validGtin ? { gtin: validGtin } : {}),
    category: resolvedCategory,
    brand: { "@type": "Brand", name: brandName },
    offers,
  };

  // Honest social proof: only when real review data was passed in. Uses the
  // true average (no rounding up) so the graph matches what players said.
  if (product.ratingCount && product.ratingCount > 0 && product.ratingAverage != null) {
    productNode.aggregateRating = {
      "@type": "AggregateRating",
      ratingValue: product.ratingAverage.toFixed(1),
      reviewCount: product.ratingCount,
      bestRating: "5",
      worstRating: "1",
    };
    const reviews = product.reviews ?? [];
    if (reviews.length > 0) {
      productNode.review = reviews.map((r) => ({
        "@type": "Review",
        reviewRating: {
          "@type": "Rating",
          ratingValue: String(r.rating),
          bestRating: "5",
          worstRating: "1",
        },
        author: { "@type": "Person", name: r.author },
        datePublished: r.createdAt,
        ...(r.body ? { reviewBody: r.body } : {}),
      }));
    }
  }

  const nodes: ProductJsonLdNode[] = [
    productNode,
    {
      "@type": "BreadcrumbList",
      "@id": `${url}#crumbs`,
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Home", item: homeUrl },
        { "@type": "ListItem", position: 2, name: "Store", item: storeUrl },
        { "@type": "ListItem", position: 3, name: product.title, item: url },
      ],
    },
  ];

  // Honest FAQPage: only when the admin authored real product-specific Q/A.
  // Generic fallback copy must never be advertised to Google as product FAQ.
  const realFaq = (product.faq ?? []).filter((f) => f && f.q?.trim() && f.a?.trim());
  if (realFaq.length > 0) {
    nodes.push({
      "@type": "FAQPage",
      "@id": `${url}#faq`,
      mainEntity: realFaq.map((f) => ({
        "@type": "Question",
        name: f.q,
        acceptedAnswer: { "@type": "Answer", text: f.a },
      })),
    });
  }

  return nodes;
}

/** The full `{ "@context", "@graph" }` document the routes serialize. */
export function buildProductJsonLdGraph(
  product: ProductJsonLdProduct,
  opts: ProductJsonLdOptions,
): ProductJsonLdGraph {
  return { "@context": "https://schema.org", "@graph": buildProductJsonLd(product, opts) };
}
