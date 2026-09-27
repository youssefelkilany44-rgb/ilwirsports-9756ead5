import { describe, expect, it, vi } from "vitest";
import * as React from "react";
import { render } from "@react-email/components";
import OrderReceipt, { template as orderReceiptTemplate } from "@/lib/email-templates/order-receipt";
import {
  isConvertedCart,
  processCartAbandonmentCore,
  type SupabaseAdminLike,
} from "@/routes/api/public/hooks/cart-abandonment";

const ORDER_ID = "11111111-2222-3333-4444-555555555555";

describe("OrderReceipt itemized breakdown", () => {
  it("does not promise guest order access before a sign-in link exists", async () => {
    const html = await render(
      React.createElement(OrderReceipt, {
        orderId: ORDER_ID,
        totalFormatted: "MYR 79.00",
        isGuest: true,
      }),
    );
    expect(html).toContain("Your payment is confirmed");
    expect(html).toContain("This receipt does not include a secure order link.");
    expect(html).toContain("Sign in to ILWIR using the email you used at checkout.");
    expect(html).toContain("If your order is not listed, contact ILWIR support.");
    expect(html).not.toContain("send a separate sign-in link");
    expect(html).not.toContain("View order");
    expect(html).not.toContain("Track my order");
    expect(html).not.toContain('href="https://ilwirsports.app/orders"');
  });

  it("keeps the private order CTA when a guest receipt link exists", async () => {
    const html = await render(
      React.createElement(OrderReceipt, {
        orderId: ORDER_ID,
        totalFormatted: "MYR 79.00",
        isGuest: true,
        magicLink: `https://ilwirsports.app/checkout/success?order_id=${ORDER_ID}&token=private-token`,
      }),
    );

    expect(html).toContain("Track my order");
    expect(html).toContain("checkout/success?order_id=");
    expect(html).not.toContain("This receipt does not include a secure order link.");
  });

  it("renders Subtotal, Discount, Shipping, Tax and Total when itemized fields are provided", async () => {
    const element = React.createElement(OrderReceipt, {
      orderId: ORDER_ID,
      totalFormatted: "MYR 135.00",
      currency: "MYR",
      itemsSummary: "ILWIR Home Kit × 1",
      shippingName: "Yusuf",
      subtotalFormatted: "MYR 129.00",
      discountFormatted: "-MYR 10.00",
      shippingFormatted: "MYR 10.00",
      taxFormatted: "MYR 6.00",
    });
    const html = await render(element);

    expect(html).toContain("ILWIR Home Kit × 1");
    expect(html).toContain("Subtotal");
    expect(html).toContain("MYR 129.00");
    expect(html).toContain("Discount");
    expect(html).toContain("-MYR 10.00");
    expect(html).toContain("Shipping");
    expect(html).toContain("MYR 10.00");
    expect(html).toContain("Tax");
    expect(html).toContain("MYR 6.00");
    expect(html).toContain("Total");
    expect(html).toContain("MYR 135.00");
  });

  it("gracefully defaults when itemized fields are missing (backward compatible)", async () => {
    const element = React.createElement(OrderReceipt, {
      orderId: ORDER_ID,
      totalFormatted: "MYR 89.00",
      itemsSummary: "Your ILWIR order",
    });
    const html = await render(element);

    // Core summary stays intact.
    expect(html).toContain("Your ILWIR order");
    expect(html).toContain("Total");
    expect(html).toContain("MYR 89.00");

    // No itemized rows without the optional fields.
    expect(html).not.toContain("Subtotal");
    expect(html).not.toContain("Discount");
    expect(html).not.toContain("Shipping");
    expect(html).not.toContain("Tax");

    // Preview data carries sample itemized fields.
    expect(orderReceiptTemplate.previewData).toEqual(
      expect.objectContaining({
        subtotalFormatted: expect.any(String),
        discountFormatted: expect.any(String),
        shippingFormatted: expect.any(String),
        taxFormatted: expect.any(String),
      }),
    );
  });
});

