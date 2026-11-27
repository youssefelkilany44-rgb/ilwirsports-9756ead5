// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  PRODUCT_DETAIL_CHILD_LIMIT,
  PRODUCT_DETAIL_OUTPUT_BYTES,
  productDetailFailure,
  productDetailResult,
  productDetailSchema,
} from "@/lib/mcp/product-detail-contracts.server";
import {
  PRODUCT_DETAIL_ASSET_COLUMNS,
  PRODUCT_DETAIL_PARENT_COLUMNS,
  ProductDetailReadError,
  readMerchantProductDetail,
} from "@/lib/mcp/product-detail-read.server";
import {
  createDetailBoundary,
  detailAsset,
  detailImage,
  detailVariant,
  DETAIL_ASSET,
  DETAIL_OTHER_PRODUCT,
  DETAIL_PRIVATE,
  DETAIL_PRODUCT,
  type DetailRow,
} from "@/test/support/merchant-product-detail-boundary";

let boundary: ReturnType<typeof createDetailBoundary>;
beforeEach(() => {
  boundary = createDetailBoundary();
});
afterEach(() => {
  expect(boundary.writes).toEqual([]);
});
const read = (id = DETAIL_PRODUCT) => readMerchantProductDetail(boundary.client, id);
async function valid() {
  return productDetailSchema.parse(await read());
}
async function refused(code = "read_incomplete") {
  await expect(read()).rejects.toMatchObject({
    name: "ProductDetailReadError",
    code,
    message: code,
  });
}
function rawEnvelope(row: DetailRow) {
  return { data: [row], error: null, count: 1 };
}

