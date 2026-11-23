import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const server = readFileSync("src/lib/store-admin.functions.ts", "utf8");
const ui = readFileSync("src/routes/admin.store.analytics.tsx", "utf8");
const analyticsSource = server.slice(server.indexOf("export const getStoreAnalytics"));
const lowStockSource = analyticsSource.slice(
  analyticsSource.indexOf('const [paidItems, lowStock]'),
  analyticsSource.indexOf('throwIfStoreReadFailed(lowStock'),
);

describe("Spec 037-12: truthful live-stock alerts", () => {
  it("filters to live, published, physical variants before limiting rows", () => {
    expect(lowStockSource).toContain('products!inner(title, preorder, product_kind, status, is_active)');
    expect(lowStockSource).toContain('.eq("products.product_kind", "physical")');
    expect(lowStockSource).toContain('.eq("products.status", "published")');
    expect(lowStockSource).toContain('.eq("products.is_active", true)');
    expect(lowStockSource.indexOf('.eq("products.is_active"')).toBeLessThan(
      lowStockSource.indexOf(".limit(20)"),
    );
  });

  it("uses deterministic ordering and exact count to disclose truncated results", () => {
    expect(lowStockSource).toContain('{ count: "exact" }');
    expect(lowStockSource).toContain('.order("stock", { ascending: true })');
    expect(lowStockSource).toContain('.order("sku", { ascending: true })');
    expect(server).toContain('low_stock_total: typeof lowStock.count === "number" ? lowStock.count : null');
  });

  it("labels the metric as on-hand physical inventory and explains preorders", () => {
    expect(ui).toContain("Published physical stock alerts");
    expect(ui).toContain("On-hand units only. A preorder product may still accept orders at zero stock.");
    expect(ui).toContain("No published physical variants are at or below 3 on-hand units.");
  });

  it("shows when the result set is truncated, instead of silently hiding alerts", () => {
    expect(ui).toContain("metrics.low_stock_total > metrics.low_stock.length");
    expect(ui).toContain("Showing ${metrics.low_stock.length} of ${metrics.low_stock_total}");
  });
});
