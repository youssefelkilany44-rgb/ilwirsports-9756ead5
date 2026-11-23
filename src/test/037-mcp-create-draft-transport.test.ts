import { describe, expect, it } from "vitest";
import { parseMcpDraftProductContract } from "@/lib/mcp/product-create-transport";

const base = {
  title: "[QA] Transport-only trace id",
  slug: "qa-mcp-trace-id-not-a-product-field",
  description: "Private draft fixture for transport-contract validation.",
  price_cents: 0,
  currency: "MYR",
  product_kind: "physical" as const,
  billing_model: "free" as const,
  fulfillment_type: "physical" as const,
  inventory_policy: "finite" as const,
  delivery_method: "shipping" as const,
};

describe("Spec 037 MCP draft transport field contract", () => {
  it("accepts a caller trace ID without making it a product database field", () => {
    const result = parseMcpDraftProductContract({ ...base, trace_id: "spec037-qa-single-create" });
    expect(result.ok).toBe(true);
    if (result.ok) expect("trace_id" in (result.value as object)).toBe(false);
  });
  it("continues to reject unknown business fields instead of silently dropping them", () => {
    const result = parseMcpDraftProductContract({ ...base, secret_backdoor_field: "no" });
    expect(result.ok).toBe(false);
  });
  it("continues to accept the existing no-trace request", () => {
    expect(parseMcpDraftProductContract(base).ok).toBe(true);
  });
});
