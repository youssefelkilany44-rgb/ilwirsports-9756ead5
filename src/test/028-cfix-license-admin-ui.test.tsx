import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

const state = vi.hoisted(() => ({ isAdmin: true }));

vi.mock("@/lib/use-is-admin", () => ({ useIsAdmin: () => state.isAdmin }));
vi.mock("@/components/admin/payments/OrderFulfilmentRecovery", () => ({
  OrderFulfilmentRecovery: () => <div data-testid="competition-recovery" />,
}));
vi.mock("@/components/admin/payments/LicenseCodeRecovery", () => ({
  LicenseCodeRecovery: () => <div data-testid="license-code-recovery" />,
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));

import { OrderActions } from "@/components/admin/OrderDetailActions";

const ORDER = {
  id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  tracking_number: null,
  carrier: null,
  tracking_url: null,
  shipping_rate_id: null,
};

beforeEach(() => { state.isAdmin = true; });
afterEach(() => cleanup());

describe("targeted admin recovery stays scoped by fulfillment type", () => {
  it.each(["paid", "packed", "shipped", "delivered"])(
    "shows license-code recovery for a %s order",
    (status) => {
      render(<OrderActions
        status={status}
        order={ORDER}
        rates={[]}
        onAction={vi.fn()}
        pending={false}
        canRefund={false}
      />);

      expect(screen.getByTestId("license-code-recovery")).toBeTruthy();
      expect(screen.queryByTestId("competition-recovery") !== null).toBe(status === "paid");
    },
  );

  it("hides both recovery controls from non-admins", () => {
    state.isAdmin = false;
    render(<OrderActions
      status="paid"
      order={ORDER}
      rates={[]}
      onAction={vi.fn()}
      pending={false}
      canRefund={false}
    />);

    expect(screen.queryByTestId("license-code-recovery")).toBeNull();
    expect(screen.queryByTestId("competition-recovery")).toBeNull();
  });
});
