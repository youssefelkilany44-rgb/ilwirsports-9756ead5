/**
 * 022 / C2-02 — shipment truth for customer orders and the admin write path.
 *
 * Owner screenshot 2026-10-24: a DIGITAL order ("[QA] Free Dua Card (PDF)",
 * Ready to download) showed a courier card (QA COURIER (SANDBOX) · QAD3TRACK0001)
 * with a TRACK button, and a timeline with Packed / Shipped / Delivered steps.
 * A digital order never ships, so none of that may render. These tests pin the
 * pure rules; the React and server tests live next to them.
 *
 * Evidence class: LOCAL_TESTED (source rules only, no live data read).
 */
import { describe, expect, it } from "vitest";
import {
  isCustomerTrackingUrl,
  parcelTrackingVisible,
  shipmentWriteRefusal,
} from "@/lib/store/order-shipment-guard";
import { cardOrderItems, quoteLinesForCard } from "@/lib/store/order-quote-lines";

const PHYSICAL_QUOTE = {
  lines: [{ variant_id: "v-jersey", product_kind: "physical", delivery_method: "shipping" }],
};
const DIGITAL_QUOTE = {
  lines: [{ variant_id: "v-pdf", product_kind: "power_up", delivery_method: "download" }],
};
const UNLOCK_QUOTE = {
  lines: [{ variant_id: "v-boost", product_kind: "power_up", delivery_method: "account_unlock" }],
};
const MIXED_QUOTE = { lines: [...PHYSICAL_QUOTE.lines, ...DIGITAL_QUOTE.lines] };
const INDETERMINATE_QUOTE = {
  lines: [{ variant_id: "v-odd", product_kind: "physical", delivery_method: "teleport" }],
};

describe("isCustomerTrackingUrl: the TRACK link is https on a real courier host", () => {
  it("accepts an https courier link", () => {
    expect(isCustomerTrackingUrl("https://www.jtexpress.my/track?awb=630123456789")).toBe(true);
  });

  it.each([
    ["plain http", "http://www.jtexpress.my/track"],
    ["javascript scheme", "javascript:alert(1)"],
    ["data scheme", "data:text/html,<script>x</script>"],
    ["empty", ""],
    ["bare hash", "#"],
    ["not a url", "not a url"],
    ["localhost", "https://localhost:3000/track"],
    ["loopback", "https://127.0.0.1/track"],
    ["unspecified 0.0.0.0", "https://0.0.0.0/track"],
    ["example.com", "https://tracking.example.com/QAD3TRACK0001"],
    ["example.org", "https://example.org/track"],
    [".test host", "https://tracker.test/track"],
    ["embedded credentials", "https://user:secret@www.jtexpress.my/track"],
    ["over 500 characters", `https://www.jtexpress.my/${"a".repeat(600)}`],
  ])("rejects %s", (_name, url) => {
    expect(isCustomerTrackingUrl(url)).toBe(false);
  });
});

describe("parcelTrackingVisible: the courier card needs a physical line AND a tracking number", () => {
  it("shows for a physical order with a tracking number", () => {
    expect(parcelTrackingVisible({ quoteLines: quoteLinesForCard(PHYSICAL_QUOTE), trackingNumber: "630123" })).toBe(true);
  });

  it("hides for a physical order without a tracking number", () => {
    expect(parcelTrackingVisible({ quoteLines: quoteLinesForCard(PHYSICAL_QUOTE), trackingNumber: null })).toBe(false);
    expect(parcelTrackingVisible({ quoteLines: quoteLinesForCard(PHYSICAL_QUOTE), trackingNumber: "  " })).toBe(false);
  });

  it("NEGATIVE CONTROL: hides for a digital-only order even when a tracking number exists (the QA screenshot)", () => {
    expect(parcelTrackingVisible({ quoteLines: quoteLinesForCard(DIGITAL_QUOTE), trackingNumber: "QAD3TRACK0001" })).toBe(false);
  });

  it("hides for an account-unlock order and for an indeterminate delivery atom", () => {
    expect(parcelTrackingVisible({ quoteLines: quoteLinesForCard(UNLOCK_QUOTE), trackingNumber: "X1" })).toBe(false);
    expect(parcelTrackingVisible({ quoteLines: quoteLinesForCard(INDETERMINATE_QUOTE), trackingNumber: "X1" })).toBe(false);
  });

  it("keeps the legacy parcel default for a pre-quote order (no usable lines)", () => {
    expect(parcelTrackingVisible({ quoteLines: null, trackingNumber: "LEGACY-1" })).toBe(true);
  });

  it("shows for a mixed order, because a physical line ships", () => {
    expect(parcelTrackingVisible({ quoteLines: quoteLinesForCard(MIXED_QUOTE), trackingNumber: "630123" })).toBe(true);
  });
});