describe("bounded merchant detail evidence", () => {
  it("returns the explicit projection and the existing readiness signals without private fields", async () => {
    const detail = await valid();
    expect(detail.readiness).toMatchObject({
      has_title: true,
      has_slug: true,
      has_image: true,
      has_price: true,
      stock_total: 4,
      in_stock: true,
      has_digital_asset: false,
      availability_note: null,
      seo_title: true,
      seo_description: false,
      faq_authored: false,
      jsonld_eligible: true,
    });
    expect(detail.evidence).toEqual({
      consistency: "sequential_reads",
      parent_rechecked: true,
      variants_count: 1,
      images_count: 1,
      current_asset: "not_checked",
      current_asset_count: null,
    });
    expect(detail.product.metadata).toEqual({ seo_title: "Match Jersey", seo_description: null });
    expect(JSON.stringify(detail)).not.toContain(DETAIL_PRIVATE);
    expect(Object.keys(detail.product.product_variants[0])).not.toContain("reserved");
    expect(boundary.reads.filter((entry) => entry.table === "products")).toHaveLength(2);
    expect(boundary.reads.some((entry) => entry.table === "product_digital_assets")).toBe(false);
    for (const entry of boundary.reads) {
      expect(entry.exact).toBe(true);
      expect(entry.columns).not.toContain("*");
      expect(entry.columns).not.toContain("metadata");
    }
    expect(PRODUCT_DETAIL_PARENT_COLUMNS).toContain("seo_title:metadata->seo_title");
    expect(PRODUCT_DETAIL_PARENT_COLUMNS).not.toContain("->>");
  });

  it.each([null, "myr", "mYr", "MYR"])(
    "preserves the readiness helper's currency behavior for %j",
    async (currency) => {
      boundary.tables.products[0].currency = currency;
      const detail = await valid();
      expect(detail.product.currency).toBe(currency);
      expect(detail.readiness.has_price).toBe(true);
    },
  );
  it.each(["USD", "", "UNRECOGNIZED"])(
    "observes %j without inventing a supported selling currency",
    async (currency) => {
      boundary.tables.products[0].currency = currency;
      expect((await valid()).readiness.has_price).toBe(false);
    },
  );
  it.each([null, "", "  "])("keeps an incomplete draft title/slug %j readable", async (title) => {
    Object.assign(boundary.tables.products[0], { title, slug: title, price_cents: null });
    const detail = await valid();
    expect(detail.readiness.has_title).toBe(Boolean(title));
    expect(detail.readiness.has_slug).toBe(Boolean(title));
    expect(detail.readiness.has_price).toBe(false);
    expect(detail.readiness.jsonld_eligible).toBe(false);
  });
  it("preserves nullable capability overrides without applying create/publish defaults", async () => {
    const detail = await valid();
    expect(detail.product).toMatchObject({
      billing_model: null,
      inventory_policy: null,
      fulfillment_type: null,
      delivery_method: null,
      payment_policy: null,
      status: "draft",
      is_active: false,
    });
    expect(detail.readiness.in_stock).toBe(true);
  });
  it("preserves signed raw stock and does not subtract reservations", async () => {
    boundary.tables.product_variants = [
      detailVariant(1, { stock: -3, reserved: 100 }),
      detailVariant(2, { stock: 1, reserved: 100 }),
    ];
    const detail = await valid();
    expect(detail.readiness).toMatchObject({
      stock_total: -2,
      in_stock: false,
      availability_note: "Out of stock",
    });
    expect(detail.product.product_variants.map((row) => row.stock)).toEqual([-3, 1]);
  });
  it.each([
    { inventory_policy: "unlimited", preorder: false },
    { inventory_policy: "finite", preorder: true },
  ])("preserves the existing non-digital availability rule %j", async (fields) => {
    Object.assign(boundary.tables.products[0], fields);
    boundary.tables.product_variants[0].stock = -1;
    expect((await valid()).readiness).toMatchObject({
      stock_total: -1,
      in_stock: true,
      availability_note: null,
    });
  });
  it("supports FREE digital zero price with a verified current asset and no physical stock", async () => {
    Object.assign(boundary.tables.products[0], {
      product_kind: "digital_download",
      billing_model: "free",
      price_cents: 0,
      currency: null,
    });
    boundary.tables.product_variants = [];
    boundary.tables.product_images = [];
    const detail = await valid();
    expect(detail.readiness).toMatchObject({
      has_price: true,
      stock_total: 0,
      in_stock: true,
      has_digital_asset: true,
    });
    expect(detail.evidence).toMatchObject({
      current_asset: "present",
      current_asset_count: 1,
      variants_count: 0,
      images_count: 0,
    });
    const assetRead = boundary.reads.find((entry) => entry.table === "product_digital_assets");
    expect(assetRead).toMatchObject({
      columns: PRODUCT_DETAIL_ASSET_COLUMNS.split(","),
      exact: true,
      limit: 2,
    });
    expect(assetRead?.filters).toEqual([
      { column: "product_id", value: DETAIL_PRODUCT },
      { column: "is_current", value: true },
    ]);
    expect(JSON.stringify(detail)).not.toContain(DETAIL_ASSET);
    expect(JSON.stringify(detail)).not.toContain(DETAIL_PRIVATE);
  });
  it("does not replace missing digital-asset evidence with unlimited inventory or preorder", async () => {
    Object.assign(boundary.tables.products[0], {
      product_kind: "digital_download",
      billing_model: "free",
      price_cents: 0,
      inventory_policy: "unlimited",
      preorder: true,
    });
    boundary.tables.product_digital_assets = [];
    const detail = await valid();
    expect(detail.readiness).toMatchObject({
      has_price: true,
      in_stock: false,
      has_digital_asset: false,
      availability_note: "No current private PDF/file attached; download unavailable",
    });
    expect(detail.evidence).toMatchObject({ current_asset: "absent", current_asset_count: 0 });
  });
  it("does not count historical or another product's digital asset", async () => {
    boundary.tables.products[0].product_kind = "digital_download";
    boundary.tables.product_digital_assets = [
      detailAsset({ is_current: false }),
      detailAsset({ id: "cccccccc-cccc-4ccc-8ccc-ccccccccccc2", product_id: DETAIL_OTHER_PRODUCT }),
    ];
    expect((await valid()).evidence).toMatchObject({
      current_asset: "absent",
      current_asset_count: 0,
    });
  });
  it("proves genuine empty image/variant cohorts rather than filling absent child responses", async () => {
    boundary.tables.product_variants = [];
    boundary.tables.product_images = [];
    const detail = await valid();
    expect(detail.product.product_variants).toEqual([]);
    expect(detail.product.product_images).toEqual([]);
    expect(detail.readiness).toMatchObject({ has_image: false, stock_total: 0, in_stock: false });
  });
  it("returns not-found only after a complete successful zero-row parent read", async () => {
    boundary.tables.products = [];
    expect(await read()).toBeNull();
    expect(boundary.reads.map((entry) => entry.table)).toEqual(["products"]);
  });
  it("canonicalizes case without accepting a suffix after a UUID", async () => {
    expect((await read(DETAIL_PRODUCT.toUpperCase()))?.product.id).toBe(DETAIL_PRODUCT);
    boundary.reads.length = 0;
    await expect(read(DETAIL_PRODUCT + "\n")).rejects.toBeInstanceOf(ProductDetailReadError);
    expect(boundary.reads).toEqual([]);
  });
  it("retains authored FAQ and only selected SEO metadata", async () => {
    boundary.tables.products[0].faq = [
      { q: "Sizes?", a: "See the saved sizes.", private_note: DETAIL_PRIVATE },
    ];
    boundary.tables.products[0].metadata = {
      seo_title: "",
      seo_description: "Stored description",
      private_note: DETAIL_PRIVATE,
    };
    const detail = await valid();
    expect(detail.product.faq).toEqual([{ q: "Sizes?", a: "See the saved sizes." }]);
    expect(detail.readiness).toMatchObject({
      faq_authored: true,
      seo_title: false,
      seo_description: true,
    });
    expect(JSON.stringify(detail)).not.toContain(DETAIL_PRIVATE);
  });
  it("preserves valid PostgreSQL microseconds and explicit offsets without rounding", async () => {
    Object.assign(boundary.tables.products[0], {
      created_at: "2026-11-01T08:00:00.000001+08:00",
      updated_at: "2026-11-25T08:00:00.123456+08:00",
      archived_at: "2026-11-25T00:00:01.000002Z",
    });
    expect((await valid()).product).toMatchObject({
      created_at: "2026-11-01T08:00:00.000001+08:00",
      updated_at: "2026-11-25T08:00:00.123456+08:00",
      archived_at: "2026-11-25T00:00:01.000002Z",
    });
  });
  it("uses deterministic existing sort/position values with UUID tie-breaks", async () => {
    boundary.tables.product_variants = [
      detailVariant(3, { sort: 1 }),
      detailVariant(2, { sort: 1 }),
      detailVariant(1, { sort: -2 }),
    ];
    boundary.tables.product_images = [
      detailImage(3, { position: 1 }),
      detailImage(2, { position: 1 }),
      detailImage(1, { position: -2 }),
    ];
    const detail = await valid();
    expect(detail.product.product_variants.map((row) => row.id)).toEqual([
      String(detailVariant(1).id),
      String(detailVariant(2).id),
      String(detailVariant(3).id),
    ]);
    expect(detail.product.product_images.map((row) => row.id)).toEqual([
      String(detailImage(1).id),
      String(detailImage(2).id),
      String(detailImage(3).id),
    ]);
  });
  it.each(["product_variants", "product_images"] as const)(
    "supports the complete %s bound with explicit count evidence",
    async (table) => {
      boundary.tables[table] = Array.from({ length: PRODUCT_DETAIL_CHILD_LIMIT }, (_, index) =>
        table === "product_variants" ? detailVariant(index + 1) : detailImage(index + 1),
      );
      const detail = await valid();
      expect(detail.product[table]).toHaveLength(PRODUCT_DETAIL_CHILD_LIMIT);
      expect(boundary.reads.find((entry) => entry.table === table)?.limit).toBe(
        PRODUCT_DETAIL_CHILD_LIMIT + 1,
      );
    },
  );
  it("refuses a bounded row set whose projected output exceeds the documented byte limit", async () => {
    boundary.tables.product_images = Array.from({ length: 150 }, (_, index) =>
      detailImage(index + 1, {
        url: "https://cdn.example/" + "x".repeat(1900),
        alt: "a".repeat(900),
      }),
    );
    expect(JSON.stringify(boundary.tables.product_images).length).toBeGreaterThan(
      PRODUCT_DETAIL_OUTPUT_BYTES,
    );
    await refused();
  });
});

