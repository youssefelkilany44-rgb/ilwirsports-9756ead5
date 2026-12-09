import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

function readRepo(rel: string): string {
  return readFileSync(resolve(process.cwd(), rel), "utf8");
}

describe("092 — LES commerce isolation, dual-rail HitPay, Admin & MCP parity", () => {
  it("enforces cross-store cart guard and les_shipping_rates in commerce-quote.server.ts", () => {
    const src = readRepo("src/lib/commerce-quote.server.ts");
    expect(src).toContain("CROSS_STORE_CART_NOT_ALLOWED");
    expect(src).toContain('cartStoreSlug === "littleegyptshop" ? "les_shipping_rates" : "shipping_rates"');
  });

  it("propagates store_slug in commerce-order.server.ts and brands HitPay in commerce-payment.server.ts", () => {
    const orderSrc = readRepo("src/lib/commerce-order.server.ts");
    expect(orderSrc).toContain("store_slug: orderStoreSlug");
    expect(orderSrc).toContain('if (orderStoreSlug !== "ilwir") postPatch.store_slug = orderStoreSlug;');

    const paySrc = readRepo("src/lib/commerce-payment.server.ts");
    expect(paySrc).toContain('const isLesOrder = order.store_slug === "littleegyptshop";');
    expect(paySrc).toContain('"Little Egypt Shop"');
    expect(paySrc).toContain('"Little Egypt Shop Customer"');
  });

  it("wires HitPay online guest checkout in LesCheckout and checkout.functions.ts with /littleegyptshop/orders redirect", () => {
    const serverSrc = readRepo("src/lib/les/checkout.functions.ts");
    expect(serverSrc).toContain("export const createLesHitpayCheckout");
    expect(serverSrc).toContain("/littleegyptshop/orders?order_id=");

    const uiSrc = readRepo("src/components/les/LesCheckout.tsx");
    expect(uiSrc).toContain("createLesHitpayCheckout");
    expect(uiSrc).toContain("placeOnlineOrder");
  });

  it("isolates ILWIR /orders, /cart, and getStoreAnalytics from littleegyptshop", () => {
    expect(readRepo("src/lib/orders.functions.ts")).toContain('.eq("store_slug", "ilwir")');
    expect(readRepo("src/lib/cart.functions.ts")).toContain('store_slug ?? "ilwir") === "ilwir"');

    const analyticsSrc = readRepo("src/lib/store-admin.functions.ts");
    expect(analyticsSrc).toContain('if (props.store_slug === "littleegyptshop") continue;');
    expect(analyticsSrc).toContain('.eq("store_slug" as never, "ilwir")');
    expect(analyticsSrc).toContain('.eq("products.store_slug" as never, "ilwir")');
  });

  it("adds Store Scope Filter and LES badge on /admin/store/products and upgraded LES analytics", () => {
    const productsSrc = readRepo("src/routes/admin.store.products.tsx");
    expect(productsSrc).toContain('useState<"all" | "ilwir" | "littleegyptshop">("all")');
    expect(productsSrc).toContain('<option value="littleegyptshop">Little Egypt Shop</option>');

    const lesAnalyticsUi = readRepo("src/routes/admin.store.analytics.tsx");
    expect(lesAnalyticsUi).toContain("Little Egypt Shop Analytics");
    expect(lesAnalyticsUi).toContain("Storefront Funnel");
    expect(lesAnalyticsUi).toContain("Top LES Designs");
  });

  it("registers full LES MCP parity tools including payment rails, order status, and shipping delete", () => {
    const toolsSrc = readRepo("src/lib/mcp/tools/les-tools.ts");
    expect(toolsSrc).toContain('name: "littleegyptshop_set_payment_rails"');
    expect(toolsSrc).toContain("manageProductRails");
    expect(toolsSrc).toContain('name: "littleegyptshop_update_order_status"');
    expect(toolsSrc).toContain('name: "littleegyptshop_delete_shipping_rate"');
    expect(toolsSrc).toContain("sync_variants");

    const indexSrc = readRepo("src/lib/mcp/index.ts");
    expect(indexSrc).toContain("littleegyptshopSetPaymentRailsTool");
    expect(indexSrc).toContain("littleegyptshopUpdateOrderStatusTool");
    expect(indexSrc).toContain("littleegyptshopDeleteShippingRateTool");
  });
});
