/**
 * Phase E Task 3, fix round 1 (I1) — a GUEST free claim's receipt said two
 * false things.
 *
 * `sendFreeClaimReceipt` sends `isGuest: true` with a live `magicLink`, and the
 * template then rendered "We've set up an ILWIR account for you" plus an
 * "Open my library" button. A free claim creates NO auth user, and the library
 * filters on `user_id` while the guest entitlement's `user_id` is NULL — so the
 * sentence is untrue and the button opens an empty library. Only the token
 * receipt link reaches the file.
 *
 * Controller ruling: no account creation. The template takes an explicit
 * `accountCreated` prop; when it is false the guest gets the receipt link as
 * the primary download action. The PAID guest path really does create/link an
 * account, so its email must render byte-identically to before — the file
 * snapshots below were captured from the template BEFORE this change.
 */
import { describe, expect, it } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import OrderReceipt, { type OrderReceiptProps } from "@/lib/email-templates/order-receipt";

const ORDER_ID = "a099bd6d-0000-4000-8000-000000000000";
const MAGIC = "https://ilwirsports.app/checkout/success?order_id=a099bd6d&token=tok-1";

const html = (props: OrderReceiptProps) => renderToStaticMarkup(React.createElement(OrderReceipt, props));

const PAID_GUEST_DIGITAL: OrderReceiptProps = {
  orderId: ORDER_ID,
  totalFormatted: "MYR 19.00",
  currency: "MYR",
  itemsSummary: "ILWIR Training Plan PDF × 1",
  shippingName: "Yusuf",
  magicLink: MAGIC,
  isGuest: true,
  hasDigitalItems: true,
  needsShipping: false,
};
const PAID_GUEST_PHYSICAL: OrderReceiptProps = {
  ...PAID_GUEST_DIGITAL,
  totalFormatted: "MYR 129.00",
  itemsSummary: "ILWIR Home Kit × 1",
  hasDigitalItems: false,
  needsShipping: true,
  shippingFormatted: "MYR 10.00",
};
const GUEST_FREE_CLAIM: OrderReceiptProps = {
  ...PAID_GUEST_DIGITAL,
  totalFormatted: "MYR 0.00",
  itemsSummary: "QA Free Dua Card × 1",
  accountCreated: false,
};

describe("order-receipt — a guest free claim makes no account promise", () => {
  it("drops the account sentence and the /library button, and leads with the receipt link", () => {
    const out = html(GUEST_FREE_CLAIM);
    expect(out).not.toMatch(/set up an ILWIR account/i);
    expect(out).not.toContain("/library");
    expect(out).not.toMatch(/in your library/i);
    expect(out).toContain(`href="${MAGIC.replace(/&/g, "&amp;")}"`);
    expect(out).toMatch(/Open your receipt to download/);
  });

  it("a guest free claim with no live token still promises no account or library", () => {
    const out = html({ ...GUEST_FREE_CLAIM, magicLink: undefined });
    expect(out).not.toMatch(/set up an ILWIR account|Sign in to ILWIR/i);
    expect(out).not.toContain("/library");
  });

  it("a MEMBER free claim keeps Open my library — their entitlement is linked (control)", () => {
    const out = html({ ...GUEST_FREE_CLAIM, isGuest: false, magicLink: undefined, accountCreated: undefined });
    expect(out).toMatch(/Open my library/);
    expect(out).toContain('href="https://ilwirsports.app/library"');
  });
});

describe("order-receipt — the PAID guest email matches the committed snapshot (redesign 2026-12-05)", () => {
  it("paid guest, digital", async () => {
    await expect(html(PAID_GUEST_DIGITAL)).toMatchFileSnapshot(
      "./__snapshots__/order-receipt-paid-guest-digital.html",
    );
  });

  it("paid guest, physical", async () => {
    await expect(html(PAID_GUEST_PHYSICAL)).toMatchFileSnapshot(
      "./__snapshots__/order-receipt-paid-guest-physical.html",
    );
  });

  it("an explicit accountCreated:true renders the same bytes as omitting it", () => {
    expect(html({ ...PAID_GUEST_DIGITAL, accountCreated: true })).toBe(html(PAID_GUEST_DIGITAL));
  });
});
