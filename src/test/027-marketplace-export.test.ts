/**
 * 027 US4 (T027): marketplace export must contain only source-backed rows.
 *
 * Rules under test:
 *  - selection narrows the scope; eligibility (published, active, not archived,
 *    physical) still applies;
 *  - a row missing SKU, price, stock, MYR currency, image or parcel data is
 *    refused with a structured reason — never filled with a guess;
 *  - real zero stock is exportable; a missing stock is not;
 *  - digital / draft / archived products never appear;
 *  - the workbook reopens as a real xlsx.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { unzipSync, strFromU8 } from "fflate";

const h = vi.hoisted(() => ({
  staffOk: true,
  rows: [] as Array<Record<string, unknown>>,
  selectError: null as null | { message: string },
  calls: [] as Array<{ method: string; args: unknown[] }>,
}));

vi.mock("@tanstack/react-start", () => {
  const chain: any = {
    middleware: () => chain,
    inputValidator: () => chain,
    handler: (fn: unknown) => fn,
  };
  return {
    createServerFn: () => chain,
    createMiddleware: () => chain,
    useServerFn: (fn: unknown) => fn,
  };
});

vi.mock("@/integrations/supabase/auth-middleware", () => ({
  requireSupabaseAuth: { __mock: true },
}));

vi.mock("@/lib/staff-guard.server", () => ({
  STORE_WRITE_ROLES: ["admin"],
  assertStaff: async () => {
    if (!h.staffOk) throw new Error("Forbidden");
  },
}));

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { from: (table: string) => makeClient().from(table) },
}));

import {
  buildParcelExport,
  type ParcelExportItem,
  type ParcelExportProduct,
} from "@/lib/store/parcel-export";
import { exportStoreParcels } from "@/lib/store/parcel-export.functions";

function product(over: Partial<ParcelExportProduct> = {}): ParcelExportProduct {
  return {
    id: "p1",
    title: "Home Kit",
    slug: "home-kit",
    description: "Kit",
    price_cents: 12900,
    currency: "MYR",
    metadata: { tiktok_category_id: "123456", shopee_category_id: "654321" },
    fulfillment_type: "physical",
    requires_package: true,
    primary_image: "https://cdn.example/kit.jpg",
    weight_g: 500,
    length_cm: 30,
    width_cm: 20,
    height_cm: 10,
    ...over,
  };
}

function item(
  over: Partial<ParcelExportProduct> = {},
  variants: ParcelExportItem["variants"] = [],
): ParcelExportItem {
  return { product: product(over), variants };
}

beforeEach(() => {
  h.staffOk = true;
  h.rows = [];
  h.selectError = null;
  h.calls = [];
});

describe("027 T027 strict completeness", () => {
  it("refuses a missing SKU instead of inventing one", () => {
    const result = buildParcelExport(
      [item({}, [{ id: "v1", size: "XL", color: "Emerald", stock: 4 }])],
      "tiktok",
    );

    expect(result.rows).toHaveLength(0);
    expect(result.rejected).toHaveLength(1);
    expect(result.rejected[0].sku).toBe("");
    expect(result.rejected[0].reasons).toContain("sku");
    expect(JSON.stringify(result)).not.toContain("HOME-KIT");
  });

  it("refuses a missing price instead of exporting 0.00", () => {
    const result = buildParcelExport(
      [item({ price_cents: null }, [{ id: "v1", sku: "KIT-XL", stock: 4 }])],
      "tiktok",
    );
    expect(result.rows).toHaveLength(0);
    expect(result.rejected[0].reasons).toContain("price");
    expect(JSON.stringify(result.rows)).not.toContain("0.00");
  });

  it("refuses missing stock but accepts a real zero", () => {
    const missing = buildParcelExport(
      [item({}, [{ id: "v1", sku: "KIT-XL", stock: null }])],
      "tiktok",
    );
    expect(missing.rows).toHaveLength(0);
    expect(missing.rejected[0].reasons).toContain("stock");

    const zero = buildParcelExport(
      [item({}, [{ id: "v1", sku: "KIT-XL", stock: 0 }])],
      "tiktok",
    );
    expect(zero.rejected).toHaveLength(0);
    expect(zero.rows[0].Stock).toBe(0);
  });

  it("refuses a negative stock instead of clamping it to zero", () => {
    const result = buildParcelExport(
      [item({}, [{ id: "v1", sku: "KIT-XL", stock: -3 }])],
      "tiktok",
    );
    expect(result.rows).toHaveLength(0);
    expect(result.rejected[0].reasons).toContain("stock");
  });

  it("refuses a non-MYR price", () => {
    const result = buildParcelExport(
      [item({ currency: "USD" }, [{ id: "v1", sku: "KIT-XL", stock: 4 }])],
      "tiktok",
    );
    expect(result.rows).toHaveLength(0);
    expect(result.rejected[0].reasons).toContain("currency");
  });

  it("refuses a missing image instead of exporting a blank cell", () => {
    const result = buildParcelExport(
      [item({ primary_image: null, product_images: [] }, [{ id: "v1", sku: "KIT-XL", stock: 4 }])],
      "tiktok",
    );
    expect(result.rows).toHaveLength(0);
    expect(result.rejected[0].reasons).toContain("image");
  });

  it("reports every missing field in one rejection", () => {
    const result = buildParcelExport(
      [
        item(
          { price_cents: null, primary_image: null, product_images: [], height_cm: null },
          [{ id: "v1", sku: "KIT-XL", stock: 4 }],
        ),
      ],
      "tiktok",
    );
    expect(result.rejected).toHaveLength(1);
    expect(result.rejected[0].reasons).toEqual(
      expect.arrayContaining(["price", "image", "parcel"]),
    );
    expect(result.rejected[0].reason).toMatch(/price/i);
    expect(result.rejected[0].reason).toMatch(/image/i);
    expect(result.rejected[0].reason).toMatch(/height/i);
  });

  it("keeps a complete variant row, using its own price and stock", () => {
    const result = buildParcelExport(
      [
        item({}, [
          { id: "v1", sku: "KIT-XL", size: "XL", stock: 4, price_cents: 13900 },
          { id: "v2", sku: "KIT-L", size: "L", stock: 0 },
        ]),
      ],
      "tiktok",
    );
    expect(result.rejected).toHaveLength(0);
    expect(result.rows).toHaveLength(2);
    expect(result.rows[0]).toMatchObject({ SKU: "KIT-XL", "Price (MYR)": "139.00", Stock: 4 });
    expect(result.rows[1]).toMatchObject({ SKU: "KIT-L", "Price (MYR)": "129.00", Stock: 0 });
  });

  it("refuses a physical product without a variant SKU rather than inventing one", () => {
    const result = buildParcelExport([item({}, [])], "shopee");
    expect(result.rows).toHaveLength(0);
    expect(result.rejected).toHaveLength(1);
    expect(result.rejected[0].reasons).toContain("sku");
  });

  it("audits digital goods as channel-restricted instead of silently dropping them", () => {
    const result = buildParcelExport(
      [item({ fulfillment_type: "digital", requires_package: false })],
      "tiktok",
    );
    expect(result.rows).toHaveLength(0);
    expect(result.rejected).toHaveLength(1);
    expect(result.rejected[0].reason).toContain("unsupported on TikTok Shop Malaysia");
    expect(result.scope.digitalExcluded).toBe(1);
  });

  it("reports the Spec 028 TikTok v2 template version", () => {
    const result = buildParcelExport([item({}, [{ sku: "KIT-XL", stock: 1 }])], "tiktok");
    expect(result.templateStatus).toBe("tiktok.v2");
    expect(result.version).toBe("tiktok.v2");
  });
});

function makeClient() {
  const builder: any = {
    select: (...args: unknown[]) => {
      h.calls.push({ method: "select", args });
      return builder;
    },
    eq: (...args: unknown[]) => {
      h.calls.push({ method: "eq", args });
      return builder;
    },
    is: (...args: unknown[]) => {
      h.calls.push({ method: "is", args });
      return builder;
    },
    or: (...args: unknown[]) => {
      h.calls.push({ method: "or", args });
      return builder;
    },
    in: (...args: unknown[]) => {
      h.calls.push({ method: "in", args });
      return builder;
    },
    order: (...args: unknown[]) => {
      h.calls.push({ method: "order", args });
      return Promise.resolve({ data: h.rows, error: h.selectError });
    },
  };
  return {
    from: (table: string) => table === "product_parcels"
      ? { select: () => ({ in: async () => ({ data: [], error: null }) }) }
      : builder,
  };
}

function callExport(input: Record<string, unknown>) {
  const client = makeClient();
  return (exportStoreParcels as unknown as (args: {
    data: Record<string, unknown>;
    context: { supabase: unknown; userId: string };
  }) => Promise<Record<string, unknown>>)({
    data: input,
    context: { supabase: client, userId: "staff-1" },
  });
}

describe("027 T027 server scope", () => {
  it("exports all active, published, non-archived products when nothing is selected", async () => {
    h.rows = [];
    const result = await callExport({ format: "tiktok" });

    expect(result.ok).toBe(true);
    const eq = h.calls.filter((c) => c.method === "eq").map((c) => c.args);
    expect(eq).toEqual(
      expect.arrayContaining([
        ["status", "published"],
        ["is_active", true],
      ]),
    );
    expect(h.calls.some((c) => c.method === "is" && c.args[0] === "archived_at")).toBe(true);
    expect(h.calls.some((c) => c.method === "in" && c.args[0] === "product_kind")).toBe(true);
    expect(h.calls.some((c) => c.method === "in" && c.args[0] === "id")).toBe(false);
  });

  it("narrows to the selected ids without dropping the eligibility filters", async () => {
    h.rows = [];
    await callExport({ format: "shopee", product_ids: ["p1", "p2"] });

    expect(h.calls.some((c) => c.method === "in" && c.args[0] === "id")).toBe(true);
    expect(h.calls.some((c) => c.method === "eq" && c.args[0] === "status")).toBe(true);
  });

  it("refuses a non-staff caller before any read", async () => {
    h.staffOk = false;
    await expect(callExport({ format: "tiktok" })).rejects.toThrow(/Forbidden/);
    expect(h.calls).toHaveLength(0);
  });

  it("returns a real xlsx with the upload and rejected sheets", async () => {
    h.rows = [
      {
        id: "p1",
        title: "Home Kit",
        slug: "home-kit",
        status: "published",
        is_active: true,
        archived_at: null,
        draft_of: null,
        publish_at: null,
        catalog_visible: true,
        product_kind: "physical",
        metadata: { tiktok_category_id: "123456", shopee_category_id: "654321" },
        description: "Kit",
        price_cents: 12900,
        currency: "MYR",
        fulfillment_type: "physical",
        requires_package: true,
        primary_media: null,
        product_images: [{ url: "https://cdn.example/kit.jpg", position: 0 }],
        weight_g: 500,
        length_cm: 30,
        width_cm: 20,
        height_cm: 10,
        product_variants: [{ id: "v1", sku: "KIT-XL", size: "XL", color: null, stock: 4 }],
      },
    ];
    const result = (await callExport({ format: "tiktok" })) as {
      base64: string;
      rowCount: number;
      rejectedCount: number;
      scope: Record<string, number>;
      templateStatus: string;
    };

    const bytes = Buffer.from(result.base64, "base64");
    expect(bytes.subarray(0, 2).toString()).toBe("PK");

    const files = unzipSync(new Uint8Array(bytes));
    const sheet = strFromU8(files["xl/worksheets/sheet1.xml"]!);
    const xml = new DOMParser();
    const sharedDoc = xml.parseFromString(strFromU8(files["xl/sharedStrings.xml"]!), "application/xml");
    const headerCell = sheet.match(/<c\b[^>]*\br="C3"[^>]*>[\s\S]*?<\/c>/)?.[0] ?? "";
    expect(headerCell).toMatch(/\bt="s"/);
    const sharedIndex = Number(headerCell.match(/<v>(\d+)<\/v>/)?.[1]);
    const sharedStrings = Array.from(sharedDoc.getElementsByTagName("si"));
    expect(sharedStrings[sharedIndex]?.textContent).toBe("Product name");
    expect(sheet).toContain('r="C6"');
    expect(sheet).toContain('r="S6"');
    expect(sheet).toContain("<v>500</v>");
    expect(sheet).toContain("KIT-XL");
    expect(sheet).toContain("129.00");
    // Resolve the actual Rejected sheet rather than assuming sheet2, which is
    // the template's Instruction tab in the v2 workbook.
    const workbook = xml.parseFromString(strFromU8(files["xl/workbook.xml"]!), "application/xml");
    const rejectedSheet = Array.from(workbook.getElementsByTagName("sheet")).find((s) => s.getAttribute("name") === "Rejected");
    const relId = rejectedSheet?.getAttribute("r:id");
    expect(relId).toBeTruthy();
    const rels = xml.parseFromString(strFromU8(files["xl/_rels/workbook.xml.rels"]!), "application/xml");
    const rejectedRel = Array.from(rels.getElementsByTagName("Relationship")).find((r) => r.getAttribute("Id") === relId);
    const target = rejectedRel?.getAttribute("Target") ?? "";
    expect(files[target.startsWith("/") ? target.slice(1) : `xl/${target}`]).toBeTruthy();

    expect(result.rowCount).toBe(1);
    expect(result.rejectedCount).toBe(0);
    expect(result.templateStatus).toBe("tiktok.v2");
    expect(result.scope).toMatchObject({ physicalProducts: 1, digitalExcluded: 0 });
  });
});
