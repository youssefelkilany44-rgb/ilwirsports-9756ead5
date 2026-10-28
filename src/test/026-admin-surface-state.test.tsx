/**
 * 026 / T042 — the shared admin surface state, driven.
 *
 * The source sweep in `026-admin-routes-error-states.test.ts` proves the branch
 * exists. This proves what it renders, including the case that produced the
 * owner's "dead" pages: a failed read where the caller also computed an empty
 * flag from the missing data. The failure must win — "0 orders" is not an error
 * message.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StoreAdminSurfaceState } from "@/components/admin/StoreAdminSurfaceState";

// Globals are off in this workspace, so Testing Library's auto-cleanup does not
// register. Without this, each render stacks on the previous one.
afterEach(cleanup);

function surface(overrides: Partial<Parameters<typeof StoreAdminSurfaceState>[0]> = {}) {
  return render(
    <StoreAdminSurfaceState
      surfaceId="orders"
      surfaceName="orders"
      isLoading={false}
      isEmpty={false}
      {...overrides}
    >
      <p>order rows</p>
    </StoreAdminSurfaceState>,
  );
}

describe("StoreAdminSurfaceState", () => {
  it("shows a loading state instead of the rows", () => {
    surface({ isLoading: true });
    expect(screen.getByTestId("orders-loading")).toBeInTheDocument();
    expect(screen.queryByText("order rows")).not.toBeInTheDocument();
  });

  it("shows the failure with a working Retry", async () => {
    const onRetry = vi.fn();
    surface({ error: new Error("permission denied for table orders"), onRetry });

    expect(screen.getByTestId("orders-failed")).toBeInTheDocument();
    expect(screen.getByText(/couldn't load orders/i)).toBeInTheDocument();
    expect(screen.getByText(/permission denied/i)).toBeInTheDocument();
    expect(screen.queryByText("order rows")).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: /retry/i }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("lets the failure win over an empty flag", () => {
    // The caller computes `isEmpty` from `data?.rows.length === 0`; a failed
    // read leaves `data` undefined, so isEmpty is true too. The failure must
    // render, not "No orders yet."
    surface({ error: new Error("network unreachable"), isEmpty: true, onRetry: vi.fn() });

    expect(screen.getByTestId("orders-failed")).toBeInTheDocument();
    expect(screen.queryByTestId("orders-empty")).not.toBeInTheDocument();
  });

  it("shows the empty state only when the read succeeded", () => {
    surface({ isEmpty: true, emptyTitle: "No orders yet", emptyMessage: "They appear here." });

    expect(screen.getByTestId("orders-empty")).toBeInTheDocument();
    expect(screen.getByText("No orders yet")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /retry/i })).not.toBeInTheDocument();
  });

  it("renders the rows on success", () => {
    surface();
    expect(screen.getByTestId("orders-success")).toBeInTheDocument();
    expect(screen.getByText("order rows")).toBeInTheDocument();
  });
});
