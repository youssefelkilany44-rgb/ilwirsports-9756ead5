// @vitest-environment happy-dom
import React from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render } from "@testing-library/react";
import {
  GuestCartArtworkRequestSchema,
  guestCartArtworkIds,
  projectGuestCartArtwork,
} from "@/lib/store/guest-cart-artwork";
import { GuestCartArtwork } from "@/components/store/GuestCartArtwork";
import type { ProjectedMediaSlot } from "@/lib/store/product-media-slots";
const p = "11111111-1111-4111-8111-111111111111",
  other = "22222222-2222-4222-8222-222222222222";
const v = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  second = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const product = {
  id: p,
  slug: "match-shirt",
  title: "Match Shirt",
  price_cents: 9900,
  stock: 17,
  metadata: { paid_file: "/downloads/private.pdf" },
};
const variant = { id: v, product_id: p, size: "M", color: "Emerald", price_cents: 9800, stock: 7 };
const images = [{ id: other, product_id: p, url: "/store/primary.jpg", alt: "Shirt", position: 0 }];
const slot = (key: string, url: string): ProjectedMediaSlot => ({
  slot: key as ProjectedMediaSlot["slot"],
  url,
  alt: null,
  version: 1,
  assetId: p,
  galleryImageId: null,
});
afterEach(cleanup);
describe("guest cart public artwork projection", () => {
  it("uses cart slot then exact selected variant artwork, without returning commerce or private fields", () => {
    const slots = new Map([
      [
        p,
        [
          slot("cart", "/store/cart.jpg"),
          slot("variant:" + v, "/store/medium.jpg"),
          slot("variant:" + second, "/store/large.jpg"),
        ],
      ],
    ]);
    const rows = projectGuestCartArtwork([v], [variant], [product], images, slots);
    expect(rows).toEqual([
      {
        variantId: v,
        productId: p,
        slug: "match-shirt",
        title: "Match Shirt",
        variantLabel: "M · Emerald",
        image: "/store/cart.jpg",
        fallbackImage: "/store/medium.jpg",
      },
    ]);
    expect(JSON.stringify(rows)).not.toMatch(/price_cents|stock|paid_file|private.pdf|large.jpg/);
    expect(product.price_cents).toBe(9900);
    expect(variant.stock).toBe(7);
  });
  it("uses selected variant fallback and never another variant's image", () => {
    const rows = projectGuestCartArtwork(
      [v],
      [variant],
      [product],
      images,
      new Map([
        [
          p,
          [
            slot("variant:" + v, "/store/medium.jpg"),
            slot("variant:" + second, "/store/large.jpg"),
          ],
        ],
      ]),
    );
    expect(rows[0].image).toBe("/store/medium.jpg");
    expect(rows[0].fallbackImage).toBe("/store/primary.jpg");
  });
  it("omits unknown, unpublished and QA-product mappings", () => {
    const rows = projectGuestCartArtwork(
      [v, second],
      [
        { ...variant, product_id: other },
        { ...variant, id: second },
      ],
      [{ ...product, slug: "qa-free-dua-card" }],
      images,
      new Map(),
    );
    expect(rows).toEqual([]);
  });
  it("rejects paid/signed originals and foreign-product galleries while preserving safe artwork", () => {
    const rows = projectGuestCartArtwork(
      [v],
      [variant],
      [product],
      [
        {
          product_id: p,
          url: "https://store.example/storage/v1/object/sign/digital-downloads/private.jpg?token=private",
        },
        { product_id: p, url: "/downloads/purchased.jpg" },
        { product_id: other, url: "/store/wrong-product.jpg" },
        ...images,
      ],
      new Map(),
    );
    expect(rows[0].image).toBe("/store/primary.jpg");
    expect(rows[0].fallbackImage).toBeNull();
  });
  it("uses an explicit public primary slot when no gallery or cart artwork exists", () => {
    const rows = projectGuestCartArtwork(
      [v],
      [variant],
      [product],
      [],
      new Map([[p, [slot("primary", "/store/primary-only.jpg")]]]),
    );
    expect(rows[0].image).toBe("/store/primary-only.jpg");
    expect(rows[0].fallbackImage).toBeNull();
  });

  it("uses a digital cover as a final safe fallback only for a digital product", () => {
    const slots = new Map([[p, [slot("digital_cover", "/store/digital-cover.jpg")]]]);
    const rows = projectGuestCartArtwork(
      [v],
      [variant],
      [{ ...product, product_kind: "digital_download" }],
      [],
      slots,
    );
    expect(rows[0].image).toBe("/store/digital-cover.jpg");
    expect(
      projectGuestCartArtwork(
        [v],
        [variant],
        [{ ...product, product_kind: "physical" }],
        [],
        slots,
      )[0].image,
    ).toBeNull();
  });

  it("bounds the request to twenty UUIDs and refuses tokens, prices and quantity", () => {
    expect(() => GuestCartArtworkRequestSchema.parse({ variantIds: Array(21).fill(v) })).toThrow();
    for (const field of ["guest_token", "cart_token", "quantity", "price_cents"])
      expect(() =>
        GuestCartArtworkRequestSchema.parse({ variantIds: [v], [field]: "private" }),
      ).toThrow();
    expect(() => GuestCartArtworkRequestSchema.parse({ variantIds: ["not-a-variant"] })).toThrow();
    const lines = [
      { variant_id: v.toUpperCase(), quantity: 2 },
      { variant_id: v, quantity: 7 },
      { variant_id: "invalid", quantity: 1 },
    ];
    expect(guestCartArtworkIds(lines)).toEqual([v]);
    expect(lines.map((row) => row.quantity)).toEqual([2, 7, 1]);
  });
});
describe("guest artwork rendering and recovery", () => {
  const artwork = {
    variantId: v,
    productId: p,
    slug: "match-shirt",
    title: "Match Shirt",
    variantLabel: null,
    image: "/store/cart.png",
    fallbackImage: "/store/primary.jpg",
  };
  it("reserves space and recovers optimized -> original -> approved fallback -> placeholder", () => {
    const view = render(<GuestCartArtwork artwork={artwork} />);
    const image = () => view.container.querySelector("img")!;
    expect(image().getAttribute("src")).toBe("/store/cart.webp");
    expect(image().getAttribute("width")).toBe("56");
    fireEvent.error(image());
    expect(image().getAttribute("src")).toBe("/store/cart.png");
    fireEvent.error(image());
    expect(image().getAttribute("src")).toBe("/store/primary.jpg");
    fireEvent.error(image());
    expect(view.container.querySelector("img")).toBeNull();
  });
  it("resets recovery when the selected variant changes and never renders a private source", () => {
    const view = render(<GuestCartArtwork artwork={artwork} />);
    fireEvent.error(view.container.querySelector("img")!);
    view.rerender(
      <GuestCartArtwork
        artwork={{ ...artwork, variantId: second, image: "/store/large.jpg", fallbackImage: null }}
      />,
    );
    expect(view.container.querySelector("img")?.getAttribute("src")).toBe("/store/large.jpg");
    view.rerender(
      <GuestCartArtwork
        artwork={{ ...artwork, image: "/downloads/private.jpg", fallbackImage: null }}
      />,
    );
    expect(view.container.querySelector("img")).toBeNull();
  });
});