describe("shipmentWriteRefusal: admin and MCP refuse shipment fields the order cannot carry", () => {
  it("refuses a tracking number on a digital-only order", () => {
    const refusal = shipmentWriteRefusal({ commerceQuote: DIGITAL_QUOTE, tracking_number: "QAD3TRACK0001" });
    expect(refusal?.code).toBe("digital_only_order");
    expect(refusal?.message).toMatch(/physical item/i);
  });

  it("refuses a carrier on a digital-only order", () => {
    expect(shipmentWriteRefusal({ commerceQuote: DIGITAL_QUOTE, carrier: "J&T Express" })?.code).toBe("digital_only_order");
  });

  it("refuses shipment fields on an account-unlock order", () => {
    expect(shipmentWriteRefusal({ commerceQuote: UNLOCK_QUOTE, tracking_number: "X1" })?.code).toBe("digital_only_order");
  });

  it("allows shipment fields on a physical order and on a mixed order", () => {
    expect(shipmentWriteRefusal({ commerceQuote: PHYSICAL_QUOTE, tracking_number: "630123", carrier: "J&T Express", tracking_url: "https://www.jtexpress.my/track" })).toBeNull();
    expect(shipmentWriteRefusal({ commerceQuote: MIXED_QUOTE, tracking_number: "630123" })).toBeNull();
  });

  it("allows shipment fields on a pre-quote order (legacy parcel default)", () => {
    expect(shipmentWriteRefusal({ commerceQuote: null, tracking_number: "LEGACY-1" })).toBeNull();
  });

  it("refuses a non-https tracking link on a physical order", () => {
    expect(shipmentWriteRefusal({ commerceQuote: PHYSICAL_QUOTE, tracking_url: "http://www.jtexpress.my/track" })?.code).toBe("tracking_url_not_https");
    expect(shipmentWriteRefusal({ commerceQuote: PHYSICAL_QUOTE, tracking_url: "https://tracking.example.com/x" })?.code).toBe("tracking_url_not_https");
  });

  it("treats empty strings as 'not provided', so a clear request never trips the guard", () => {
    expect(shipmentWriteRefusal({ commerceQuote: DIGITAL_QUOTE, tracking_number: "", carrier: "", tracking_url: "" })).toBeNull();
  });
});

describe("cardOrderItems: each order line knows its own delivery, and the variant id never leaves the server", () => {
  it("maps each item to the delivery of its quote line and strips variant_id", () => {
    const items = [
      { id: "i1", variant_id: "v-jersey", product_title: "Jersey", quantity: 1 },
      { id: "i2", variant_id: "v-pdf", product_title: "Dua card", quantity: 1 },
    ];
    const out = cardOrderItems(items, MIXED_QUOTE);
    expect(out.map((i) => i.fulfilment)).toEqual(["shipping", "download"]);
    expect(out[0]).not.toHaveProperty("variant_id");
    expect(out[1]).not.toHaveProperty("variant_id");
  });

  it("leaves fulfilment null for an item with no matching quote line", () => {
    expect(cardOrderItems([{ id: "i9", variant_id: "v-unknown", product_title: "X", quantity: 1 }], PHYSICAL_QUOTE)[0].fulfilment).toBeNull();
  });

  it("leaves fulfilment null for every item when the order has no quote (free claims, legacy rows)", () => {
    const out = cardOrderItems([{ id: "i1", variant_id: "v-pdf", product_title: "Dua card", quantity: 1 }], null);
    expect(out[0].fulfilment).toBeNull();
    expect(out[0]).not.toHaveProperty("variant_id");
  });
});