describe("merchant detail refuses malformed or partial evidence", () => {
  const invalidParentEnvelopes: Array<[string, unknown]> = [
    ["null envelope", null],
    ["missing envelope", undefined],
    ["array envelope", []],
    ["missing error", { data: [], count: 0 }],
    ["false error", { data: [], error: false, count: 0 }],
    ["zero error", { data: [], error: 0, count: 0 }],
    ["empty error", { data: [], error: "", count: 0 }],
    ["undefined error", { data: [], error: undefined, count: 0 }],
    ["missing data", { error: null, count: 0 }],
    ["null data", { data: null, error: null, count: 0 }],
    ["missing count", { data: [], error: null }],
    ["null count", { data: [], error: null, count: null }],
    ["fractional count", { data: [], error: null, count: 0.5 }],
    ["negative count", { data: [], error: null, count: -1 }],
    ["inherited receipt", Object.create({ data: [], error: null, count: 0 })],
  ];
  it.each(invalidParentEnvelopes)("refuses %s before child reads", async (_name, response) => {
    boundary.controls.products = { response };
    await refused();
    expect(boundary.reads.map((entry) => entry.table)).toEqual(["products"]);
  });
  it("does not translate a failed parent read into not-found", async () => {
    boundary.controls.products = {
      response: { data: null, error: { code: "PGRST116", message: DETAIL_PRIVATE }, count: null },
    };
    await refused("read_failed");
    expect(boundary.reads.map((entry) => entry.table)).toEqual(["products"]);
  });
  it.each([
    ["foreign identity", "id", DETAIL_OTHER_PRODUCT],
    ["UUID suffix", "id", DETAIL_PRODUCT + "\n"],
    ["missing title", "title", undefined],
    ["wrong price type", "price_cents", "12900"],
    ["fractional price", "price_cents", 1.5],
    ["boolean currency", "currency", false],
    ["truthy active", "is_active", "true"],
    ["missing capability", "billing_model", undefined],
    ["unknown capability", "inventory_policy", "guessed"],
    ["non-array FAQ", "faq", { q: "Wrong", a: "shape" }],
    ["bad timestamp", "updated_at", "not-a-date"],
  ] as const)("rejects %s in the selected parent", async (_name, field, value) => {
    if (field === "id") {
      boundary.controls.products = {
        respond: (_read, selected) => rawEnvelope({ ...selected[0], [field]: value }),
      };
    } else boundary.tables.products[0][field] = value;
    await refused();
    expect(boundary.reads.map((entry) => entry.table)).toEqual(["products"]);
  });
  it("does not coerce JSON SEO objects to strings", async () => {
    boundary.tables.products[0].metadata = {
      seo_title: { secret: DETAIL_PRIVATE },
      seo_description: null,
    };
    await refused();
    expect(boundary.reads.map((entry) => entry.table)).toEqual(["products"]);
  });
  it.each(["created_at", "updated_at", "archived_at"] as const)(
    "rejects impossible offsets, dates and unsupported precision in %s",
    async (field) => {
      for (const value of [
        "2026-11-25T10:00:00+99:99",
        "2026-11-25T10:00:00+14:01",
        "2026-11-25T10:00:00.1234567Z",
        "2026-02-30T10:00:00Z",
        "2026-11-25T10:00:00Z\n",
      ]) {
        boundary.reads.length = 0;
        boundary.tables.products[0][field] = value;
        await refused();
        expect(boundary.reads.map((entry) => entry.table)).toEqual(["products"]);
      }
    },
  );
  it("requires own selected row fields, including identity", async () => {
    boundary.controls.products = {
      respond: (_read, selected) => rawEnvelope(Object.create(selected[0]) as DetailRow),
    };
    await refused();
  });
  it.each(["product_variants", "product_images"] as const)(
    "refuses capped, oversized and missing %s evidence",
    async (table) => {
      boundary.tables[table] =
        table === "product_variants"
          ? [detailVariant(1), detailVariant(2)]
          : [detailImage(1), detailImage(2)];
      boundary.controls[table] = { cap: 1 };
      await refused();
      boundary.controls[table] = {
        response: { data: [], error: null, count: PRODUCT_DETAIL_CHILD_LIMIT + 1 },
      };
      await refused();
      boundary.controls[table] = { response: { data: null, error: null, count: 0 } };
      await refused();
    },
  );
  it.each(["product_variants", "product_images", "product_digital_assets"] as const)(
    "requires explicit-null and own successful %s receipts",
    async (table) => {
      boundary.tables.products[0].product_kind = "digital_download";
      for (const error of [undefined, false, 0, ""]) {
        boundary.controls[table] = { response: { data: [], error, count: 0 } };
        await refused();
      }
      boundary.controls[table] = { response: Object.create({ data: [], error: null, count: 0 }) };
      await refused();
    },
  );
  it.each(["product_variants", "product_images"] as const)(
    "rejects duplicate and foreign %s rows",
    async (table) => {
      boundary.controls[table] = {
        respond: (_read, selected) => ({
          data: [selected[0], { ...selected[0], id: String(selected[0].id).toUpperCase() }],
          error: null,
          count: 2,
        }),
      };
      await refused();
      boundary.controls[table] = {
        respond: (_read, selected) =>
          rawEnvelope({ ...selected[0], product_id: DETAIL_OTHER_PRODUCT }),
      };
      await refused();
    },
  );
  it.each([null, undefined, "4", 0.5, Number.MAX_SAFE_INTEGER + 1])(
    "rejects invalid stock %j instead of fabricating zero",
    async (stock) => {
      boundary.tables.product_variants[0].stock = stock;
      await refused();
    },
  );
  it("refuses an unrepresentable raw-stock sum", async () => {
    boundary.tables.product_variants = [
      detailVariant(1, { stock: Number.MAX_SAFE_INTEGER }),
      detailVariant(2, { stock: 1 }),
    ];
    await refused();
  });
  it("rejects extra unselected source columns instead of returning private data", async () => {
    boundary.controls.product_images = {
      respond: (_read, selected) => rawEnvelope({ ...selected[0], private_note: DETAIL_PRIVATE }),
    };
    await refused();
  });
  it.each(["products", "product_variants", "product_images", "product_digital_assets"] as const)(
    "replaces thrown %s errors with a constant safe read error",
    async (table) => {
      boundary.tables.products[0].product_kind = "digital_download";
      boundary.controls[table] = { throws: true };
      await refused(table === "product_digital_assets" ? "asset_check_failed" : "read_failed");
    },
  );
  it.each([
    { is_current: false },
    { product_id: DETAIL_OTHER_PRODUCT },
    { id: DETAIL_ASSET + "\n" },
  ])("rejects an unbound current-asset row %j", async (overrides) => {
    boundary.tables.products[0].product_kind = "digital_download";
    boundary.controls.product_digital_assets = {
      respond: (_read, selected) => rawEnvelope({ ...selected[0], ...overrides }),
    };
    await refused();
  });
  it("refuses two current assets instead of hiding an inconsistent unique-index receipt", async () => {
    boundary.tables.products[0].product_kind = "digital_download";
    boundary.tables.product_digital_assets.push(
      detailAsset({ id: "cccccccc-cccc-4ccc-8ccc-ccccccccccc2" }),
    );
    await refused();
  });
  it.each(["title", "updated_at", "seo_title"] as const)(
    "rejects parent %s changes even when identity/count stay the same",
    async (field) => {
      boundary.controls.products = {
        respond: (entry, selected) =>
          rawEnvelope({
            ...selected[0],
            ...(entry.attempt === 2
              ? { [field]: field === "updated_at" ? "2026-11-25T00:00:00.000003Z" : "Changed" }
              : {}),
          }),
      };
      await refused();
      expect(boundary.reads.filter((entry) => entry.table === "products")).toHaveLength(2);
    },
  );
  it("rejects a parent deletion on the final read without returning a partial detail", async () => {
    boundary.controls.products = {
      respond: (entry, selected) =>
        entry.attempt === 2 ? { data: [], error: null, count: 0 } : rawEnvelope(selected[0]),
    };
    await refused();
  });
  it("rejects malformed final parent evidence and does not claim parent_rechecked", async () => {
    boundary.controls.products = {
      respond: (entry, selected) => ({
        data: selected,
        count: 1,
        error: entry.attempt === 2 ? false : null,
      }),
    };
    await refused();
  });
});

