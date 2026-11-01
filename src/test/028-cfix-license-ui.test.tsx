import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const ORDER = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const ENTITLEMENT = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const GUEST_TOKEN = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const listLicenseItems = vi.hoisted(() => vi.fn());
const revealLicenseCode = vi.hoisted(() => vi.fn());
const qrToCanvas = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));

vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("qrcode", () => ({ default: { toCanvas: qrToCanvas } }));
vi.mock("sonner", () => ({ toast: { info: vi.fn(), error: vi.fn(), success: vi.fn() } }));
vi.mock("@/lib/orders.functions", () => ({
  listOrderLicenseItems: listLicenseItems,
  revealOrderLicenseCode: revealLicenseCode,
}));
vi.mock("@/lib/external-open", () => ({ openWhatsAppChat: vi.fn() }));
vi.mock("@/lib/store/order-contact", () => ({ whatsappOrderInquiry: () => "fixture-inquiry" }));

import { DigitalDeliveryCard } from "@/components/store/DigitalDeliveryCard";

const paidCard = (viewerKey: string, guestToken?: string) => (
  <DigitalDeliveryCard
    orderId={ORDER}
    guestToken={guestToken}
    isPaid
    status="paid"
    isGuest={!!guestToken}
    whatsappNumber="+60123456789"
    viewerKey={viewerKey}
  />
);

beforeEach(() => {
  listLicenseItems.mockReset();
  revealLicenseCode.mockReset();
  qrToCanvas.mockClear();
});

afterEach(cleanup);

