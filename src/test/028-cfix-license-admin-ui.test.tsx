import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
vi.mock("@/components/admin/payments/OrderFulfilmentRecovery", () => ({
  OrderFulfilmentRecovery: () => <div data-testid="competition-recovery" />,
}));
vi.mock("@/components/admin/payments/LicenseCodeRecovery", () => ({
  LicenseCodeRecovery: () => <div data-testid="license-code-recovery" />,
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));
import { OrderActions } from "@/components/admin/OrderDetailActions";
import { OrderRecoveryActions } from "@/components/admin/OrderRecoveryActions";

const ORDER = {id:"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",tracking_number:null,carrier:null,tracking_url:null};
afterEach(cleanup);

describe("targeted admin recovery stays scoped by server-proven eligibility", () => {
  it.each(["paid","packed","shipped","delivered"])("never puts recovery controls in physical parcel actions (%s)",status=>{
    render(<OrderActions status={status} order={ORDER} rates={[]} onAction={vi.fn()} pending={false} canRefund={false}/>);
    expect(screen.queryByTestId("competition-recovery")).toBeNull();
    expect(screen.queryByTestId("license-code-recovery")).toBeNull();
  });
  it("shows only eligible competition recovery",()=>{
    render(<OrderRecoveryActions orderId={ORDER.id} availability={{competition:"eligible",license:"none"}}/>);
    expect(screen.getByTestId("competition-recovery")).toBeTruthy();
    expect(screen.queryByTestId("license-code-recovery")).toBeNull();
  });
  it("shows only eligible license recovery",()=>{
    render(<OrderRecoveryActions orderId={ORDER.id} availability={{competition:"none",license:"eligible"}}/>);
    expect(screen.getByTestId("license-code-recovery")).toBeTruthy();
    expect(screen.queryByTestId("competition-recovery")).toBeNull();
  });
  it("never guesses recovery eligibility for missing or unavailable evidence",()=>{
    const {rerender}=render(<OrderRecoveryActions orderId={ORDER.id}/>);
    expect(screen.queryByTestId("competition-recovery")).toBeNull();
    expect(screen.queryByTestId("license-code-recovery")).toBeNull();
    rerender(<OrderRecoveryActions orderId={ORDER.id} availability={{competition:"unavailable",license:"none"}}/>);
    expect(screen.getByRole("status")).toBeTruthy();
    expect(screen.queryByTestId("competition-recovery")).toBeNull();
    expect(screen.queryByTestId("license-code-recovery")).toBeNull();
  });
  it("has no controls when staff lack verified eligible scope",()=>{
    render(<OrderRecoveryActions orderId={ORDER.id} availability={{competition:"none",license:"none"}}/>);
    expect(screen.queryByTestId("competition-recovery")).toBeNull();
    expect(screen.queryByTestId("license-code-recovery")).toBeNull();
  });
});
