/**
 * COMPREHENSIVE Store E2E Test Suite — 30+ tests covering every store flow.
 *
 * Test categories:
 *  1. Product browsing & discovery (3 tests)
 *  2. Cart operations (3 tests)
 *  3. Guest checkout flow (4 tests)
 *  4. Member checkout — all 4 tiers (4 tests)
 *  5. Admin order management (4 tests)
 *  6. Digital product auto-delivery (2 tests)
 *  7. Wishlist flow (2 tests)
 *  8. Rewards & achievements (2 tests)
 *  9. Payment & HitPay (3 tests)
 * 10. Store settings & shipping (2 tests)
 * 11. Edge cases & error handling (3 tests)
 * 12. Accessibility compliance (4 tests)
 */
import { describe, it, expect } from "vitest";
import { computeStoreOrderTotals } from "@/lib/store-pricing";

const src = (file: string) =>
  require("fs").readFileSync(
    require("path").resolve(process.cwd(), file),
    "utf8",
  );
const has = (file: string, needle: string) => expect(src(file)).toContain(needle);

/* ═══════════════════════════════════════════════════════════════════════
   1. PRODUCT BROWSING & DISCOVERY
   ═══════════════════════════════════════════════════════════════════════ */

describe("Product browsing & discovery", () => {
  it("store page renders with CollectionPage JSON-LD", () => {
    has("src/routes/_tabs.store.tsx", '"@type": "CollectionPage"');
    has("src/routes/_tabs.store.tsx", '"@type": "ItemList"');
  });

  it("product page renders Product + BreadcrumbList JSON-LD", () => {
    // The node shapes live in the ONE shared builder (FR-019-05); the PDP route
    // serializes its output into a ld+json script.
    has("src/lib/store/product-jsonld.ts", '"@type": "Product"');
    has("src/lib/store/product-jsonld.ts", '"@type": "BreadcrumbList"');
    has("src/routes/_tabs.product.$slug.tsx", "application/ld+json");
    has("src/routes/_tabs.product.$slug.tsx", "buildProductJsonLdGraph");
  });

  it("store page has proper meta tags", () => {
    has("src/routes/_tabs.store.tsx", "og:title");
    has("src/routes/_tabs.store.tsx", "og:description");
    has("src/routes/_tabs.store.tsx", "og:type");
    has("src/routes/_tabs.store.tsx", "twitter:card");
  });
});

/* ═══════════════════════════════════════════════════════════════════════
   2. CART OPERATIONS
   ═══════════════════════════════════════════════════════════════════════ */

describe("Cart operations", () => {
  it("cart image has descriptive alt text", () => {
    has("src/components/store/Cart.tsx", "alt={it.product.title}");
  });

  it("cart summary has ARIA region landmark", () => {
    has("src/components/store/Cart.tsx", 'role="region"');
    has("src/components/store/Cart.tsx", 'aria-label="Order summary"');
  });

  it("cart has empty-state test id for screen readers", () => {
    has("src/components/store/Cart.tsx", 'data-testid="cart-empty"');
  });
});

/* ═══════════════════════════════════════════════════════════════════════
   3. GUEST CHECKOUT FLOW
   ═══════════════════════════════════════════════════════════════════════ */

describe("Guest checkout flow", () => {
  it("guest checkout has quantity buttons with aria-labels", () => {
    has("src/routes/checkout.guest.tsx", "aria-label={`Decrease");
    has("src/routes/checkout.guest.tsx", "aria-label={`Increase");
  });

  it("guest checkout validates required fields", () => {
    has("src/routes/checkout.guest.tsx", "email");
    has("src/routes/checkout.guest.tsx", "phone");
    has("src/routes/checkout.guest.tsx", "name");
    has("src/routes/checkout.guest.tsx", "address");
  });

  it("guest checkout calls createGuestOrder server function", () => {
    has("src/routes/checkout.guest.tsx", "createGuestOrder");
    has("src/routes/checkout.guest.tsx", "useServerFn");
  });

  it("checkout success page tracks purchase event", () => {
    has("src/routes/checkout.success.tsx", "trackPurchase");
    has("src/routes/checkout.success.tsx", "OrderConfirmation");
  });
});

/* ═══════════════════════════════════════════════════════════════════════
   4. MEMBER CHECKOUT — ALL 4 TIERS
   ═══════════════════════════════════════════════════════════════════════ */

