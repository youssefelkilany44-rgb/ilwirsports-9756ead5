import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  __resetCommerceEventsForTests,
  trackAddToCart,
  trackBeginCheckout,
  trackPurchase,
  trackViewItem,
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
  window.localStorage.setItem("ilwir.ads_consent", "granted");
  window.sessionStorage.clear();
  __resetCommerceEventsForTests();
  gtag.mockReset();
  fbq.mockReset();
  testWindow.gtag = gtag;
  testWindow.fbq = fbq;
});

describe("commerce analytics dispatch", () => {
  it("maps each commerce helper to GA4 and Meta with normalized value/currency", () => {
    trackViewItem(item);
    trackAddToCart(item);
    trackBeginCheckout({ items: [item], value: 259.8, currency: "MYR" });
    trackPurchase({
      transaction_id: "order-1",
      items: [item],
      value: 259.8,
      currency: "MYR",
    });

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

  it("does not dispatch when consent is denied", () => {
    window.localStorage.setItem("ilwir.ads_consent", "denied");

    trackViewItem(item);
    trackAddToCart(item);
    trackBeginCheckout({ items: [item], value: 259.8, currency: "MYR" });
    trackPurchase({ transaction_id: "order-denied", items: [item], value: 259.8, currency: "MYR" });

    expect(gtag).not.toHaveBeenCalled();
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
      }),
    ).not.toThrow();
  });

  it("de-duplicates purchase by transaction id", () => {
    const purchase = {
      transaction_id: "order-duplicate",
      items: [item],
      value: 259.8,
      currency: "MYR",
    };
    trackPurchase(purchase);
    trackPurchase(purchase);

    expect(gtag).toHaveBeenCalledTimes(1);
    expect(fbq).toHaveBeenCalledTimes(1);
  });
});
