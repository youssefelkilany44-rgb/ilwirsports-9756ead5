import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireAdmin, guardError, errorResult, jsonResult } from "./_admin";
import { validateJsonLd, validateHtmlJsonLd } from "@/lib/seo-jsonld-validate";
import {
  buildProductJsonLdGraph,
  type ProductJsonLdProduct,
  type ProductJsonLdReview,
} from "@/lib/store/product-jsonld";

/**
 * Normalise a loose product row into the shared builder's input. Only real
 * fields are read; missing ones fall back to honest defaults (0 stock, no
 * reviews) rather than invented values.
 */
function normaliseProductRow(row: Record<string, unknown>): ProductJsonLdProduct {
  const pick = (...keys: string[]): unknown => {
    for (const key of keys) if (row[key] !== undefined && row[key] !== null) return row[key];
    return undefined;
  };
  const priceCents = Number(pick("price_cents", "priceCents") ?? 0) || 0;
  const variants = Array.isArray(row.product_variants) ? (row.product_variants as any[]) : [];
  const variantPrices = variants
    .map((variant) => Number(variant?.price_cents))
    .filter((price) => Number.isFinite(price) && price >= 0);
  const faq = Array.isArray(row.faq)
    ? (row.faq as any[])
        .filter((f) => f && typeof f.q === "string" && typeof f.a === "string")
        .map((f) => ({ q: String(f.q), a: String(f.a) }))
    : null;
  const reviews = Array.isArray(row.reviews)
    ? (row.reviews as any[])
        .filter((r) => r && typeof r.rating === "number")
        .map(
          (r): ProductJsonLdReview => ({
            rating: Number(r.rating),
            author: String(r.author ?? r.display_name ?? "ILWIR player"),
            createdAt: String(r.created_at ?? ""),
            body: r.body ?? null,
          }),
        )
    : null;
  return {
    slug: String(pick("slug") ?? ""),
    title: String(pick("title") ?? ""),
    description: (pick("description") as string | null) ?? null,
    currency: String(pick("currency") ?? "MYR").toUpperCase(),
    priceCents,
    minPriceCents: variantPrices.length > 0 ? Math.min(...variantPrices) : priceCents,
    maxPriceCents: variantPrices.length > 0 ? Math.max(...variantPrices) : priceCents,
    offerCount: Math.max(1, variantPrices.length),
    totalStock: Number(pick("total_stock", "totalStock") ?? 0) || 0,
    preorder: Boolean(pick("preorder")),
    imageUrl: (pick("image_url", "imageUrl") as string | null) ?? null,
    productKind: (pick("product_kind", "productKind") as string | null) ?? null,
    billingModel: (pick("billing_model", "billingModel") as string | null) ?? null,
    externalUrl: (pick("external_url", "externalUrl") as string | null) ?? null,
    faq,
    ratingAverage: typeof row.rating_average === "number" ? row.rating_average : null,
    ratingCount: Number(pick("rating_count", "ratingCount") ?? 0) || 0,
    reviews,
  };
}

