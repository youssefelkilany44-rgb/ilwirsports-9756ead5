// 025 S008 — validate_product_jsonld tool handler. Real handler, real schema builder and real validator; only the
// admin guard is stubbed. The tool is read-only, so the tests only read its returned verdict.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import tool from "@/lib/mcp/tools/validate-product-jsonld";

const h = vi.hoisted(() => ({
  requireAdmin: vi.fn(async (): Promise<any> => ({ ok: true, userId: "admin-1" })),
}));

vi.mock("@/lib/mcp/tools/_admin", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/mcp/tools/_admin")>();
  return { ...real, requireAdmin: h.requireAdmin };
});

const PRODUCT_ROW = {
  slug: "trail-boot",
  title: "Trail Boot",
  description: "A trail boot for the club.",
  currency: "MYR",
  price_cents: 25900,
  total_stock: 12,
  image_url: "https://ilwirsports.app/img/trail-boot.webp",
  product_kind: "physical",
  billing_model: null,
};

async function run(input: Record<string, unknown>) {
  const parsed = z.object((tool as any).inputSchema).parse(input);
  const result = await (tool as any).handler(parsed, {} as any);
  return result.structuredContent.validation;
}

beforeEach(() => {
  h.requireAdmin.mockResolvedValue({ ok: true, userId: "admin-1" });
});

describe("025 S008 validate_product_jsonld", () => {
  it("refuses a non-admin caller", async () => {
    h.requireAdmin.mockResolvedValueOnce({ ok: false, code: "forbidden", error: "Admins only." });

    const result = await (tool as any).handler(z.object((tool as any).inputSchema).parse({ product: PRODUCT_ROW }), {});

    expect(result.isError).toBe(true);
    expect(result.structuredContent.error.code).toBe("forbidden");
  });

  it("a complete product row gives a pass verdict built from the shared PDP builder", async () => {
    const v = await run({ product: PRODUCT_ROW, url: "https://ilwirsports.app/product/trail-boot" });

    expect(v.builtFrom).toBe("product");
    expect(v.ok).toBe(true);
    expect(v.blockingErrorCount).toBe(0);
    expect(v.validatedTypes).toEqual(expect.arrayContaining(["Product"]));
  });

  it("a product row with no price fails the verdict and emits no invented price", async () => {
    const { price_cents: _omit, ...noPrice } = PRODUCT_ROW;

    const v = await run({ product: noPrice, url: "https://ilwirsports.app/product/trail-boot" });

    expect(v.ok).toBe(false);
    expect(v.blockingErrorCount).toBeGreaterThan(0);
    // A missing price must never be turned into a free offer at 0.00.
    expect(JSON.stringify(v)).not.toMatch(/"price":"0\.00"/);
    expect(JSON.stringify(v)).not.toMatch(/isAccessibleForFree/);
  });

  it("raw JSON-LD whose Offer has no price fails with a price error, and nothing is filled in", async () => {
    const json = {
      "@context": "https://schema.org",
      "@type": "Product",
      name: "Trail Boot",
      offers: { "@type": "Offer", priceCurrency: "MYR", availability: "https://schema.org/InStock" },
    };

    const v = await run({ json });

    expect(v.ok).toBe(false);
    expect(v.errors.length).toBeGreaterThan(0);
    expect(JSON.stringify(v.errors)).toMatch(/price/i);
    expect(JSON.stringify(json)).not.toMatch(/"price"/);
  });
});