function makeMockDb(opts: { itemCount: number; claimWins: boolean[] }): SupabaseAdminLike {
  const claimQueue = [...opts.claimWins];
  return {
    from: (table: string) => {
      if (table === "cart_items") {
        return {
          select: () => ({
            eq: async () => ({ count: opts.itemCount, data: [], error: null }),
          }),
        };
      }
      if (table === "carts") {
        return {
          update: () => ({
            eq: () => ({
              is: (_col: string, _val: unknown) => ({
                select: () => ({
                  maybeSingle: async () => {
                    const win = claimQueue.shift() ?? false;
                    return win
                      ? { data: { id: "cart-1" }, error: null }
                      : { data: null, error: null };
                  },
                }),
              }),
            }),
          }),
        };
      }
      return {
        insert: async () => ({ data: null, error: null }),
      };
    },
  } as unknown as SupabaseAdminLike;
}

const BASE_CART = {
  id: "cart-1",
  user_id: "user-1",
  last_activity_at: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
  recovery_push_sent_at: null,
  recovery_email_sent_at: null,
};

describe("cart-abandonment atomic claim-first serialization", () => {
  it("prevents duplicate sends when two workers evaluate the same cart", async () => {
    // First worker wins the atomic claim; the second loses (row already updated).
    const db = makeMockDb({ itemCount: 2, claimWins: [true, false] });
    const enqueue = vi.fn(async () => ({ sent: true, notificationId: "n-1" }));
    const label = vi.fn(async () => "ILWIR Home Kit");

    const [first, second] = await Promise.all([
      processCartAbandonmentCore(db, {
        cart: { ...BASE_CART },
        touch: "push",
        enqueueNotificationFn: enqueue,
        getProductLabel: label,
      }),
      processCartAbandonmentCore(db, {
        cart: { ...BASE_CART },
        touch: "push",
        enqueueNotificationFn: enqueue,
        getProductLabel: label,
      }),
    ]);

    const winners = [first, second].filter((r) => r.ok);
    const losers = [first, second].filter((r) => !r.ok);
    expect(winners).toHaveLength(1);
    expect(losers).toHaveLength(1);
    expect(losers[0]).toEqual(expect.objectContaining({ skipped: "race_lost" }));
    // Exactly one dispatch across both workers.
    expect(enqueue).toHaveBeenCalledTimes(1);
  });

  it("skips empty carts (and converted carts)", async () => {
    const emptyDb = makeMockDb({ itemCount: 0, claimWins: [true] });
    const enqueue = vi.fn(async () => ({ sent: true, notificationId: "n-1" }));

    const emptyRes = await processCartAbandonmentCore(emptyDb, {
      cart: { ...BASE_CART },
      touch: "push",
      enqueueNotificationFn: enqueue,
      getProductLabel: async () => "ILWIR Home Kit",
    });
    expect(emptyRes).toEqual(expect.objectContaining({ ok: false, skipped: "empty" }));
    expect(enqueue).not.toHaveBeenCalled();

    // Converted/purchased markers are also skipped without touching the claim.
    expect(isConvertedCart({ ...BASE_CART, status: "converted" } as any)).toBe(true);
    expect(isConvertedCart({ ...BASE_CART, converted_at: new Date().toISOString() } as any)).toBe(
      true,
    );
    const convertedDb = makeMockDb({ itemCount: 3, claimWins: [true] });
    const convertedRes = await processCartAbandonmentCore(convertedDb, {
      cart: { ...BASE_CART, status: "purchased" } as any,
      touch: "push",
      enqueueNotificationFn: enqueue,
      getProductLabel: async () => "ILWIR Home Kit",
    });
    expect(convertedRes).toEqual(expect.objectContaining({ ok: false, skipped: "converted" }));
    expect(enqueue).not.toHaveBeenCalled();
  });
});
