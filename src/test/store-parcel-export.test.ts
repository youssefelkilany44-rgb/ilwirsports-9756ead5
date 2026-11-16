import { describe, it, expect } from "vitest";
import { unzipSync, strFromU8 } from "fflate";
import { buildParcelExport, type ParcelExportItem } from "@/lib/store/parcel-export";
import { buildXlsx, columnLetter, rowsFromObjects } from "@/lib/store/xlsx-lite";

const product = (over: Record<string, any> = {}) => ({
  id: "p1",
  title: "Home Kit",
  slug: "home-kit",
  description: "Matchday kit",
  price_cents: 12900,
  currency: "MYR",
  metadata: { tiktok_category_id: "123456", shopee_category_id: "654321" },
  fulfillment_type: "physical",
  requires_package: false,
  weight_g: 450,
  length_cm: 30,
  width_cm: 20,
  height_cm: 5,
  product_images: [
    { url: "https://cdn.example/b.jpg", position: 1 },
    { url: "https://cdn.example/a.jpg", position: 0 },
  ],
  ...over,
});

const item = (over: Record<string, any> = {}, variants: any[] = []): ParcelExportItem => ({
  product: product(over) as any,
  variants,
});

describe("buildParcelExport — TikTok v2", () => {
  it("emits variant rows with v2 gram weights and cm dimensions, retaining the kg alias", () => {
    const result = buildParcelExport(
      [
        item({}, [
          { sku: "HK-S", size: "S", stock: 4, price_cents: 12900 },
          { sku: "HK-L", size: "L", stock: 2, price_cents: 13900, weight_g: 520 },
        ]),
      ],
      "tiktok",
    );

    expect(result.version).toBe("tiktok.v2");
    expect(result.templateStatus).toBe("tiktok.v2");
    expect(result.rows).toHaveLength(2);
    const [small, large] = result.rows;
    expect(small!["SKU"]).toBe("HK-S");
    expect(small!["Package Weight (kg)"]).toBe(0.45);
    expect(small!["Package weight(g)"]).toBe(450);
    expect(small!["Package Length (cm)"]).toBe(30);
    expect(small!["Price (MYR)"]).toBe("129.00");
    expect(large!["Package Weight (kg)"]).toBe(0.52);
    expect(large!["Package weight(g)"]).toBe(520);
    expect(large!["Price (MYR)"]).toBe("139.00");
  });

  it("uses the lowest-position image", () => {
    const result = buildParcelExport([item({}, [{ sku: "HK-1", stock: 1 }])], "tiktok");
    expect(result.rows[0]!["Main Image URL"]).toBe("https://cdn.example/a.jpg");
  });

  it("refuses an incomplete physical SKU and names every missing field", () => {
    const result = buildParcelExport([item({ width_cm: null })], "tiktok");
    expect(result.rows).toHaveLength(0);
    expect(result.rejected[0]).toMatchObject({
      product: "Home Kit",
      sku: "",
      reasons: ["sku", "stock", "parcel"],
    });
    expect(result.rejected[0]!.reason).toContain("Width");
  });

  it("never exports a zero weight for a missing value", () => {
    const result = buildParcelExport([item({ weight_g: null })], "tiktok");
    expect(result.rows).toHaveLength(0);
    expect(result.rejected[0]!.reason).toContain("Weight");
  });

  it("keeps unsupported digital goods in the actionable rejected audit", () => {
    const result = buildParcelExport(
      [item({ fulfillment_type: "digital", weight_g: null })],
      "tiktok",
    );
    expect(result.rows).toHaveLength(0);
    expect(result.rejected).toHaveLength(1);
    expect(result.rejected[0]!.reason).toContain("unsupported on TikTok Shop Malaysia");
    expect(result.scope.digitalExcluded).toBe(1);
  });

  it("refuses a variant with no SKU instead of generating one from the slug", () => {
    const result = buildParcelExport([item({}, [{ size: "XL", color: "Emerald", stock: 1 }])], "tiktok");
    expect(result.rows).toHaveLength(0);
    expect(result.rejected[0]).toMatchObject({ sku: "", reasons: ["sku"] });
    expect(JSON.stringify(result)).not.toContain("HOME-KIT-XL-EMERALD");
  });

  it("refuses a variantless product: no SKU or stock truth exists to export", () => {
    const result = buildParcelExport([item()], "tiktok");
    expect(result.rows).toHaveLength(0);
    expect(result.rejected[0]!.reasons).toEqual(expect.arrayContaining(["sku", "stock"]));
  });
});

describe("buildParcelExport — Shopee v2", () => {
  it("uses Shopee column names and the parent SKU", () => {
    const result = buildParcelExport(
      [item({}, [{ sku: "HK-S", size: "S", stock: 3 }])],
      "shopee",
    );
    expect(result.version).toBe("shopee.v2");
    expect(result.templateStatus).toBe("shopee.v2");
    expect(result.columns).toContain("Weight");
    expect(result.columns).toContain("Parent SKU");
    expect(result.rows[0]!["Parent SKU"]).toBe("HOME-KIT");
    expect(result.rows[0]!["Weight"]).toBe(0.45);
    expect(result.rows[0]!["Weight (kg)"]).toBe(0.45);
  });
});

describe("xlsx writer", () => {
  it("maps column indexes to letters", () => {
    expect(columnLetter(0)).toBe("A");
    expect(columnLetter(25)).toBe("Z");
    expect(columnLetter(26)).toBe("AA");
    expect(columnLetter(51)).toBe("AZ");
  });

  it("produces a zip containing the header and a numeric cell", () => {
    const rows = rowsFromObjects(["SKU", "Weight"], [{ SKU: "A&B<1>", Weight: 0.45 }]);
    const bytes = buildXlsx([{ name: "Upload", rows }]);
    expect(bytes[0]).toBe(0x50); // P
    expect(bytes[1]).toBe(0x4b); // K

    const files = unzipSync(bytes);
    expect(Object.keys(files).sort()).toEqual([
      "[Content_Types].xml",
      "_rels/.rels",
      "xl/_rels/workbook.xml.rels",
      "xl/workbook.xml",
      "xl/worksheets/sheet1.xml",
    ]);

    const sheet = strFromU8(files["xl/worksheets/sheet1.xml"]!);
    expect(sheet).toContain("SKU");
    expect(sheet).toContain("A&amp;B&lt;1&gt;");
    expect(sheet).toContain("<v>0.45</v>");
    expect(sheet).toContain('t="inlineStr"');
  });

  it("strips characters XML forbids", () => {
    const bytes = buildXlsx([{ name: "S", rows: [["bad\u0001value"]] }]);
    const sheet = strFromU8(unzipSync(bytes)["xl/worksheets/sheet1.xml"]!);
    expect(sheet).toContain("badvalue");
  });

  it("refuses an empty workbook", () => {
    expect(() => buildXlsx([])).toThrow("XLSX_NO_SHEETS");
  });
});
