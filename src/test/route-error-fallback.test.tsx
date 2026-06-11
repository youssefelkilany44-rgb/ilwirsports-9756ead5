/**
 * RouteErrorFallback integration tests.
 *
 * Verifies that the shared route-level error component:
 *  - Renders the friendly title/description without leaking raw error details
 *  - Reports the underlying error to reportClientError with route context
 *  - Fires analytics events on mount and on each CTA click
 *  - Retry button calls reset() + router.invalidate(), and recovers when the
 *    loader succeeds on the next attempt
 *  - Exposes ARIA attributes and moves focus to the heading
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import React from "react";

const reportClientError = vi.fn(async () => {});
const trackMock = vi.fn();
const invalidateMock = vi.fn(async () => {});

vi.mock("@/lib/error-reporter", () => ({
  reportClientError: (...a: unknown[]) => reportClientError(...(a as [])),
}));
vi.mock("@/lib/analytics", () => ({
  track: (...a: unknown[]) => trackMock(...a),
}));
vi.mock("@tanstack/react-router", () => ({
  useRouter: () => ({ invalidate: invalidateMock }),
  Link: ({ to, children, onClick, ...rest }: any) => (
    <a
      href={typeof to === "string" ? to : "#"}
      onClick={(e) => {
        e.preventDefault();
        onClick?.(e);
      }}
      {...rest}
    >
      {children}
    </a>
  ),
}));

import { RouteErrorFallback } from "@/components/RouteErrorFallback";

beforeEach(() => {
  reportClientError.mockClear();
  trackMock.mockClear();
  invalidateMock.mockClear();
});
afterEach(() => cleanup());

const RAW = "ECONN refused at internal-db://secret-token";

describe("RouteErrorFallback", () => {
  it("renders friendly copy and hides raw error details", () => {
    render(
      <RouteErrorFallback
        source="route-sessions-detail"
        error={new Error(RAW)}
        reset={() => {}}
        title="Couldn't load this session"
        description="Please try again in a moment."
        primary={{ kind: "retry" }}
        secondary={{ kind: "link", to: "/sessions", label: "Go back" }}
      />,
    );
    expect(screen.getByText("Couldn't load this session")).toBeTruthy();
    expect(screen.getByText("Please try again in a moment.")).toBeTruthy();
    expect(screen.queryByText(/ECONN refused/)).toBeNull();
    expect(screen.queryByText(/secret-token/)).toBeNull();
  });

  it("reports the error with route source/context", () => {
    render(
      <RouteErrorFallback
        source="route-venues-detail"
        error={new Error("boom")}
        reset={() => {}}
        title="Venue not found"
      />,
    );
    expect(reportClientError).toHaveBeenCalledWith(
      expect.objectContaining({
        source: "route-venues-detail",
        message: "boom",
      }),
    );
  });

  it("fires analytics on mount and on CTA clicks", () => {
    const reset = vi.fn();
    render(
      <RouteErrorFallback
        source="route-clubs-detail"
        error={new Error("x")}
        reset={reset}
        title="Club not found"
        primary={{ kind: "retry", label: "Retry" }}
        secondary={{ kind: "link", to: "/clubs", label: "Discover clubs" }}
      />,
    );
    expect(trackMock).toHaveBeenCalledWith("route_error_shown", {
      source: "route-clubs-detail",
    });

    fireEvent.click(screen.getByTestId("route-error-retry"));
    expect(reset).toHaveBeenCalled();
    expect(invalidateMock).toHaveBeenCalled();
    expect(trackMock).toHaveBeenCalledWith(
      "route_error_cta_click",
      expect.objectContaining({ source: "route-clubs-detail", cta: "retry", label: "Retry" }),
    );

    fireEvent.click(screen.getByTestId("route-error-link"));
    expect(trackMock).toHaveBeenCalledWith(
      "route_error_cta_click",
      expect.objectContaining({ cta: "link", label: "Discover clubs", to: "/clubs" }),
    );
  });

  it("has accessible roles, labels, and focuses the heading", () => {
    render(
      <RouteErrorFallback
        source="route-tournament-detail"
        error={new Error("x")}
        reset={() => {}}
        title="Tournament not found"
        primary={{ kind: "link", to: "/tournaments", label: "Browse tournaments" }}
      />,
    );
    const alert = screen.getByRole("alert");
    expect(alert.getAttribute("aria-live")).toBe("assertive");
    const heading = screen.getByRole("heading", { level: 1 });
    expect(heading.textContent).toBe("Tournament not found");
    expect(document.activeElement).toBe(heading);
    const link = screen.getByTestId("route-error-link");
    expect(link.getAttribute("aria-label")).toBe("Browse tournaments");
  });

  it("retry recovers when the underlying loader succeeds on the next attempt", () => {
    // Simulate the boundary's reset() swapping the rendered tree to the
    // recovered component after a successful retry.
    let recovered = false;
    const reset = vi.fn(() => {
      recovered = true;
      rerender(<div data-testid="recovered">Session loaded</div>);
    });
    const { rerender } = render(
      <RouteErrorFallback
        source="route-sessions-detail"
        error={new Error("loader failed")}
        reset={reset}
        title="Couldn't load this session"
        primary={{ kind: "retry" }}
      />,
    );
    fireEvent.click(screen.getByTestId("route-error-retry"));
    expect(reset).toHaveBeenCalled();
    expect(invalidateMock).toHaveBeenCalled();
    expect(recovered).toBe(true);
    expect(screen.getByTestId("recovered")).toBeTruthy();
  });
});