export default defineTool({
  name: "validate_product_jsonld",
  title: "Validate JSON-LD (and FAQPage honesty)",
  description:
    "Validate JSON-LD for schema.org completeness (Product/Offer, SportsClub/Event/Person/BreadcrumbList/FAQPage). Also flags honesty warnings when a FAQPage is emitted with no authored questions. Accepts a raw JSON-LD object/string OR full HTML with <script type=application/ld+json> blocks, OR a `product` row which is built with the SAME per-kind builder the PDP uses (one source of truth). Admin only.",
  inputSchema: {
    json: z
      .union([z.string(), z.record(z.any()), z.array(z.any())])
      .optional()
      .describe("JSON-LD payload (object, array of objects, or JSON string)."),
    html: z.string().optional().describe("Full HTML containing one or more ld+json script tags."),
    product: z
      .record(z.any())
      .optional()
      .describe(
        "A product row. When given, the canonical per-kind JSON-LD is built with the shared builder and validated.",
      ),
    url: z
      .string()
      .optional()
      .describe("Canonical product URL used when building from `product`."),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ json, html, product, url }, ctx) => {
    const guard = await requireAdmin(ctx);
    if (!guard.ok) return guardError(guard);
    if (!json && !html && !product) return errorResult("Provide `json`, `html` or `product`.");

    // `product` wins: build the canonical graph with the shared builder, then
    // validate exactly what the PDP would emit.
    let payload: unknown = json;
    let builtFrom: "product" | undefined;
    if (product) {
      // A row with no numeric price must not be read as a free product: the normaliser would default it to 0.
      const rawRow = product as Record<string, unknown>;
      const rawPrice = rawRow.price_cents ?? rawRow.priceCents;
      if (typeof rawPrice !== "number" || !Number.isFinite(rawPrice)) {
        return jsonResult(
          {
            ok: false,
            builtFrom: "product",
            validatedTypes: [],
            errors: [
              {
                severity: "error" as const,
                type: "Offer",
                missing: ["price_cents"],
                detail: "The product row has no price. Nothing was filled in.",
              },
            ],
            warnings: [],
            blockingErrorCount: 1,
            acknowledgeableWarningCount: 0,
          },
          "validation",
        );
      }
      const normalised = normaliseProductRow(rawRow);
      const canonicalUrl = url ?? `https://ilwirsports.app/product/${normalised.slug}`;
      payload = buildProductJsonLdGraph(normalised, { url: canonicalUrl });
      builtFrom = "product";
    }

    const result = html && !builtFrom ? validateHtmlJsonLd(html) : validateJsonLd(payload as any);

    const errors = result.errors.map((e) => ({ severity: "error" as const, ...e }));
    const warnings: Array<{
      severity: "warning";
      type: string;
      missing: string[];
      detail?: string;
    }> = [];

    // Flatten `@graph` documents so honesty checks see every typed node.
    const flat = Array.isArray(payload) ? payload : payload ? [payload] : [];
    const nodes = flat.flatMap((node) => {
      if (node && typeof node === "object" && Array.isArray((node as any)["@graph"])) {
        return (node as any)["@graph"] as unknown[];
      }
      return [node];
    });

    // Product offers must state a price. The shared validator has no Product rule, so the check is made here.
    for (const node of nodes) {
      if (!node || typeof node !== "object" || (node as any)["@type"] !== "Product") continue;
      const offers = [(node as any).offers].flat().filter((o: any) => o && typeof o === "object");
      if (offers.length === 0 || offers.some((o: any) => o.price == null && o.lowPrice == null && o.priceSpecification == null)) {
        errors.push({
          severity: "error" as const,
          type: "Offer",
          missing: ["price"],
          detail: "An Offer states no price. Nothing was filled in.",
        });
      }
    }

    // FAQPage honesty: emitted with no real Q/A pairs.
    for (const node of nodes) {
      if (node && typeof node === "object") {
        const t = (node as any)["@type"];
        const isFaq = t === "FAQPage" || (Array.isArray(t) && t.includes("FAQPage"));
        if (isFaq) {
          const items = (node as any).mainEntity;
          if (!Array.isArray(items) || items.length === 0) {
            warnings.push({
              severity: "warning",
              type: "FAQPage",
              missing: ["authored-questions"],
              detail:
                "FAQPage emitted without any authored Q/A pairs — remove the JSON-LD or add real content.",
            });
          }
        }
      }
    }

    return jsonResult(
      {
        ok: errors.length === 0,
        builtFrom: builtFrom ?? "payload",
        validatedTypes: result.validatedTypes,
        errors,
        warnings,
        blockingErrorCount: errors.length,
        acknowledgeableWarningCount: warnings.length,
      },
      "validation",
    );
  },
});
