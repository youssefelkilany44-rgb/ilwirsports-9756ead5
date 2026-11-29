// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { OrderStatusTrack } from "@/components/orders/OrderStatusTrack";
import { OrderActions } from "@/components/orders/OrderActions";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to, search, ...rest }: any) => (
    <a href={typeof to === "string" ? to : "#"} data-search={search ? JSON.stringify(search) : ""} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock("@/lib/external-open", () => ({
  openWhatsAppChat: vi.fn(),
}));

describe("R139 /orders free-claim & pending-checkout UX", () => {
  it("renders free digital claim track as Claimed -> Verified -> Ready in library without Paid", () => {
    render(<OrderStatusTrack status="paid" track="download" orderRef="#C3D12A6C" isFree />);
    expect(screen.getByText("Claimed")).toBeTruthy();
    expect(screen.getByText("Verified")).toBeTruthy();
    expect(screen.getByText("Ready in library")).toBeTruthy();
    expect(screen.queryByText("Paid")).toBeNull();
  });

  it("renders Pay instead of Paid on pending orders", () => {
    render(<OrderStatusTrack status="pending" track="shipping" orderRef="#B1EB82A6" />);
    expect(screen.getByText("Placed")).toBeTruthy();
    expect(screen.getByText("Pay")).toBeTruthy();
    expect(screen.queryByText("Paid")).toBeNull();
  });

  it("omits Request a refund and WhatsApp on free claims and shows Open in Library", () => {
    render(
      <OrderActions
        orderId="11111111-1111-4111-8111-111111111111"
        orderRef="#C3D12A6C"
        status="paid"
        hasDownload
        whatsappNumber="+60123456789"
        isFree
        totalCents={0}
      />,
    );
    expect(screen.getByText("Open in Library")).toBeTruthy();
    expect(screen.getByText("Ask support")).toBeTruthy();
    expect(screen.queryByText("Request a refund")).toBeNull();
    expect(screen.queryByText("Inquire on WhatsApp")).toBeNull();
  });

  it("renders Continue checkout linking to /checkout?order_id=... on active pending orders", () => {
    render(
      <OrderActions
        orderId="22222222-2222-4222-8222-222222222222"
        orderRef="#B1EB82A6"
        status="pending"
        hasDownload={false}
        whatsappNumber="+60123456789"
        isFree={false}
        totalCents={3150}
        canContinueCheckout
      />,
    );
    const link = screen.getByTestId("order-continue-checkout");
    expect(link.textContent).toContain("Continue checkout");
    expect(link.getAttribute("href")).toBe("/checkout");
    expect(link.getAttribute("data-search")).toContain("22222222-2222-4222-8222-222222222222");
    expect(screen.queryByText("Request a refund")).toBeNull();
  });
});
