import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

describe("T302/T303: Guest order survival on reservation failure", () => {
  it("guest-checkout.functions.ts updates order status to failed instead of deleting order", () => {
    const entry = readFileSync("src/lib/guest-checkout.functions.ts", "utf8");
    const writer = readFileSync("src/lib/commerce-order.server.ts", "utf8");
    const quote = readFileSync("src/lib/commerce-quote.server.ts", "utf8");
    const quoteSql = readFileSync("supabase/migrations/20260906110000_commerce_quote_snapshot.sql", "utf8");
    expect(entry).toContain("createQuotedOrder");
    expect(writer).toContain("persistCommerceQuote");
    expect(writer).not.toMatch(/\.delete\(\)\.eq\("id", order\.id\)/);
    expect(writer).toMatch(/catch \(error\)[\s\S]*?\.update\(\{ status: "failed" \}/);
    expect(quote).toContain('client.rpc("finalize_commerce_quote"');
    expect(quoteSql).toContain("reserve_commerce_quote_stock");
  });

  it("orders.functions.ts member checkout updates order status to failed instead of deleting order", () => {
    const entry = readFileSync("src/lib/orders.functions.ts", "utf8");
    const writer = readFileSync("src/lib/commerce-order.server.ts", "utf8");
    expect(entry).toContain("createQuotedOrder");
    expect(writer).not.toMatch(/\.delete\(\)\.eq\("id", order\.id\)/);
    expect(writer).toMatch(/catch \(error\)[\s\S]*?\.update\(\{ status: "failed" \}/);
  });
});
