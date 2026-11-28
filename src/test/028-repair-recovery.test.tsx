import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const ORDER = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const h = vi.hoisted(() => ({ isAdmin: true, retry: vi.fn() }));
vi.mock("@/lib/use-is-admin", () => ({ useIsAdmin: () => h.isAdmin }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/payments-flow.functions", () => ({ retryOrderCompetitionFulfilment: h.retry }));
vi.mock("@/lib/license-code-recovery.functions", () => ({ retryOrderLicenseCodeFulfilment: vi.fn() }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
import { OrderRecoveryActions } from "@/components/admin/OrderRecoveryActions";

function show(status = "paid") {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(<QueryClientProvider client={qc}><OrderRecoveryActions orderId={ORDER} availability={{competition:h.isAdmin && status==="paid"?"eligible":"none",license:"none"}} /></QueryClientProvider>);
}
beforeEach(() => {
  h.isAdmin = true;
  h.retry.mockReset();
  h.retry.mockResolvedValue({ phase: "preview", order_id: ORDER, confirm_token: "a-fresh-confirm-token",
    summary: { eligible: true, reason: "Paid competition entry can be fulfilled.", status: "paid", binding_kind: "flex_entry" } });
});
afterEach(cleanup);

describe("admin order competition recovery", () => {
  it("requires a reason, previews first, and confirms only the previewed token", async () => {
    h.retry.mockResolvedValueOnce({ phase: "preview", order_id: ORDER, confirm_token: "a-fresh-confirm-token",
      summary: { eligible: true, reason: "Paid competition entry can be fulfilled.", status: "paid", binding_kind: "flex_entry" } })
      .mockResolvedValueOnce({ phase: "completed", order_id: ORDER, fulfilled: true, skipped: false });
    show();
    const check = screen.getByRole("button", { name: /check fulfilment/i });
    expect(check).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/reason for checking/i), { target: { value: "Verified paid entry" } });
    fireEvent.click(check);
    expect(await screen.findByText(/eligible for retry/i)).toBeInTheDocument();
    expect(h.retry).toHaveBeenNthCalledWith(1, { data: { order_id: ORDER, reason: "Verified paid entry" } });
    fireEvent.click(screen.getByRole("button", { name: /confirm fulfilment retry/i }));
    await waitFor(() => expect(h.retry).toHaveBeenNthCalledWith(2, { data: { order_id: ORDER, reason: "Verified paid entry", confirm_token: "a-fresh-confirm-token" } }));
    expect(await screen.findByText(/fulfilment completed/i)).toBeInTheDocument();
  });

  it("requires a fresh check after the reason changes and never offers confirmation for an ineligible preview", async () => {
    show();
    const reason = screen.getByLabelText(/reason for checking/i);
    fireEvent.change(reason, { target: { value: "Verified paid entry" } });
    fireEvent.click(screen.getByRole("button", { name: /check fulfilment/i }));
    await screen.findByRole("button", { name: /confirm fulfilment retry/i });
    fireEvent.change(reason, { target: { value: "A different reason" } });
    expect(screen.queryByRole("button", { name: /confirm fulfilment retry/i })).toBeNull();
    h.retry.mockResolvedValueOnce({ phase: "preview", order_id: ORDER, confirm_token: null,
      summary: { eligible: false, reason: "Matching succeeded payment evidence is missing.", status: "paid", binding_kind: "flex_entry" } });
    fireEvent.click(screen.getByRole("button", { name: /check fulfilment/i }));
    expect(await screen.findByText(/no retry available/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /confirm fulfilment retry/i })).toBeNull();
  });

  it("keeps recovery unavailable to a non-admin or on an unpaid order", () => {
    h.isAdmin = false;
    const { unmount } = show();
    expect(screen.queryByRole("button", { name: /check fulfilment/i })).toBeNull();
    unmount();
    h.isAdmin = true;
    show("pending");
    expect(screen.queryByRole("button", { name: /check fulfilment/i })).toBeNull();
  });
});
