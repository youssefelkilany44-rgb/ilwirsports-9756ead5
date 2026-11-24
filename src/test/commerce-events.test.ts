import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  __resetCommerceEventsForTests,
  trackAddPaymentInfo,
  trackAddShippingInfo,
  trackAddToCart,
  trackBeginCheckout,
  trackPurchase,
  trackRefund,
  trackRemoveFromCart,
  trackSelectItem,
  trackViewCart,
  trackViewItem,
  trackViewItemList,
} from "@/lib/commerce-events";

const gtag = vi.fn();
const fbq = vi.fn();
const testWindow = window as Window & { gtag?: typeof gtag; fbq?: typeof fbq };

const item = {
  item_id: "variant-1",
  item_name: "ILWIR Home Kit",
  price: 129.9,
  quantity: 2,
  currency: "MYR",
};

beforeEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
  window.localStorage.setItem("ilwir.ads_consent", "granted");
  __resetCommerceEventsForTests();
  gtag.mockReset();
  fbq.mockReset();
  testWindow.gtag = gtag;
  testWindow.fbq = fbq;
});

describe("commerce analytics dispatch", () => {
  it("maps each commerce helper to GA4 and Meta with normalized value/currency", async () => {
    trackViewItem(item);
    trackAddToCart(item);
    trackBeginCheckout({ items: [item], value: 259.8, currency: "MYR" });
    await trackPurchase({
      transaction_id: "order-1",
      items: [item],
      value: 259.8,
      currency: "MYR",
    }, async () => true);

    expect(gtag.mock.calls.map(([command, name]) => [command, name])).toEqual([
      ["event", "view_item"],
      ["event", "add_to_cart"],
      ["event", "begin_checkout"],
      ["event", "purchase"],
    ]);
    expect(fbq.mock.calls.map(([command, name]) => [command, name])).toEqual([
      ["track", "ViewContent"],
      ["track", "AddToCart"],
      ["track", "InitiateCheckout"],
      ["track", "Purchase"],
    ]);
    for (const call of [...gtag.mock.calls, ...fbq.mock.calls]) {
      expect(call[2]).toEqual(expect.objectContaining({ value: 259.8, currency: "MYR" }));
    }
  });

  it("does not dispatch BROWSING events when consent is denied", () => {
    window.localStorage.setItem("ilwir.ads_consent", "denied");

    trackViewItem(item);
    trackAddToCart(item);
    trackBeginCheckout({ items: [item], value: 259.8, currency: "MYR" });

    expect(gtag).not.toHaveBeenCalled();
    expect(fbq).not.toHaveBeenCalled();
  });

  it("T-014-071 SUPERSEDES THE OLD CONTRACT: a PURCHASE is still measured without ad consent", async () => {
    // This assertion was `expect(gtag).not.toHaveBeenCalled()` for purchase too.
    // Spec 014 T-014-071 deliberately reverses it: consent and conversion
    // measurement are two switches, not one. Refusing ad consent used to delete
    // revenue from measurement, which is not what Consent Mode v2 is for — the
    // tag still sends a cookieless ping, so the conversion is counted without
    // personalising anyone. The personalised channel (Meta) stays gated, and
    // that is asserted here as the negative control.
    window.localStorage.setItem("ilwir.ads_consent", "denied");

    await trackPurchase({ transaction_id: "order-denied", items: [item], value: 259.8, currency: "MYR" }, async () => true);

    expect(gtag).toHaveBeenCalledTimes(1);
    expect(gtag.mock.calls[0][1]).toBe("purchase");
    expect(fbq).not.toHaveBeenCalled();
  });

  it("does not throw or dispatch when targets are undefined", () => {
    delete testWindow.gtag;
    delete testWindow.fbq;

    expect(() => trackViewItem(item)).not.toThrow();
    expect(() =>
      trackPurchase({
        transaction_id: "order-no-target",
        items: [item],
        value: 259.8,
        currency: "MYR",
      }, async () => true),
    ).not.toThrow();
  });

  it("de-duplicates purchase by transaction id", async () => {
    const purchase = {
      transaction_id: "order-duplicate",
      items: [item],
      value: 259.8,
      currency: "MYR",
    };
    await trackPurchase(purchase, async () => true);
    await trackPurchase(purchase, async () => true);

    expect(gtag).toHaveBeenCalledTimes(1);
    expect(fbq).toHaveBeenCalledTimes(1);
  });

  it("covers the full canonical funnel with real GA4 names (Meta only where a pixel exists)", () => {
    trackViewItemList([item]);
    trackSelectItem(item);
    trackRemoveFromCart(item);
    trackViewCart({ items: [item], value: 259.8, currency: "MYR" });
    trackAddShippingInfo({ items: [item], value: 259.8, currency: "MYR" });
    trackAddPaymentInfo({ items: [item], value: 259.8, currency: "MYR" });
    trackRefund({ transaction_id: "order-1", items: [item], value: 259.8, currency: "MYR" });

    // GA4 carries the whole funnel alone; Meta has no matching pixel events
    // for list/select/remove/cart/shipping/payment/refund and must stay silent.
    expect(gtag.mock.calls.map(([command, name]) => [command, name])).toEqual([
      ["event", "view_item_list"],
      ["event", "select_item"],
      ["event", "remove_from_cart"],
      ["event", "view_cart"],
      ["event", "add_shipping_info"],
      ["event", "add_payment_info"],
      ["event", "refund"],
    ]);
    expect(fbq.mock.calls.map(([command, name]) => [command, name])).toEqual([
      ["track", "ViewContent"],
    ]);
    for (const call of gtag.mock.calls) {
      expect(call[2]).toEqual(expect.objectContaining({ value: 259.8, currency: "MYR" }));
    }
    // The refund references the ORIGINAL purchase transaction id.
    const refundPayload = gtag.mock.calls.find(([, name]) => name === "refund")![2];
    expect(refundPayload.transaction_id).toBe("order-1");
  });

  it("refuses a refund event without a transaction id (never nets out the wrong purchase)", () => {
    trackRefund({ transaction_id: "", items: [item], value: 259.8, currency: "MYR" });
    expect(gtag).not.toHaveBeenCalled();
    expect(fbq).not.toHaveBeenCalled();
  });
});
