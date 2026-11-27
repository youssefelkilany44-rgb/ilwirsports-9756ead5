import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ProductPaymentChips } from "@/components/store/ProductDetail";
import type { StorefrontProduct } from "@/components/store/types";

const product = { product_kind: "physical" } as StorefrontProduct;
const retry = vi.fn();
const props = { product, resolved: { rails: [] as Array<"hitpay" | "whatsapp" | "duitnow">, free: false }, isChecking: false, isPaused: false, isError: false, onRetry: retry };

afterEach(() => { cleanup(); retry.mockReset(); });
describe("R97 public product payment truth", () => {
  it("shows server-verified product selections without a payment-blocking banner", () => {
    render(<ProductPaymentChips {...props}
      resolved={{ rails: [], selected_rails: ["hitpay", "whatsapp"], free: false }} isPaused />);
    expect(screen.getByTestId("pdp-payment-chips")).toHaveAttribute("data-state", "selected");
    expect(screen.getByText("HitPay (Card/FPX)")).toBeInTheDocument();
    expect(screen.getByText("WhatsApp Order")).toBeInTheDocument();
    expect(screen.queryByText(/Checkout temporarily paused/)).toBeNull();
    expect(screen.queryByText(/Accepted:/)).toBeNull();
    expect(screen.getByText(/Checkout verifies availability/)).toBeInTheDocument();
  });
  it("keeps failed authority reads separate from a deliberate pause and offers retry", () => {
    render(<ProductPaymentChips {...props} isError isPaused />);
    expect(screen.getByRole("alert")).toHaveAttribute("data-state", "error");
    fireEvent.click(screen.getByRole("button", { name: "Retry payment options" }));
    expect(retry).toHaveBeenCalledTimes(1);
  });
  it("does not put free claims behind a paid checkout safety hold", () => {
    render(<ProductPaymentChips {...props} resolved={{ rails: [], free: true }} isPaused />);
    expect(screen.getByText(/Free Instant Claim/)).toBeInTheDocument();
    expect(screen.queryByText(/Checkout temporarily paused/)).toBeNull();
  });
  it("shows a valid verified payment method only when not paused or checking", () => {
    render(<ProductPaymentChips {...props} resolved={{ rails: ["hitpay"], free: false }} />);
    expect(screen.getByText("HitPay (Card/FPX)")).toBeInTheDocument();
  });
  it("does not advertise a stale rail while it is being checked", () => {
    render(<ProductPaymentChips {...props} resolved={{ rails: ["hitpay"], free: false }} isChecking />);
    expect(screen.getByTestId("pdp-payment-state")).toHaveAttribute("data-state", "checking");
    expect(screen.queryByText("HitPay (Card/FPX)")).toBeNull();
  });
});