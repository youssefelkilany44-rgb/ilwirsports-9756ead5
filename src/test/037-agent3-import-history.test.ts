import { describe, expect, it } from "vitest";
import { summarizeImportDraftHistory } from "@/lib/store-import-history";

const row = {
  id: "11111111-1111-4111-8111-111111111111", title: "Source Jersey",
  slug: "source-jersey-import", status: "draft", is_active: false,
  created_at: "2026-11-24T03:00:00Z", updated_at: "2026-11-24T03:01:00Z",
  metadata: { import_request: { version: 1, payload_hash: "sha256-digest", actor_id: "private-id" },
    import: { source_url: "https://merchant.example/products/sku?access_token=private",
      provider: "generic", extractor: "html_json_ld", publish_blockers: ["stock", "rights"],
      extraction_warnings: ["no images"], supplier_price_cents: 1200,
      variant_claims: [{ sku: "BAD", stock: 999999 }], staged_image_urls: ["https://third-party.example/one"] } },
};
describe("A10 committed import history projection", () => {
  it("returns a source host and release blockers without raw token/stock/supplier details", () => {
    const result = summarizeImportDraftHistory([row]);
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      productId: row.id, requestId: row.id, status: "draft",
      sourceHost: "merchant.example", sourceProvider: "generic",
      extractor: "html_json_ld", blockerCount: 2, warningCount: 1,
      mustReviewBeforePublishing: true,
    });
    expect(JSON.stringify(result)).not.toContain("access_token");
    expect(JSON.stringify(result)).not.toContain("supplier_price_cents");
    expect(JSON.stringify(result)).not.toContain("private-id");
    expect(JSON.stringify(result)).not.toContain("999999");
  });
  it("ignores non-imported and unverified metadata rows", () => {
    expect(summarizeImportDraftHistory([{ ...row, metadata: {} }])).toEqual([]);
    expect(summarizeImportDraftHistory([{ ...row, metadata: { import_request: { version: 1 } } }])).toEqual([]);
  });
  it("fails safely on malformed source URLs", () => {
    const result = summarizeImportDraftHistory([{...row, metadata: { ...row.metadata,
      import: { ...row.metadata.import, source_url: "http://127.0.0.1/?token=private" } }}]);
    expect(result[0].sourceHost).toBeNull();
    expect(JSON.stringify(result)).not.toContain("127.0.0.1");
  });
});
