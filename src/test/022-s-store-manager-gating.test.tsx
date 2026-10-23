/**
 * T013 — PD D3-F5 / D4-F4: "store_manager sees an error boundary instead of the
 * denial notice".
 *
 * The server-side authority was never the problem — `assertAdmin` /
 * `assertStaff` refuse correctly, and the ledger's "Keep: server-side
 * authority" is honoured. What was wrong is what the refusal *looked* like.
 *
 * The `/admin` layout owns an `errorComponent` that renders "Admin unavailable"
 * for any error it catches, including a deliberate denial. `store_manager` is
 * staff, so the layout's `beforeLoad` lets them in; a store surface whose read
 * then throws "Admin access required" lands on that panel, which reads as a
 * crash rather than as "you are not allowed to see this". 15 of the 29
 * `admin.store.*` routes have no `StoreAdminSurfaceState` of their own, so they
 * all fall through to it.
 *
 * This test pins the boundary that lane S can own: `admin.store`'s own
 * `errorComponent`, which takes precedence for every store surface. The
 * `/admin` layout itself belongs to lane ADM, so `/admin/users` and
 * `/admin/roles` — the two routes Phase D actually recorded — need the same
 * branch there; that is a REQUEST in lanes/s.md, not an edit from here.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { Route as StoreRoute } from "@/routes/admin.store";

afterEach(cleanup);

type BoundaryProps = { error: unknown; reset: () => void };
const Boundary = StoreRoute.options.errorComponent as unknown as React.ComponentType<BoundaryProps>;

describe("T013 — a store_manager denial renders a notice, never the error boundary", () => {
  it("renders the denial notice for a server-side refusal", () => {
    const { container } = render(
      <Boundary error={new Error("Admin access required")} reset={() => {}} />,
    );

    expect(container.textContent).toContain("Access denied");
    expect(container.textContent).toContain("admin role required");
    // The regression: this used to be the layout's generic panel.
    expect(container.textContent).not.toContain("Admin unavailable");
    // It must be announced, not just printed.
    expect(container.querySelector('[role="alert"]')).not.toBeNull();
  });

  it("treats a Forbidden variant as a denial too", () => {
    const { container } = render(
      <Boundary error={new Error("Forbidden: staff access required")} reset={() => {}} />,
    );
    expect(container.textContent).toContain("Access denied");
  });

  it("keeps a real failure looking like a failure, not a permission problem", () => {
    const { container } = render(
      <Boundary error={new Error("connection reset by peer")} reset={() => {}} />,
    );

    expect(container.textContent).not.toContain("Access denied");
    expect(container.textContent).toContain("connection reset by peer");
    expect(container.querySelector('[role="alert"]')).not.toBeNull();
  });
});
