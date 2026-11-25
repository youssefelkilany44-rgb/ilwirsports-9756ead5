// @vitest-environment happy-dom
import React, { Component, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { createAppQueryClient } from "@/lib/query-client";
import { CustomerOrderNotes } from "@/components/orders/CustomerOrderNotes";

const mocks = vi.hoisted(() => ({
  auth: { user: { id: "account-a" } as { id: string } | null, authConfirmed: true },
  request: vi.fn(),
  logQueryError: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({ useAuth: () => mocks.auth }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/store/customer-order-notes.functions", () => ({
  getMyOrderNotes: mocks.request,
}));
vi.mock("@/lib/query-logger", () => ({ logQueryError: mocks.logQueryError }));

const clients: ReturnType<typeof createAppQueryClient>[] = [];
function client() {
  // Keep the actual placeholder, render-error, retry and cache defaults.
  const queryClient = createAppQueryClient({ onToast: vi.fn() });
  clients.push(queryClient);
  return queryClient;
}
function notes(body: string) {
  return {
    notes: [{ id: "note-1", body, created_at: "2026-11-25T00:00:00Z" }],
    has_more: false,
  };
}
function deferred() {
  let resolve!: (value: ReturnType<typeof notes>) => void;
  const promise = new Promise<ReturnType<typeof notes>>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
class RouteBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? <div role="alert">Route unavailable.</div> : this.props.children;
  }
}
function panel(queryClient: ReturnType<typeof client>, orderId = "order-a") {
  return (
    <QueryClientProvider client={queryClient}>
      <RouteBoundary>
        <h2>Order details</h2>
        <CustomerOrderNotes orderId={orderId} />
      </RouteBoundary>
    </QueryClientProvider>
  );
}
function openPanel(container: HTMLElement) {
  const details = container.querySelector("details");
  if (!details) throw new Error("Expected the authenticated update panel");
  details.open = true;
  fireEvent(details, new Event("toggle", { bubbles: true }));
  return details;
}

beforeEach(() => {
  mocks.auth.user = { id: "account-a" };
  mocks.auth.authConfirmed = true;
  mocks.request.mockReset();
  mocks.logQueryError.mockReset();
});
afterEach(() => {
  cleanup();
  clients.splice(0).forEach((queryClient) => queryClient.clear());
  vi.restoreAllMocks();
});

describe("customer order update query isolation with application defaults", () => {
  it("waits until the authenticated customer opens the panel", () => {
    const view = render(panel(client()));
    expect(view.container.querySelector("details")).not.toHaveAttribute("open");
    expect(mocks.request).not.toHaveBeenCalled();
  });

  it.each(["account", "order"] as const)(
    "removes the former note immediately when the mounted open panel changes %s",
    async (change) => {
      const next = deferred();
      mocks.request.mockResolvedValueOnce(notes("Private update for the first order."));
      mocks.request.mockReturnValueOnce(next.promise);
      const queryClient = client();
      const view = render(panel(queryClient));
      const details = openPanel(view.container);
      expect(await screen.findByText("Private update for the first order.")).toBeInTheDocument();

      if (change === "account") mocks.auth.user = { id: "account-b" };
      view.rerender(panel(queryClient, change === "order" ? "order-b" : "order-a"));

      // Same mounted observer: gcTime=0 alone does not stop placeholder reuse.
      expect(view.container.querySelector("details")).toBe(details);
      expect(screen.queryByText("Private update for the first order.")).not.toBeInTheDocument();
      expect(screen.getByText("Loading updates...")).toBeInTheDocument();
      await waitFor(() => expect(mocks.request).toHaveBeenCalledTimes(2));
      expect(mocks.request).toHaveBeenLastCalledWith({
        data: { order_id: change === "order" ? "order-b" : "order-a" },
      });

      await act(async () => {
        next.resolve(notes("Update for the current order."));
      });
      expect(await screen.findByText("Update for the current order.")).toBeInTheDocument();
      expect(screen.queryByText("Private update for the first order.")).not.toBeInTheDocument();
    },
  );

  it("hides an already open panel while authentication is unconfirmed", async () => {
    mocks.request.mockResolvedValueOnce(notes("Confirmed account update."));
    const queryClient = client();
    const view = render(panel(queryClient));
    openPanel(view.container);
    expect(await screen.findByText("Confirmed account update.")).toBeInTheDocument();

    mocks.auth.authConfirmed = false;
    mocks.auth.user = { id: "account-b" };
    view.rerender(panel(queryClient));

    expect(view.container.querySelector("details")).toBeNull();
    expect(screen.queryByText("Confirmed account update.")).not.toBeInTheDocument();
    expect(mocks.request).toHaveBeenCalledTimes(1);
  });

  it("keeps ordinary backend errors local and retries without replacing order details", async () => {
    const backendError = Object.assign(new Error("private schema diagnostic"), { status: 503 });
    mocks.request.mockRejectedValueOnce(backendError);
    mocks.request.mockResolvedValueOnce(notes("Your parcel is ready."));
    const view = render(panel(client()));
    openPanel(view.container);

    expect(await screen.findByText("Updates unavailable.", { exact: false })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Order details" })).toBeInTheDocument();
    expect(screen.queryByText("Route unavailable.")).not.toBeInTheDocument();
    expect(screen.queryByText(/private schema diagnostic/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Retry updates" }));

    expect(await screen.findByText("Your parcel is ready.")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Order details" })).toBeInTheDocument();
    expect(mocks.request).toHaveBeenCalledTimes(2);
  });
});