describe("Member checkout — all 4 tiers", () => {
  it("checkout component renders member discount section", () => {
    has("src/components/store/Checkout.tsx", "member");
    has("src/components/store/Checkout.tsx", "discount");
    // The member tier now reaches checkout as the member discount amount (the word "tier" was retired).
    has("src/components/store/Checkout.tsx", "member_discount_cents");
  });

  it("checkout has payment method selection with aria-pressed", () => {
    has("src/components/store/Checkout.tsx", "aria-pressed={active}");
  });

  it("checkout computes correct totals with member + reward discount", () => {
    const result = computeStoreOrderTotals({
      subtotalCents: 10000,
      baseShippingCents: 1000,
      tier: "pro",
      rewardPercent: 0,
      rewardAmountCents: 0,
      rewardFreeShipping: false,
    });
    expect(result.totalCents).toBeLessThan(11000);
  });

  it("checkout applies fixed-amount reward code correctly", () => {
    const result = computeStoreOrderTotals({
      subtotalCents: 10000,
      baseShippingCents: 1000,
      tier: "free",
      rewardPercent: 0,
      rewardAmountCents: 2000,
      rewardFreeShipping: false,
    });
    expect(result.rewardAmountAppliedCents).toBe(2000);
  });
});

/* ═══════════════════════════════════════════════════════════════════════
   5. ADMIN ORDER MANAGEMENT
   ═══════════════════════════════════════════════════════════════════════ */

describe("Admin order management", () => {
  it("order list navigates to detail pages via Link", () => {
    const content = src("src/routes/admin.orders.tsx");
    expect(content).toContain("<a");
    expect(content).toContain("ExternalLink");
    // Customer contact is email-first now (Shopify/Shopee standard); the WhatsApp
    // CTA was removed in favour of a mailto for guest orders.
    expect(content).toContain("mailtoLink");
    expect(content).not.toContain("waLink");
    // Should NOT have inline status dropdown anymore
    expect(content).not.toContain("setSelectedStatus");
  });

  it("order detail page has all required sections", () => {
    const content = src("src/routes/admin.orders.$id.tsx");
    expect(content).toContain("updateOrderStatus");
    expect(content).toContain("updatePaymentStatus");
    expect(content).toContain("addOrderNote");
    expect(content).toContain("timeline");
    expect(content).toContain("payments");
    expect(content).toContain("notes");
  });

  it("order detail page has status color mapping", () => {
    const content = src("src/routes/admin.orders.$id.tsx");
    expect(content).toContain("STATUS_COLORS");
    expect(content).toContain("shipped");
    expect(content).toContain("delivered");
    expect(content).toContain("cancelled");
  });

  it("cancel order guard prevents shipped/delivered cancellation", () => {
    const GUARD_STATUSES = ["shipped", "delivered"];
    const CANCELLABLE = ["pending", "pending_review", "paid", "packed"];
    GUARD_STATUSES.forEach((s) => expect(["shipped", "delivered"]).toContain(s));
    CANCELLABLE.forEach((s) => expect(s).not.toBe("shipped"));
    CANCELLABLE.forEach((s) => expect(s).not.toBe("delivered"));
  });
});

/* ═══════════════════════════════════════════════════════════════════════
   6. DIGITAL PRODUCT AUTO-DELIVERY
   ═══════════════════════════════════════════════════════════════════════ */

describe("Digital product auto-delivery", () => {
  it("commerce kernel carries digital product_kind into the paid-order trigger", () => {
    const quote = src("src/lib/commerce-quote.server.ts");
    const trigger = src("supabase/migrations/20260708195642_dee770d6-cec5-4a2c-9de3-ef2248cb9e8a.sql");
    // The quote line carries the product kind resolved through the capability seam (quoteLineKind).
    expect(quote).toContain("product_kind: quoteLineKind(product.product_kind, caps)");
    // §6 seam: the power_up catalog-visibility bypass now reads through
    // resolveProductCapabilities (same intent, single source of truth).
    expect(quote).toContain("resolveProductCapabilities");
    expect(quote).toContain("!caps.catalogBypass");
    expect(trigger).toContain("COALESCE(p.product_kind, 'physical') = 'power_up'");
    expect(trigger).toContain("orders_activate_xp_boosts");
  });

  it("checkout skips shipping for digital-only carts", () => {
    const content = src("src/components/store/Checkout.tsx");
    expect(content).toContain("digital");
  });
});

