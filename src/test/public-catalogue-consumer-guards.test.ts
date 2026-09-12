import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const store = readFileSync("src/lib/store.functions.ts", "utf8");

function section(start: string, end: string) {
  const from = store.indexOf(start);
  const to = store.indexOf(end, from + start.length);
  expect(from, `${start} must exist`).toBeGreaterThanOrEqual(0);
  expect(to, `${end} must exist after ${start}`).toBeGreaterThan(from);
  return store.slice(from, to);
}

describe("public catalogue customer-consumer guards", () => {
  it("checks review ownership without a revoked raw-table embed", () => {
    const review = section("export const submitReview", "export const toggleWishlist");
    expect(review).toContain("order_items(variant_id)");
    expect(review).toContain('from("product_variants")');
    expect(review).toContain("Review eligibility unavailable");
    expect(review).not.toContain("product_variants!inner(product_id)");
  });

  it("admits wishlist saves only for live public products", () => {
    const toggle = section("export const toggleWishlist", "export const listWishlist");
    const guest = section("export const saveGuestWishlist", "export const getWishlistByToken");
    expect(toggle).toContain("assertPublicWishlistProduct(data.product_id)");
    expect(guest).toContain("assertPublicWishlistProduct(data.product_id)");
    expect(store).toContain("Product is no longer available");
  });

  it("never joins raw product fields into member or token wishlist reads", () => {
    const member = section("export const listWishlist", "// PUBLIC: guests can save");
    const token = section("export const getWishlistByToken", "export const updateWishlistPrefsByToken");
    for (const consumer of [member, token]) {
      expect(consumer).toContain("loadPublicWishlistProducts");
      expect(consumer).not.toContain("products:product_id(");
    }
  });
});
