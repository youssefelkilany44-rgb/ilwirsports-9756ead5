import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, waitFor } from "@testing-library/react";
import React from "react";

const qrToCanvas = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));

vi.mock("qrcode", () => ({ default: { toCanvas: qrToCanvas } }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("sonner", () => ({
  toast: { info: vi.fn(), error: vi.fn(), success: vi.fn() },
}));
vi.mock("@/lib/orders.functions", () => ({ listOrderLicenseItems: vi.fn().mockResolvedValue({ items: [] }), revealOrderLicenseCode: vi.fn() }));
vi.mock("@/lib/external-open", () => ({ openWhatsAppChat: vi.fn() }));

import { DigitalDeliveryCard } from "@/components/store/DigitalDeliveryCard";

const ORDER_ID = "a099bd6d-1111-2222-3333-444444444444";
const GUEST_TOKEN = "bbbbbbbb-2222-4222-8222-555555555555";
const RECEIPT_URL =
  "https://ilwirsports.app/checkout/success?order_id=a099bd6d-1111-2222-3333-444444444444&token=bbbbbbbb-2222-4222-8222-555555555555";

beforeEach(() => {
  qrToCanvas.mockClear();
});

afterEach(cleanup);

describe("028 guest digital receipt access", () => {
  it("omits the QR and retains order reference for a confirmed free download", () => {
    const { container } = render(<DigitalDeliveryCard orderId={ORDER_ID} isPaid isFreeOrder showReceiptQr={false} status="paid" whatsappNumber="+60123456789" />);
    expect(container.querySelector("canvas")).toBeNull();
    expect(container.textContent).toContain("Free access confirmed");
    expect(container.textContent).toContain("A099BD6D");
    expect(qrToCanvas).not.toHaveBeenCalled();
  });

  it("encodes the canonical token-authorized receipt URL in the guest QR", async () => {
    render(
      <DigitalDeliveryCard
        orderId={ORDER_ID}
        guestToken={GUEST_TOKEN}
        isPaid
        status="paid"
        isGuest
        whatsappNumber="+60123456789"
      />,
    );

    await waitFor(() => expect(qrToCanvas).toHaveBeenCalled());
    expect(qrToCanvas.mock.calls[0]?.[1]).toBe(RECEIPT_URL);
  });

  it("does not expose the guest bearer token through an account or signup link", () => {
    const { container } = render(
      <DigitalDeliveryCard
        orderId={ORDER_ID}
        guestToken={GUEST_TOKEN}
        isPaid
        status="paid"
        isGuest
        whatsappNumber="+60123456789"
      />,
    );

    const hrefs = [...container.querySelectorAll("a")].map((link) => link.getAttribute("href") ?? "");
    expect(hrefs.some((href) => /auth\/signup|claim_order|token=/i.test(href))).toBe(false);
    expect(container.textContent).toContain("Resend sign-in magic link");
  });

  it("uses the signed-in receipt URL without a guest token when no token was supplied", async () => {
    render(
      <DigitalDeliveryCard
        orderId={ORDER_ID}
        isPaid
        status="paid"
        whatsappNumber="+60123456789"
      />,
    );

    await waitFor(() => expect(qrToCanvas).toHaveBeenCalled());
    expect(qrToCanvas.mock.calls[0]?.[1]).toBe(
      "https://ilwirsports.app/checkout/success?order_id=a099bd6d-1111-2222-3333-444444444444",
    );
  });
});
