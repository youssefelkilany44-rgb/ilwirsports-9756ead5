import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  AGENT_PRODUCT_IMPORT_VERSION,
  ProductImportValidationError,
  isSafePublicImportUrl,
  parseAgentProductJson,
} from "@/lib/product-import-agent-json";
import { normalizeImportedProduct, buildImportDraftRow } from "@/lib/product-import-normalize";

const source = "https://supplier.example/catalog/verified-shirt";
const fixture = (more: Record<string, unknown> = {}) =>
  JSON.stringify({
    schema_version: AGENT_PRODUCT_IMPORT_VERSION,
    source: { url: source },
    products: [
      {
        title: "Verified training shirt",
        description: "Source-backed description",
        price_cents: 7250,
        currency: "MYR",
        images: ["https://supplier.example/image.jpg"],
        variants: [{ sku: "SHIRT-XL", size: "XL", stock: 7, price_cents: 6900 }],
        ...more,
      },
    ],
  });
const issues = (fn: () => unknown) => {
  try {
    fn();
    return [] as { path: string; code: string }[];
  } catch (error) {
    if (!(error instanceof ProductImportValidationError)) throw error;
    return error.issues;
  }
};

describe("Spec037 A04/A05/A10 structured agent import authority", () => {
  it("accepts v1 sourced facts, but retail price and sellable stock stay zero in private draft", () => {
    const [sourceRow] = parseAgentProductJson(fixture());
    expect(sourceRow.variants[0]).toMatchObject({ sku: "SHIRT-XL", stock: 7 });
    const normalized = normalizeImportedProduct({
      url: sourceRow.source_url,
      title: sourceRow.title,
      description: sourceRow.description,
      price_cents: sourceRow.price_cents,
      currency: sourceRow.currency,
      brand: sourceRow.brand,
      images: sourceRow.images,
      product_type: null,
      gtin: null,
      mpn: null,
      variants: sourceRow.variants.map((v) => ({
        ...v,
        gtin: v.gtin ?? null,
        mpn: v.mpn ?? null,
      })),
    });
    const row = buildImportDraftRow(normalized, "abcdefgh");
    expect(row).toMatchObject({
      price_cents: 0,
      is_active: false,
    });
    expect(normalized.variants[0].stockClaim).toBe(7);
    expect(normalized.variants[0].supplierPriceCents).toBe(6900);
    expect(normalized.supplierPriceCents).toBe(7250);
    expect(normalized.publishBlockers.length).toBeGreaterThan(0);
    expect(JSON.stringify(row.metadata)).toContain("7250");
  });

  it("reports a version mismatch with exact field path", () => {
    const wrong = fixture().replace(AGENT_PRODUCT_IMPORT_VERSION, "ilwir.product-import.v999");
    expect(issues(() => parseAgentProductJson(wrong))).toContainEqual(
      expect.objectContaining({
        path: "$.schema_version",
        code: "unsupported_version",
      }),
    );
  });

  it("rejects an agent attempting to publish as part of ingestion", () => {
    const payload = JSON.parse(fixture());
    payload.publish = true;
    expect(issues(() => parseAgentProductJson(JSON.stringify(payload)))).toContainEqual(
      expect.objectContaining({ path: "$.publish", code: "publication_forbidden" }),
    );
  });

  it("rejects duplicate SKU across products, including case variants", () => {
    const json = JSON.parse(fixture());
    json.products.push({
      title: "Another item",
      source_url: source,
      variants: [{ sku: "shirt-xl" }],
    });
    expect(issues(() => parseAgentProductJson(JSON.stringify(json)))).toContainEqual(
      expect.objectContaining({
        path: "$.products[1].variants[0].sku",
        code: "duplicate_sku",
      }),
    );
  });

  it.each([
    [{ stock: -1 }, "stock", "invalid_stock"],
    [{ stock: 1.5 }, "stock", "invalid_stock"],
    [{ price_cents: -3 }, "price_cents", "invalid_cents"],
    [{ raw_options: { fabric: 3 } }, "raw_options", "invalid_options"],
  ])("rejects invalid variant field %s", (variant, field, code) => {
    expect(issues(() => parseAgentProductJson(fixture({ variants: [variant] })))).toContainEqual(
      expect.objectContaining({ path: "$.products[0].variants[0]." + field, code }),
    );
  });

  it("rejects malformed arrays instead of quietly accepting no media/variants", () => {
    expect(
      issues(() => parseAgentProductJson(fixture({ variants: { sku: "unsafe" } }))),
    ).toContainEqual(
      expect.objectContaining({ path: "$.products[0].variants", code: "invalid_variants" }),
    );
    expect(
      issues(() => parseAgentProductJson(fixture({ images: { url: source } }))),
    ).toContainEqual(
      expect.objectContaining({ path: "$.products[0].images", code: "invalid_media" }),
    );
  });

  it("rejects unsafe source and image paths, without fetching them", () => {
    expect(isSafePublicImportUrl("https://127.0.0.1/a")).toBe(false);
    expect(isSafePublicImportUrl("https://intranet.local/a")).toBe(false);
    expect(isSafePublicImportUrl("https://supplier.example/kit?api_key=SECRET")).toBe(false);
    expect(isSafePublicImportUrl("https://supplier.example/kit?authToken=SECRET")).toBe(false);
    expect(isSafePublicImportUrl("https://supplier.example/kit#access_token=SECRET")).toBe(false);
    expect(isSafePublicImportUrl("https://100.64.0.1/metadata")).toBe(false);
    expect(isSafePublicImportUrl("https://supplier.example:8080/a")).toBe(false);
    expect(isSafePublicImportUrl("https://fctraining.example/kit")).toBe(true);
    expect(
      issues(() =>
        parseAgentProductJson(fixture({ source_url: "https://169.254.169.254/latest" })),
      ),
    ).toContainEqual(
      expect.objectContaining({ path: "$.products[0].source_url", code: "unsafe_url" }),
    );
    expect(
      issues(() => parseAgentProductJson(fixture({ images: ["https://localhost/private"] }))),
    ).toContainEqual(
      expect.objectContaining({ path: "$.products[0].images[0]", code: "unsafe_media" }),
    );
  });

  it("does not invent missing supplier price, stock or variants", () => {
    const [row] = parseAgentProductJson(
      fixture({
        price_cents: null,
        images: [],
        variants: [{ sku: null, stock: null, price_cents: null }],
      }),
    );
    expect(row.price_cents).toBeNull();
    expect(row.variants[0].stock).toBeNull();
    expect(row.variants[0].price_cents).toBeNull();
  });

  it("both admin entrances use canonical draft service and preserve variant claims", () => {
    const dedicated = readFileSync(
      resolve(process.cwd(), "src/routes/admin.store.import.tsx"),
      "utf8",
    );
    const quick = readFileSync(
      resolve(process.cwd(), "src/routes/admin.store.products/-import-sources-panel.tsx"),
      "utf8",
    );
    const backend = readFileSync(
      resolve(process.cwd(), "src/lib/product-import.functions.ts"),
      "utf8",
    );
    expect(dedicated).toContain("useServerFn(saveImportDraft)");
    expect(dedicated).toContain("variants: n.variants.map");
    expect(quick).not.toContain("upsertProduct");
    expect(quick).toContain("useServerFn(saveImportDraft)");
    expect(quick).toContain("useServerFn(saveStructuredAgentImportDraft)");
    expect(quick).toContain("datasetMediaRights && Array.isArray(it.images)");
    expect(quick).toContain("singleMediaRights");
    expect(backend).toMatch(
      /saveStructuredAgentImportDraft[\s\S]{0,170}\.middleware\(\[requireSupabaseAuth\]\)/,
    );
    expect(backend).toMatch(/parseAgentProductJson\(data\.rawJson\)/);
    expect(backend).toMatch(
      /const draft = await insertImportDraft\(userId, normalized, data\.requestId\)/,
    );
    expect(backend).toContain("persistImportDraft");
    expect(backend).toContain("await assertStoreStaff(userId)");
  });
});