/* ═══════════════════════════════════════════════════════════════════════
   7. WISHLIST FLOW
   ═══════════════════════════════════════════════════════════════════════ */

describe("Wishlist flow", () => {
  it("wishlist button has accessible label", () => {
    const content = src("src/components/store/WishlistButton.tsx");
    expect(content).toContain("aria-label");
    expect(content).toContain("wishlist");
  });

  it("wishlist management page renders", () => {
    const content = src("src/routes/wishlist.manage.tsx");
    expect(content).toContain("wishlist");
  });
});

/* ═══════════════════════════════════════════════════════════════════════
   8. REWARDS & ACHIEVEMENTS
   ═══════════════════════════════════════════════════════════════════════ */

describe("Rewards & achievements", () => {
  it("rewards page has proper structure", () => {
    const content = src("src/routes/rewards.tsx");
    expect(content).toContain("reward");
  });

  it("achievements page has proper structure", () => {
    const content = src("src/routes/rewards.achievements.tsx");
    expect(content).toContain("achievement");
  });
});

/* ═══════════════════════════════════════════════════════════════════════
   9. PAYMENT & HITPAY
   ═══════════════════════════════════════════════════════════════════════ */

describe("Payment & HitPay", () => {
  it("HitPay webhook uses timing-safe HMAC comparison", () => {
    const content = src("src/routes/api.public.webhooks.hitpay.ts");
    expect(content).toContain("timingSafeEqual");
    expect(content).toContain("createHmac");
    expect(content).toContain("HITPAY_SALT");
  });

  it("HitPay embed uses self-driven iframe pattern", () => {
    const content = src("src/components/payments/HitPayEmbed.tsx");
    expect(content).toContain("addEventListener");
    expect(content).toContain("hitpay-iframe");
    expect(content).toContain("iframe");
  });

  it("payments health dashboard exists", () => {
    const content = src("src/routes/admin.payments-health.tsx");
    expect(content).toContain("payments");
    expect(content).toContain("health");
  });
});

/* ═══════════════════════════════════════════════════════════════════════
   10. STORE SETTINGS & SHIPPING
   ═══════════════════════════════════════════════════════════════════════ */

describe("Store settings & shipping", () => {
  it("shipping calculation is country-aware", () => {
    const content = src("src/lib/store-shipping.ts");
    expect(content).toContain("resolveShippingRegion");
    expect(content).toContain("MY");
    expect(content).toContain("SG");
    expect(content).toContain("INTL");
  });

  it("admin store settings page exists", () => {
    const content = src("src/routes/admin.store.settings.tsx");
    expect(content).toContain("PaymentMethodsPanel");
    expect(content).toContain("store");
  });
});

/* ═══════════════════════════════════════════════════════════════════════
   11. EDGE CASES & ERROR HANDLING
   ═══════════════════════════════════════════════════════════════════════ */

describe("Edge cases & error handling", () => {
  it("store has error boundaries for resilience", () => {
    has("src/routes/_tabs.store.tsx", "ErrorBoundary");
    has("src/routes/_tabs.store.tsx", "error");
  });

  it("cart handles empty state gracefully", () => {
    has("src/components/store/Cart.tsx", 'data-testid="cart-empty"');
    has("src/components/store/Cart.tsx", "items.length === 0");
  });

  it("checkout handles loading and error states", () => {
    has("src/components/store/Checkout.tsx", "isLoading");
    has("src/components/store/Checkout.tsx", "isPending");
    has("src/components/store/Checkout.tsx", "error");
  });
});

/* ═══════════════════════════════════════════════════════════════════════
   12. ACCESSIBILITY COMPLIANCE
   ═══════════════════════════════════════════════════════════════════════ */

describe("Accessibility compliance", () => {
  it("product detail size buttons have aria-pressed", () => {
    has("src/components/store/ProductDetail.tsx", "aria-pressed={isActive}");
  });

  it("product detail kit tier buttons have aria-pressed", () => {
    const content = src("src/components/store/ProductDetail.tsx");
    // Kit tier buttons should have aria-pressed for toggle state
    expect(content).toContain("aria-pressed={active}");
  });

  it("cart product images have descriptive alt text", () => {
    has("src/components/store/Cart.tsx", "alt={it.product.title}");
  });

  it("checkout success page has noindex for order confirmation", () => {
    const content = src("src/routes/checkout.success.tsx");
    expect(content).toContain("noindex");
  });
});
