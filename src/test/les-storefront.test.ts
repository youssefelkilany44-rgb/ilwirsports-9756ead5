import { describe, expect, it, beforeEach } from "vitest";
import {
  lesFinishOptions,
  lesHasPrice,
  lesMeta,
  lesSizeOptions,
  lesWhatsAppLink,
  LES_PREVIEW_PRODUCTS,
  LES_WHATSAPP_NUMBER,
  type LesProduct,
} from "@/lib/les/catalog";
import { addToLesCart, clearLesCart, lesCartCount, readLesCart, setLesCartQty } from "@/lib/les/cart";

const placeholder: LesProduct = {
  id: "p1",
  slug: "les-set-01",
  title: "Set 01",
  description: null,
  price_cents: 0,
  currency: "MYR",
  thumb_url: "/les/sets/set-01.webp",
  metadata: { les: { placeholder: true, finish_options: ["gold", "rose_gold", "silver"], size_options: ["custom"] } },
};

describe("les catalog", () => {
  it("never treats a placeholder zero-price row as purchasable", () => {
    expect(lesHasPrice(placeholder)).toBe(false);
    expect(lesHasPrice({ ...placeholder, price_cents: 5900, metadata: { les: { placeholder: true } } })).toBe(false);
    expect(lesHasPrice({ ...placeholder, price_cents: 5900, metadata: { les: {} } })).toBe(true);
  });

  it("reads finish/size options from metadata.les with documented defaults", () => {
    expect(lesFinishOptions(placeholder)).toEqual(["gold", "rose_gold", "silver"]);
    expect(lesSizeOptions(placeholder)).toEqual(["custom"]);
    expect(lesMeta({ ...placeholder, metadata: null })).toEqual({});
  });

  it("builds a wa.me order link against the shop number", () => {
    const link = lesWhatsAppLink(["Salam! I would like to order:", "Set 01 x1"]);
    expect(link.startsWith(`https://wa.me/${LES_WHATSAPP_NUMBER}?text=`)).toBe(true);
    expect(decodeURIComponent(link.split("text=")[1])).toContain("Set 01 x1");
  });

  it("preview products are placeholders with committed set images", () => {
    // 17 sets: 01, 03-18 (Set 02's Drive folder is empty, 2026-12-09).
    expect(LES_PREVIEW_PRODUCTS).toHaveLength(17);
    for (const p of LES_PREVIEW_PRODUCTS) {
      expect(lesHasPrice(p)).toBe(false);
      expect(p.thumb_url?.startsWith("/les/sets/")).toBe(true);
    }
  });
});

describe("les cart", () => {
  beforeEach(() => clearLesCart());

  it("adds, merges and updates lines", () => {
    addToLesCart({ slug: "les-set-01", title: "Set 01", finish: "gold", size: "custom", qty: 1 });
    addToLesCart({ slug: "les-set-01", title: "Set 01", finish: "gold", size: "custom", qty: 2 });
    let cart = readLesCart();
    expect(cart).toHaveLength(1);
    expect(lesCartCount(cart)).toBe(3);
    cart = setLesCartQty("les-set-01", "gold", "custom", 0);
    expect(cart).toHaveLength(0);
  });

  it("keeps different finish/size choices as separate lines", () => {
    addToLesCart({ slug: "les-set-01", title: "Set 01", finish: "gold", size: null, qty: 1 });
    addToLesCart({ slug: "les-set-01", title: "Set 01", finish: "silver", size: null, qty: 1 });
    expect(readLesCart()).toHaveLength(2);
  });

  it("survives corrupted storage", () => {
    window.localStorage.setItem("les_cart_v1", "{not json");
    expect(readLesCart()).toEqual([]);
    clearLesCart();
  });
});
