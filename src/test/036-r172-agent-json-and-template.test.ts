import { describe, expect, it } from "vitest";
import { parseAgentProductJson } from "@/lib/product-import-agent-json";
import { buildMarketplaceWorkbook } from "@/lib/store/marketplace-template";
import { buildOfficialMarketplaceDownload } from "@/lib/store/client-marketplace-export";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { unzipSync, strFromU8 } from "fflate";

describe("R172 agent JSON offline fallback", () => {
  it("parses a verified title, source, real cents and variant options without inventing stock", () => {
    const result = parseAgentProductJson(
      JSON.stringify({
        schema_version: "ilwir.product-import.v1",
        source: { url: "https://supplier.example/products/kit", platform: "shopify" },
        products: [
          {
            title: "Known Kit",
            description: "Real material details",
            price_cents: 5900,
            currency: "MYR",
            images: ["https://supplier.example/cover.jpg"],
            variants: [
              { sku: "KIT-S", size: "S", stock: null },
              { sku: null, color: "Blue", stock: 5 },
            ],
          },
        ],
        publish: false,
      }),
    );
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      title: "Known Kit",
      price_cents: 5900,
      agent_import: true,
      images: ["https://supplier.example/cover.jpg"],
      variants: [
        { sku: "KIT-S", stock: null },
        { sku: null, stock: 5 },
      ],
    });
  });

  it.each([
    '{"products": []}',
    '{"products": [{"title": "Missing Source"}]}',
    '{"products": [{"title": "X", "source_url": "http://example.com/p"}]}',
    '{"products": [{"title": "X", "source_url": "https://example.com/?api_key=secret"}]}',
    '{"schema_version":"ilwir.product-import.v1","products":[{"title":"X","source_url":"https://example.com/p","images":["http://example.com/no.jpg"]}]}',
    '{"extraction_status":"blocked","products":[{"title":"X","source_url":"https://example.com"}]}',
    "```json\n{}\n```",
  ])("fails closed on unsafe or incomplete agent data (%s)", (raw) => {
    expect(() => parseAgentProductJson(raw)).toThrow();
  });

  it("rejects over-limit input before parsing", () => {
    expect(() => parseAgentProductJson(" ".repeat(250001))).toThrow(/250 KB/);
  });
});

describe("R172 official seller workbook parity", () => {
  it.each(["tiktok", "shopee"] as const)(
    "browser export reads original %s file before generating an XLSX",
    async (format) => {
      const name = format === "tiktok" ? "tiktok-20261024.xlsx" : "shopee-2026-10-29.xlsx";
      const official = new Uint8Array(
        readFileSync(resolve(process.cwd(), "src/assets/marketplaces", name)),
      );
      const fetched: string[] = [];
      const fakeFetch = async (url: string | URL | Request) => {
        fetched.push(String(url));
        return {
          ok: true,
          arrayBuffer: async () => Uint8Array.from(official).buffer,
        } as Response;
      };
      const workbook = await buildOfficialMarketplaceDownload(
        format,
        {
          rawRows: [],
          keyedRows: [],
          rejected: [{ product: "Blocked digital item", sku: "", reason: "Unsupported category" }],
        },
        fakeFetch as typeof fetch,
      );
      expect(fetched).toHaveLength(1);
      expect(fetched[0]).toContain(name);
      const files = unzipSync(workbook);
      expect(strFromU8(files["xl/workbook.xml"]!)).toContain('name="Rejected"');
      expect(files["xl/styles.xml"]).toEqual(unzipSync(official)["xl/styles.xml"]);
    },
  );

  it.each(["tiktok", "shopee"] as const)(
    "preserves seller header metadata and rejects sheet in %s",
    (format) => {
      const name = format === "tiktok" ? "tiktok-20261024.xlsx" : "shopee-2026-10-29.xlsx";
      const official = new Uint8Array(
        readFileSync(resolve(process.cwd(), "src/assets/marketplaces", name)),
      );
      const inputFiles = unzipSync(official);
      const workbook = buildMarketplaceWorkbook(
        format,
        [],
        [{ product: "ILWIR restricted row", sku: "", reason: "Missing verified category" }],
        official,
        [],
      );
      const files = unzipSync(workbook);
      expect(workbook.byteLength).toBeGreaterThan(25000);
      expect(strFromU8(files["xl/workbook.xml"]!)).toContain('name="Rejected"');
      expect(files["xl/styles.xml"]).toEqual(inputFiles["xl/styles.xml"]);
      const sheetName =
        format === "tiktok" ? "xl/worksheets/sheet1.xml" : "xl/worksheets/sheet2.xml";
      const original = strFromU8(inputFiles[sheetName]!);
      const updated = strFromU8(files[sheetName]!);
      expect(updated).toMatch(/<sheetData/);
      // Official template's second-row machine version must not be blanked.
      const versionRow = original.match(/<row\b[^>]*r="2"[^>]*>.*?<\/row>/s)?.[0];
      expect(versionRow).toBeTruthy();
      expect(updated).toContain(versionRow!);
    },
  );
});
