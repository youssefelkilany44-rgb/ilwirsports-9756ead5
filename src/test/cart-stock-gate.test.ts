import { describe, expect, it } from "vitest";
import {
  asCartProduct,
  CART_PAID_HISTORY_STATUSES,
  evaluateCartStockGate,
} from "@/lib/cart-stock-gate";

const publishedPhysical = {
  product_kind: "physical",
  preorder: false,
  is_active: true,
  status: "published",
  archived_at: null,
  draft_of: null,
  catalog_visible: true,
};

describe("evaluateCartStockGate", () => {
  it("refuses archived or unpublished physical products", () => {
    expect(
      evaluateCartStockGate({
        quantity: 1,
        variant: { stock: 12, reserved: 0 },
        product: { ...publishedPhysical, status: "archived", is_active: false },
      }),
    ).toMatchObject({ ok: false, code: "UNAVAILABLE" });
  });

  it("refuses a fully reserved physical variant even when stock is positive", () => {
    const result = evaluateCartStockGate({
      quantity: 1,
      variant: { stock: 8, reserved: 8 },
      product: publishedPhysical,
    });
    expect(result).toEqual({
      ok: false,
      code: "INSUFFICIENT_STOCK",
      message: "This item is out of stock.",
    });
  });

  it("allows quantity up to stock minus reserved, not raw stock", () => {
    expect(
      evaluateCartStockGate({
        quantity: 4,
        variant: { stock: 12, reserved: 8 },
        product: publishedPhysical,
      }),
    ).toEqual({ ok: true });
    expect(
      evaluateCartStockGate({
        quantity: 5,
        alreadyInCart: 2,
        variant: { stock: 12, reserved: 8 },
        product: publishedPhysical,
      }),
    ).toEqual({
      ok: false,
      code: "INSUFFICIENT_STOCK",
      message: "Only 4 left in stock — you already have 2 in your bag.",
    });
  });

  it("does not stock-gate power_up entitlements", () => {
    expect(
      evaluateCartStockGate({
        quantity: 3,
        variant: { stock: 0, reserved: 0 },
        product: {
          ...publishedPhysical,
          product_kind: "power_up",
          catalog_visible: false,
        },
      }),
    ).toEqual({ ok: true });
  });

  it("does not stock-gate preorder physical lines", () => {
    expect(
      evaluateCartStockGate({
        quantity: 2,
        variant: { stock: 0, reserved: 0 },
        product: { ...publishedPhysical, preorder: true },
      }),
    ).toEqual({ ok: true });
  });

  it("refuses unknown product kinds rather than guessing inventory policy", () => {
    // Spec 015 made `digital_download` a KNOWN kind, so the unknown-kind control
    // now uses a kind no resolver recognises.
    expect(
      evaluateCartStockGate({
        quantity: 1,
        variant: { stock: 10, reserved: 0 },
        product: { ...publishedPhysical, product_kind: "teleport_pass" },
      }),
    ).toMatchObject({ ok: false, code: "UNAVAILABLE" });
  });

  it("015: a digital_download has no finite stock, so zero stock does not block the bag", () => {
    expect(
      evaluateCartStockGate({
        quantity: 1,
        variant: { stock: 0, reserved: 0 },
        product: { ...publishedPhysical, product_kind: "digital_download" },
      }),
    ).toEqual({ ok: true });
  });

  it("015: a physical product overridden to unlimited inventory skips the stock check", () => {
    expect(
      evaluateCartStockGate({
        quantity: 3,
        variant: { stock: 0, reserved: 0 },
        product: { ...publishedPhysical, inventory_policy: "unlimited" },
      }),
    ).toEqual({ ok: true });
  });

  it("015: a plain physical product with zero stock is still refused (legacy unchanged)", () => {
    expect(
      evaluateCartStockGate({
        quantity: 1,
        variant: { stock: 0, reserved: 0 },
        product: { ...publishedPhysical },
      }),
    ).toMatchObject({ ok: false, code: "INSUFFICIENT_STOCK" });
  });

  it("aligns welcome paid-history with the quote engine", () => {
    expect(CART_PAID_HISTORY_STATUSES).toEqual([
      "paid",
      "packed",
      "shipped",
      "delivered",
      "refund_requested",
      "refunded",
    ]);
  });

  it("unwraps a one-row PostgREST embed array", () => {
    expect(asCartProduct([{ status: "published", is_active: true }])).toEqual({
      status: "published",
      is_active: true,
    });
    expect(asCartProduct(null)).toBeNull();
  });
});
