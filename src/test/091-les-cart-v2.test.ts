/**
 * LES step 2/3 (2026-12-09): the guest cart v2 carries product/variant ids,
 * unit price, custom dimensions and payment rails so checkout and
 * revalidation never trust stale money. These tests pin the pure cart math
 * that the drawer, checkout and PDP rely on.
 */
import { beforeEach, describe, expect, it } from "vitest";
import {
  addToLesCart,
  lesCartRailSupport,
  lesCartSubtotal,
  lesFreeShippingProgress,
  readLesCart,
  removeLesCartLine,
  restoreLesCartLine,
  setLesCartQty,
  validateLesCartAgainstLiveCatalog,
  type LesCartLine,
} from "@/lib/les/cart";
import type { LesProduct } from "@/lib/les/catalog";

const baseLine: LesCartLine = {
  slug: "set-01",
  title: "Ayatul Kursi Set 01",
  finish: "gold",
  size: "medium",
  qty: 1,
  product_id: "p1",
  variant_id: "v1",
  unit_price_cents: 50000,
  currency: "MYR",
  rails: { whatsapp: true, hitpay: false, duitnow: false },
};

const catalog: LesProduct[] = [
  {
    id: "p1",
    slug: "set-01",
    title: "Ayatul Kursi Set 01",
    description: null,
    price_cents: 50000,
    currency: "MYR",
    thumb_url: "https://example.com/a.webp",
    is_early_access: false,
    early_access_price_cents: null,
    early_access_until: null,
    meta: {},
    payment_rails: { whatsapp: true, hitpay: false, duitnow: false },
    variants: [
      { id: "v1", sku: "S01-G-M", size: "medium", color: "gold", stock: 5, price_cents: null },
    ],
  } as unknown as LesProduct,
];

beforeEach(() => {
  window.localStorage.clear();
});

describe("LES cart v2", () => {
  it("merges identical lines and keeps custom-size lines separate", () => {
    addToLesCart(baseLine);
    const merged = addToLesCart({ ...baseLine, qty: 2 });
    expect(merged).toHaveLength(1);
    expect(merged[0].qty).toBe(3);

    const custom = addToLesCart({
      ...baseLine,
      size: "custom",
      custom: { width: "120", height: "80", unit: "cm", note: "" },
    });
    expect(custom).toHaveLength(2);
  });

  it("setLesCartQty is index-based and removes lines at qty 0", () => {
    addToLesCart(baseLine);
    addToLesCart({ ...baseLine, slug: "set-03", title: "Set 03", unit_price_cents: 70000 });
    let cart = setLesCartQty(0, 5);
    expect(cart[0].qty).toBe(5);
    cart = setLesCartQty(0, 0);
    expect(cart).toHaveLength(1);
    expect(cart[0].slug).toBe("set-03");
  });

  it("remove + restore reinserts the same line at its position (undo)", () => {
    addToLesCart(baseLine);
    addToLesCart({ ...baseLine, slug: "set-03", title: "Set 03" });
    const { removed } = removeLesCartLine(0);
    expect(readLesCart()).toHaveLength(1);
    const restored = restoreLesCartLine(0, removed!);
    expect(restored[0].slug).toBe("set-01");
  });

  it("subtotal sums unit_price_cents * qty and ignores priceless lines", () => {
    addToLesCart({ ...baseLine, qty: 2 });
    addToLesCart({ ...baseLine, slug: "art-x", title: "Art X", unit_price_cents: null });
    expect(lesCartSubtotal(readLesCart())).toBe(100000);
  });

  it("free-shipping progress reads les_shipping_rates", () => {
    addToLesCart({ ...baseLine, qty: 1 });
    const rates = [{ region: "MY", rate_cents: 1500, free_above_cents: 80000 }];
    let p = lesFreeShippingProgress(readLesCart(), rates, "MY");
    expect(p).toEqual({ freeAbove: 80000, remaining: 30000, unlocked: false });
    addToLesCart({ ...baseLine, qty: 1 });
    p = lesFreeShippingProgress(readLesCart(), rates, "MY");
    expect(p.unlocked).toBe(true);
  });

  it("rail support flags mixed carts", () => {
    addToLesCart(baseLine);
    let r = lesCartRailSupport(readLesCart());
    expect(r).toEqual({ whatsappAll: true, onlineAll: false, mixed: false });
    addToLesCart({ ...baseLine, slug: "set-04", title: "Set 04", rails: { whatsapp: false, hitpay: true, duitnow: false } });
    r = lesCartRailSupport(readLesCart());
    expect(r.mixed).toBe(true);
    expect(r.onlineAll).toBe(false);
    expect(r.whatsappAll).toBe(false);
  });

  it("revalidation refreshes price/variant/rails and reports changes", () => {
    addToLesCart({ ...baseLine, unit_price_cents: 45000, rails: null });
    const { lines, changes } = validateLesCartAgainstLiveCatalog(readLesCart(), catalog);
    expect(lines).toHaveLength(1);
    expect(lines[0].unit_price_cents).toBe(50000);
    expect(lines[0].variant_id).toBe("v1");
    expect(lines[0].rails?.whatsapp).toBe(true);
    expect(changes.some((c) => c.includes("price updated"))).toBe(true);
  });

  it("revalidation drops lines whose product disappeared", () => {
    addToLesCart({ ...baseLine, slug: "gone", title: "Gone" });
    const { lines, changes } = validateLesCartAgainstLiveCatalog(readLesCart(), catalog);
    expect(lines).toHaveLength(0);
    expect(changes.some((c) => c.includes("no longer available"))).toBe(true);
  });
});