describe("R028-33/34 license receipt UI", () => {
  it("does not request license metadata before payment is confirmed", () => {
    render(
      <DigitalDeliveryCard
        orderId={ORDER}
        isPaid={false}
        status="pending"
        viewerKey="owner-a"
        whatsappNumber="+60123456789"
      />,
    );

    expect(listLicenseItems).not.toHaveBeenCalled();
    expect(revealLicenseCode).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: /reveal codes/i })).toBeNull();
  });

  it("loads authorized metadata without revealing until tapped, then shows every purchased unit", async () => {
    const user = userEvent.setup();
    listLicenseItems.mockResolvedValue({
      items: [{ entitlement_id: ENTITLEMENT, title: "Fixture license", status: "active" }],
    });
    revealLicenseCode.mockResolvedValue({
      status: "active",
      license_code: "UNIT-A",
      license_codes: ["UNIT-A", "UNIT-B"],
      required_count: 2,
      allocated_count: 2,
    });

    render(paidCard("owner-a"));

    await screen.findByRole("button", { name: /reveal code/i });
    expect(listLicenseItems).toHaveBeenCalledWith({ data: { order_id: ORDER } });
    expect(revealLicenseCode).not.toHaveBeenCalled();
    expect(screen.queryByText("UNIT-A")).toBeNull();
    expect(screen.queryByText("UNIT-B")).toBeNull();

    await user.click(screen.getByRole("button", { name: /reveal code/i }));

    expect(await screen.findByText("UNIT-A")).toBeTruthy();
    expect(screen.getByText("UNIT-B")).toBeTruthy();
    expect(revealLicenseCode).toHaveBeenCalledWith({
      data: { entitlement_id: ENTITLEMENT, guest_token: undefined },
    });
  });

  it("uses the receipt bearer token for guest and linked-token metadata reads", async () => {
    listLicenseItems.mockResolvedValue({
      items: [{ entitlement_id: ENTITLEMENT, title: "Fixture license", status: "active" }],
    });

    const { rerender } = render(paidCard("guest", GUEST_TOKEN));
    await screen.findByRole("button", { name: /reveal code/i });
    expect(listLicenseItems).toHaveBeenCalledWith({
      data: { order_id: ORDER, guest_token: GUEST_TOKEN },
    });

    rerender(paidCard("linked-owner", GUEST_TOKEN));
    await waitFor(() => expect(listLicenseItems).toHaveBeenCalledTimes(2));
    expect(listLicenseItems).toHaveBeenLastCalledWith({
      data: { order_id: ORDER, guest_token: GUEST_TOKEN },
    });
  });

  it("does not retain one viewer's license metadata while the next viewer loads", async () => {
    let resolveNextViewer!: (value: { items: Array<{ entitlement_id: string; title: string; status: string }> }) => void;
    listLicenseItems
      .mockResolvedValueOnce({
        items: [{ entitlement_id: ENTITLEMENT, title: "Owner A private license", status: "active" }],
      })
      .mockImplementationOnce(() => new Promise((resolve) => { resolveNextViewer = resolve; }));

    const { rerender } = render(paidCard("owner-a"));
    expect(await screen.findByText("Owner A private license")).toBeTruthy();

    rerender(paidCard("owner-b"));
    expect(screen.queryByText("Owner A private license")).toBeNull();
    resolveNextViewer({
      items: [{ entitlement_id: ENTITLEMENT, title: "Owner B license", status: "active" }],
    });
    expect(await screen.findByText("Owner B license")).toBeTruthy();
  });

  it("does not retain or apply a late reveal after the receipt viewer changes", async () => {
    const user = userEvent.setup();
    let resolveReveal!: (value: unknown) => void;
    listLicenseItems.mockResolvedValue({
      items: [{ entitlement_id: ENTITLEMENT, title: "Fixture license", status: "active" }],
    });
    revealLicenseCode.mockImplementation(
      () => new Promise((resolve) => { resolveReveal = resolve; }),
    );

    const { rerender } = render(paidCard("owner-a"));
    await user.click(await screen.findByRole("button", { name: /reveal code/i }));
    expect(revealLicenseCode).toHaveBeenCalledTimes(1);

    rerender(paidCard("owner-b"));
    await waitFor(() => expect(listLicenseItems).toHaveBeenCalledTimes(2));
    resolveReveal({
      status: "active",
      license_code: "STALE-ACCOUNT-CODE",
      license_codes: ["STALE-ACCOUNT-CODE"],
      required_count: 1,
      allocated_count: 1,
    });

    await waitFor(() => expect(screen.queryByText("STALE-ACCOUNT-CODE")).toBeNull());
  });

  it("keeps a shortage hidden and lets the receipt check again after replenishment", async () => {
    const user = userEvent.setup();
    listLicenseItems
      .mockResolvedValueOnce({
        items: [{ entitlement_id: ENTITLEMENT, title: "Fixture license", status: "awaiting_code" }],
      })
      .mockResolvedValueOnce({
        items: [{ entitlement_id: ENTITLEMENT, title: "Fixture license", status: "active" }],
      });

    render(paidCard("owner-a"));

    expect(await screen.findByText(/codes are being prepared/i)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /reveal code/i })).toBeNull();
    expect(revealLicenseCode).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: /check again/i }));
    expect(await screen.findByRole("button", { name: /reveal code/i })).toBeTruthy();
    expect(listLicenseItems).toHaveBeenCalledTimes(2);
  });

  it("fails closed when the reveal quantity does not match allocated inventory", async () => {
    const user = userEvent.setup();
    listLicenseItems.mockResolvedValue({
      items: [{ entitlement_id: ENTITLEMENT, title: "Fixture license", status: "active" }],
    });
    revealLicenseCode.mockResolvedValue({
      status: "active",
      license_code: "UNIT-A",
      license_codes: ["UNIT-A", "UNIT-B"],
      required_count: 2,
      allocated_count: 1,
    });

    render(paidCard("owner-a"));
    await user.click(await screen.findByRole("button", { name: /reveal codes/i }));

    expect(screen.queryByText("UNIT-A")).toBeNull();
    expect(screen.queryByText("UNIT-B")).toBeNull();
  });

  it("shows a recoverable metadata failure and retries on request", async () => {
    const user = userEvent.setup();
    listLicenseItems
      .mockRejectedValueOnce(new Error("transport failed"))
      .mockResolvedValueOnce({
        items: [{ entitlement_id: ENTITLEMENT, title: "Fixture license", status: "active" }],
      });

    render(paidCard("owner-a"));

    expect(await screen.findByRole("alert")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByRole("button", { name: /reveal codes/i })).toBeTruthy();
    expect(listLicenseItems).toHaveBeenCalledTimes(2);
  });
});
