/**
 * Admin dashboard error-boundary tests.
 *
 * Verifies that when the ActivityTimeline (or its children) throws during
 * render, the surrounding ReportingErrorBoundary catches it and shows the
 * friendly fallback UI instead of crashing the whole admin page.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import React from "react";
import { ReportingErrorBoundary } from "@/components/ReportingErrorBoundary";

vi.mock("@/lib/error-reporter", () => ({
  reportClientError: vi.fn(async () => {}),
  normalizeStack: (s?: string | null) => s ?? "",
  buildDedupeKey: () => "k",
}));

function Boom(): React.ReactElement {
  throw new Error("kaboom from ActivityTimeline");
}

beforeEach(() => {
  // React logs caught errors to console.error; silence to keep test output clean.
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => cleanup());

describe("Admin ReportingErrorBoundary around ActivityTimeline", () => {
  it("renders the fallback UI when a child throws", () => {
    render(
      <ReportingErrorBoundary
        source="admin-activity-timeline"
        fallback={({ error, reset }) => (
          <div>
            <p data-testid="boundary-fallback">Activity timeline failed to load.</p>
            <p>{error.message}</p>
            <button onClick={reset}>Retry</button>
          </div>
        )}
      >
        <Boom />
      </ReportingErrorBoundary>,
    );

    expect(screen.getByTestId("boundary-fallback")).toBeTruthy();
    expect(screen.getByText(/kaboom/i)).toBeTruthy();
  });

  it("renders children again after reset() is called", () => {
    let throwIt = true;
    function Maybe(): React.ReactElement {
      if (throwIt) throw new Error("first render boom");
      return <p data-testid="recovered">Recovered</p>;
    }

    render(
      <ReportingErrorBoundary
        source="admin-activity-timeline"
        fallback={({ reset }) => (
          <button
            onClick={() => {
              throwIt = false;
              reset();
            }}
          >
            Retry
          </button>
        )}
      >
        <Maybe />
      </ReportingErrorBoundary>,
    );

    fireEvent.click(screen.getByText("Retry"));
    expect(screen.getByTestId("recovered")).toBeTruthy();
  });

  it("reports the caught error to the central error reporter", async () => {
    const { reportClientError } = await import("@/lib/error-reporter");
    render(
      <ReportingErrorBoundary
        source="admin-activity-timeline"
        fallback={() => <p>fallback</p>}
      >
        <Boom />
      </ReportingErrorBoundary>,
    );
    expect(reportClientError).toHaveBeenCalledWith(
      expect.objectContaining({
        source: "admin-activity-timeline",
        message: expect.stringContaining("kaboom"),
      }),
    );
  });
});
