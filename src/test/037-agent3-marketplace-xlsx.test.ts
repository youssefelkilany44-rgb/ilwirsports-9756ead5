import { describe, expect, it } from "vitest";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { strFromU8, unzipSync } from "fflate";
import {
  buildMarketplaceWorkbook,
  buildMarketplaceKeyedRecord,
  mapShopeeRow,
  mapTikTokRow,
  type MarketplaceFormat,
  type MarketplaceRowContext,
} from "@/lib/store/marketplace-template";

/**
 * Local-only synthetic data. Files are produced in OS temp and deleted.
 * DO NOT upload these workbook fixtures to a real Seller Centre.
 * No real ILWIR catalog, supplier product, PII or QA database item is exported.
 */
const fixture: MarketplaceRowContext = {
  product: {
    id: "synthetic-only-not-in-database",
    slug: "test-only-not-for-sale",
    title: "TEST ONLY — Synthetic jersey, DO NOT UPLOAD",
    description: "Fabric/attributes in this record are synthetic test data, not a product claim.",
    price_cents: 12900,
    currency: "MYR",
    metadata: {
      tiktok_category_id: "TEST_CATEGORY",
      shopee_category_id: "TEST_CATEGORY",
      brand: "ILWIR SPORTS",
    },
    primary_image: "https://example.com/synthetic-test-image.jpg",
  },
  variant: { id: "synthetic-variant", sku: "TESTONLY-XL", size: "XL", color: "Emerald", stock: 3 },
  sku: "TESTONLY-XL",
  price: "129.00",
  stock: 3,
  parcel: { weight_g: 850, length_cm: 30, width_cm: 22, height_cm: 5 },
  images: ["https://example.com/synthetic-test-image.jpg"],
};

describe("Spec037 A06 real XLSX fixture generation and reopen", () => {
  it.each(["tiktok", "shopee"] as const)(
    "writes %s official-template workbook to disk and reopens it as XLSX",
    (format: MarketplaceFormat) => {
      const template = format === "tiktok" ? "tiktok-20261024.xlsx" : "shopee-2026-10-29.xlsx";
      const official = new Uint8Array(
        readFileSync(resolve(process.cwd(), "src/assets/marketplaces", template)),
      );
      const original = unzipSync(official);
      const before = strFromU8(
        original[format === "tiktok" ? "xl/worksheets/sheet1.xml" : "xl/worksheets/sheet2.xml"]!,
      );
      const keyedRows = [buildMarketplaceKeyedRecord(format, fixture)];
      const rows = [format === "tiktok" ? mapTikTokRow(fixture) : mapShopeeRow(fixture)];
      const bytes = buildMarketplaceWorkbook(
        format,
        rows,
        [
          {
            product: "TEST ONLY — QA isolation",
            sku: "QA-DO-NOT-EXPORT",
            reason: "Not published or eligible",
          },
        ],
        official,
        keyedRows,
      );
      const directory = mkdtempSync(join(tmpdir(), "ilwir-spec037-xlsx-"));
      const filename = join(directory, "DO-NOT-UPLOAD-" + format + ".xlsx");
      try {
        writeFileSync(filename, bytes);
        const reopened = unzipSync(new Uint8Array(readFileSync(filename)));
        expect(reopened["xl/workbook.xml"]).toBeDefined();
        expect(reopened["xl/styles.xml"]).toEqual(original["xl/styles.xml"]);
        const content = strFromU8(
          reopened[format === "tiktok" ? "xl/worksheets/sheet1.xml" : "xl/worksheets/sheet2.xml"]!,
        );
        const rowNumber = format === "tiktok" ? 6 : 7;
        expect(content).toContain('r="' + rowNumber + '"');
        const machineHeader = before.match(/<row\b[^>]*r="2"[^>]*>.*?<\/row>/s)?.[0];
        expect(machineHeader).toBeTruthy();
        expect(content).toContain(machineHeader!);
        expect(content).toContain("TESTONLY-XL");
        expect(content).toContain("129.00");
        // TikTok requires grams; Shopee requires kilograms (850g -> 0.85kg).
        expect(content).toContain(format === "tiktok" ? ">850<" : ">0.85<");
        expect(content).toContain("TEST ONLY");
        const rejects = Object.entries(reopened)
          .filter(([path]) => path.startsWith("xl/worksheets/") && path.endsWith(".xml"))
          .map(([, xml]) => strFromU8(xml))
          .join("\n");
        expect(rejects).toContain("QA-DO-NOT-EXPORT");
        expect(rejects).toContain("Not published or eligible");
        expect(strFromU8(reopened["xl/workbook.xml"]!)).toContain('name="Rejected"');
      } finally {
        rmSync(directory, { recursive: true, force: true });
      }
    },
  );
});
