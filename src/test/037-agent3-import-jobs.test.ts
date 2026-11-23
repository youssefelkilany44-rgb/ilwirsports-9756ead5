import { describe, expect, it } from "vitest";
import {
  safeImportJobUrl, safeImportJobError, safeImportAttemptHistory,
  projectImportJobs, type ImportJobDbRecord,
} from "@/lib/store-import-job-policy";

const now = "2026-11-24T00:00:00Z";

describe("Spec037 A10 URL retry identity and privacy", () => {
  it("retains only verified numeric marketplace identity; strips safe tracking tokens", () => {
    expect(safeImportJobUrl(
      "https://www.temu.com/goods.html?goods_id=123456789&utm_source=social&fbclid=abc#detail",
    )).toBe("https://www.temu.com/goods.html?goods_id=123456789");
    expect(safeImportJobUrl("https://example.com/product?utm_medium=x#top"))
      .toBe("https://example.com/product");
  });
  it.each([
    "http://example.com/item",
    "https://user:password@example.com/item",
    "ftp://example.com/item",
    "https://example.com/item?access_token=secret",
    "https://example.com/item?product_id=14567",
    "https://example.com/item?variant=XL",
    "https://example.com/item?goods_id=invalid",
    "https://example.com/item?goods_id=123456&goods_id=654321",
  ])("fails closed for ambiguous or credential-bearing retry URL: %s", (url) => {
    expect(() => safeImportJobUrl(url)).toThrow();
  });
  it("never includes raw provider secrets or URLs in attempt receipts", () => {
    const payload = "Provider ERROR 401 bearer sk-SECRET "
      + "https://example.com/?access_token=PLEASE_DO_NOT_STORE "
      + "staff@example.com";
    expect(safeImportAttemptHistory([
      { stage: "apify_actor", status: "failed", detail: payload },
      { stage: "direct", status: "success", detail: "URL https://secret.example?token=aaa" },
    ])).toEqual([
      { stage: "apify_actor", status: "failed",
        detail: "PROVIDER_UNAVAILABLE: The configured extraction provider could not complete the request." },
      { stage: "direct", status: "success", detail: "Authorized extraction stage completed." },
    ]);
    expect(JSON.stringify(safeImportAttemptHistory([
      { stage: "direct", status: "failed", detail: payload },
    ]))).not.toMatch(/SECRET|PLEASE_DO_NOT_STORE|staff@example|access_token/);
  });
  it("classifies timeout, unsafe source, provider failure, no facts and draft review", () => {
    expect(safeImportJobError(new Error("private DNS 10.1.2.3")).code).toBe("SOURCE_BLOCKED");
    expect(safeImportJobError(new Error("AbortError: timed out")).code).toBe("SOURCE_TIMEOUT");
    expect(safeImportJobError(new Error("Firecrawl 401")).code).toBe("PROVIDER_UNAVAILABLE");
    expect(safeImportJobError(new Error("429")).code).toBe("RATE_LIMITED");
    expect(safeImportJobError(new Error("NO_PRODUCT_FACTS")).code).toBe("NO_PRODUCT_FACTS");
    expect(safeImportJobError(new Error("DRAFT_SAVE_UNCONFIRMED")).code)
      .toBe("DRAFT_SAVE_UNCONFIRMED");
  });
  it("projects staff history without actor IDs, raw URLs, supplier costs or tokens", () => {
    const raw: ImportJobDbRecord = {
      request_id:"11111111-1111-4111-8111-111111111111",
      actor_id:"sensitive-staff-uuid",
      source_kind:"url", source_host:"example.com", source_provider:"generic",
      extractor:"direct_html", state:"failed", attempt_count:2, max_attempts:4,
      next_retry_at:null, last_error_code:"PROVIDER_UNAVAILABLE",
      last_error_stage:"provider",
      last_error_summary:"Provider unavailable.",
      draft_id:null, created_at:now, updated_at:now,
      attempts:[{stage:"direct",status:"failed",detail:"Bearer sk-SECRET https://example.com?k=PRIVATE"}],
    };
    const [safe] = projectImportJobs([raw]);
    expect(safe.source_host).toBe("example.com");
    expect(safe.state).toBe("failed");
    expect(JSON.stringify(safe)).not.toMatch(/sensitive-staff|sk-SECRET|PRIVATE/);
    expect("actor_id" in safe).toBe(false);
    expect("source_url" in safe).toBe(false);
  });
});
