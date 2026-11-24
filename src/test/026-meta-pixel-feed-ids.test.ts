/**
 * Spec 026 T081 — the Meta pixel and the Meta catalog must talk about the same id.
 *
 * Advantage+ catalog ads match an event to a catalog product by `content_ids`
 * (or `contents`). Meta's own reference marks those parameters "Required for
 * Advantage+ catalog ads" on ViewContent, AddToCart and Purchase
 * (https://developers.facebook.com/docs/meta-pixel/reference, read 2026-10-28).
 *
 * The pixel used to receive the GA4 payload (`items`), which Meta does not read,
 * so the id it sent was never the id the feed publishes. This test compares the
 * two directly: the id in the pixel payload must be the `id` column of
 * /api/public/store-feed/meta.csv for the same product.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

vi.mock("@/components/ads/AdSenseLoader", () => ({ getAdsConsent: () => "granted" }));

import { trackViewItem, trackAddToCart, trackPurchase } from "@/lib/commerce-events";
import { toMetaCsv } from "@/lib/store-feed.server";
import { catalogVariantItemId, catalogItemIdFromQuote } from "@/lib/store-catalog-event-id";
import type { FeedItem } from "@/lib/store-feed.server";

const PRODUCT_ID = "6b0c2a4e-9d1f-4b3a-8f6e-2c5d7a9b1e30";
const VARIANT_ID = "4d80a22d-32e1-4bea-97a9-72f0e7e5183e";
const FEED_ID = catalogVariantItemId(PRODUCT_ID, VARIANT_ID)!;

const feedItem: FeedItem = {
  id: FEED_ID,
  itemGroupId: PRODUCT_ID,
  title: "Match Jersey",
  description: "A breathable match-day jersey.",
  link: "https://ilwirsports.app/product/match-jersey",
  imageLink: "https://cdn.example/1.webp",
  additionalImages: [],
  availability: "in_stock",
  price: "129.00 MYR",
  condition: "new",
  brand: "ILWIR SPORTS",
  size: "M",
};

type Captured = { event: string; payload: Record<string, unknown> };

let captured: Captured[] = [];

beforeEach(() => {
  captured = [];
  (globalThis as any).window = globalThis;
  (globalThis as any).fbq = (command: string, event: string, payload: Record<string, unknown>) => {
    if (command === "track") captured.push({ event, payload });
  };
});

afterEach(() => {
  delete (globalThis as any).fbq;
});

/** The id the feed publishes for this product, read from the CSV it actually serves. */
function feedIdFor(productId: string): string | null {
  const [header, ...rows] = toMetaCsv([feedItem]).split("\n");
  const columns = header.split(",");
  const idIndex = columns.indexOf("id");
  for (const row of rows) {
    const cells = row.split(",");
    if (cells[idIndex] === productId) return cells[idIndex];
  }
  return null;
}

describe("canonical product:variant attribution IDs", () => {
  const quoteLines = [
    { product_id: PRODUCT_ID, variant_id: VARIANT_ID },
    { product_id: "other-product", variant_id: "other-variant" },
  ];
  it("uses a signed quote line, not a receipt order-line UUID", () => {
    const orderLineId = "this-is-an-order-line-not-a-merchant-item";
    const eventId = catalogItemIdFromQuote(VARIANT_ID, quoteLines);
    expect(eventId).toBe(FEED_ID);
    expect(eventId).not.toBe(orderLineId);
    expect(feedIdFor(eventId!)).toBe(eventId);
  });
  it("does not invent a feed match when the quote lacks a variant", () => {
    expect(catalogItemIdFromQuote(VARIANT_ID, [])).toBeNull();
    expect(catalogItemIdFromQuote(null, quoteLines)).toBeNull();
    expect(catalogVariantItemId(PRODUCT_ID, null)).toBeNull();
  });
});

describe("the pixel sends the id the feed publishes", () => {
  it("ViewContent carries content_ids and contents for the same product id", () => {
    trackViewItem({ item_id: FEED_ID, item_name: "Match Jersey", price: 129, currency: "MYR" });

    expect(captured).toHaveLength(1);
    const { event, payload } = captured[0];
    expect(event).toBe("ViewContent");
    expect(payload.content_ids).toEqual([FEED_ID]);
    expect(payload.content_type).toBe("product");
    expect((payload.contents as Array<Record<string, unknown>>)[0]).toMatchObject({
      id: FEED_ID,
      quantity: 1,
    });
    expect(feedIdFor(FEED_ID)).toBe(FEED_ID);
  });

  it("AddToCart and server-claimed Purchase carry the same ids", async () => {
    trackAddToCart({ item_id: FEED_ID, item_name: "Match Jersey", price: 129, currency: "MYR" });
    await trackPurchase({
      items: [{ item_id: FEED_ID, item_name: "Match Jersey", price: 129, currency: "MYR" }],
      transaction_id: "order-1",
    }, async () => true);

    expect(captured.map((c) => c.event)).toEqual(["AddToCart", "Purchase"]);
    for (const { payload } of captured) {
      expect(payload.content_ids).toEqual([FEED_ID]);
      expect(payload.content_type).toBe("product");
      expect(payload.currency).toBe("MYR");
      expect(payload.value).toBe(129);
    }
  });

  it("never sends the GA4-only items key to Meta", () => {
    // Negative control for the payload shape: Meta reads content_ids/contents.
    // Sending `items` alone records an event that cannot be matched to a product.
    trackViewItem({ item_id: FEED_ID, item_name: "Match Jersey", price: 129, currency: "MYR" });
    expect(captured[0].payload).not.toHaveProperty("items");
  });

  it("keeps the GA4 payload unchanged", () => {
    const gtag = vi.fn();
    (globalThis as any).gtag = gtag;
    trackViewItem({ item_id: FEED_ID, item_name: "Match Jersey", price: 129, currency: "MYR" });

    expect(gtag).toHaveBeenCalledTimes(1);
    const [, name, payload] = gtag.mock.calls[0];
    expect(name).toBe("view_item");
    expect(payload.items[0]).toMatchObject({ item_id: FEED_ID, item_name: "Match Jersey" });
    delete (globalThis as any).gtag;
  });
});

describe("the readiness card says only what we verified", () => {
  const card = () =>
    readFileSync(resolve(__dirname, "..", "components/admin/MetaCatalogReadinessCard.tsx"), "utf8");

  it("cites Meta's own pages for the two claims it makes", () => {
    const src = card();
    expect(src).toContain("https://developers.facebook.com/docs/meta-pixel/reference");
    expect(src).toContain("https://www.facebook.com/business/help/286768115176155");
  });

  it("does not claim Malaysia is or is not eligible for Meta Shops", () => {
    const src = card();
    expect(src).toContain("Not claimed");
    // A bare assertion about the country would be a guess: the list was not readable.
    expect(src).not.toMatch(/Malaysia is not (supported|eligible)/i);
    expect(src).toMatch(/could not be\s+read/i);
  });

  it("is mounted on the connectors page, not just present on disk", () => {
    const page = readFileSync(resolve(__dirname, "..", "routes/admin.connectors.tsx"), "utf8");
    expect(page).toContain("<MetaCatalogReadinessCard");
  });
});
