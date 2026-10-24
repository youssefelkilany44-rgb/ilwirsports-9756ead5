import { describe, expect, it } from "vitest";
import fs from "node:fs";

describe("S-P03 Customer Store Surfaces 5 Distinct States", () => {
  it("orders.tsx renders distinct restricted, loading, failed, empty, and success states", () => {
    const src = fs.readFileSync("src/routes/orders.tsx", "utf8");
    // Restricted state
    expect(src).toContain('data-testid="orders-restricted"');
    expect(src).toContain("AuthLapseEmpty");
    // Loading state
    expect(src).toContain("OrderListSkeleton");
    // Failed state - must display "Couldn't load", NEVER empty
    expect(src).toContain('data-testid="orders-failed"');
    // Stale pin moved (022 C2-03): the message is the orders.loadFailed i18n entry,
    // whose English text is "Couldn't load your orders". The failed state itself is still pinned above.
    expect(src).toContain('t("orders.loadFailed")');
    // Empty state - 0 orders shows no figure
    expect(src).toContain('orders.length === 0 ? "orders-empty" : "orders-success"');
    expect(src).toContain("You don't have any orders yet.");
    // Success state - renders cumulative savings
    expect(src).toContain('data-testid="orders-cumulative-savings"');
  });

  it("Cart.tsx renders distinct loading, failed, restricted, empty, and success states", () => {
    const src = fs.readFileSync("src/components/store/Cart.tsx", "utf8");
    expect(src).toContain('data-testid="cart-loading"');
    expect(src).toContain('data-testid="cart-failed"');
    expect(src).toContain('data-testid="cart-restricted"');
    expect(src).toContain('data-testid="cart-empty"');
    expect(src).toContain('data-testid={items.length === 0 ? "cart-empty-container" : "cart-success"}');
  });

  it("Checkout.tsx renders distinct restricted, loading, failed, empty, and success states", () => {
    const src = fs.readFileSync("src/components/store/Checkout.tsx", "utf8");
    expect(src).toContain('data-testid="checkout-restricted"');
    expect(src).toContain('data-testid="checkout-loading"');
    expect(src).toContain('data-testid="checkout-failed"');
    expect(src).toContain("Couldn't load checkout");
    expect(src).toContain('data-testid="checkout-empty"');
    expect(src).toContain('data-testid="checkout-success"');
  });

  it("ProductDetail.tsx renders distinct loading, failed, empty, and success states", () => {
    const src = fs.readFileSync("src/components/store/ProductDetail.tsx", "utf8");
    expect(src).toContain('data-testid="pdp-loading"');
    expect(src).toContain('data-testid="pdp-failed"');
    expect(src).toContain('data-testid="pdp-empty"');
    expect(src).toContain('data-testid="pdp-success"');
  });
});