describe("concrete detail response binding", () => {
  it("never relays an unknown dependency error code", () => {
    const result = productDetailFailure(DETAIL_PRIVATE);
    expect(result).toMatchObject({
      isError: true,
      structuredContent: { error: { code: "read_failed" } },
    });
    expect(JSON.stringify(result)).not.toContain(DETAIL_PRIVATE);
  });
  it("refuses an output for another requested product", async () => {
    const result = productDetailResult(await valid(), DETAIL_OTHER_PRODUCT);
    expect(result).toMatchObject({
      isError: true,
      structuredContent: { error: { code: "read_incomplete" } },
    });
  });
  it.each([
    (detail: Record<string, unknown>) => ({ ...detail, private_note: DETAIL_PRIVATE }),
    (detail: Record<string, unknown>) => ({ ...detail, evidence: undefined }),
  ])("does not export a malformed success envelope", async (change) => {
    const result = productDetailResult(change(await valid()), DETAIL_PRODUCT);
    expect(result).toMatchObject({ isError: true });
    expect(JSON.stringify(result)).not.toContain(DETAIL_PRIVATE);
  });
  it("cross-checks observed counts, asset state and canonical readiness before serialization", async () => {
    const detail = await valid();
    for (const invalid of [
      { ...detail, evidence: { ...detail.evidence, variants_count: 0 } },
      { ...detail, evidence: { ...detail.evidence, parent_rechecked: false } },
      {
        ...detail,
        evidence: { ...detail.evidence, current_asset: "absent", current_asset_count: 0 },
      },
      { ...detail, readiness: { ...detail.readiness, stock_total: 0 } },
      { ...detail, readiness: { ...detail.readiness, has_price: false } },
    ])
      expect(productDetailResult(invalid, DETAIL_PRODUCT)).toMatchObject({ isError: true });
  });
});
