/**
 * ActivityTimeline defensive-rendering tests.
 *
 * Verifies the admin ActivityTimeline never blanks the screen when the
 * upstream server fn (or the auth-fallback wrapper) returns anything other
 * than a populated array — i.e. null, undefined, an empty list, or an
 * unexpected non-array value.
 */
import { describe, it, expect } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { afterEach } from "vitest";
import { createMemoryHistory, createRootRoute, createRoute, createRouter, RouterProvider } from "@tanstack/react-router";
import React from "react";
import { ActivityTimeline } from "@/components/admin/ActivityTimeline";
import type { AdminActivityItem } from "@/lib/admin.functions";

afterEach(() => cleanup());

function renderInRouter(ui: React.ReactNode) {
  const rootRoute = createRootRoute({ component: () => <>{ui}</> });
  const indexRoute = createRoute({ getParentRoute: () => rootRoute, path: "/" });
  const router = createRouter({
    routeTree: rootRoute.addChildren([indexRoute]),
    history: createMemoryHistory({ initialEntries: ["/"] }),
  });
  return render(<RouterProvider router={router as any} />);
}

describe("ActivityTimeline", () => {
  it("renders empty state for null items without crashing", () => {
    renderInRouter(<ActivityTimeline items={null} />);
    expect(screen.getByTestId("activity-timeline-empty")).toBeTruthy();
    expect(screen.getByText(/no recent activity/i)).toBeTruthy();
  });

  it("renders empty state for undefined items", () => {
    renderInRouter(<ActivityTimeline items={undefined} />);
    expect(screen.getByTestId("activity-timeline-empty")).toBeTruthy();
  });

  it("renders empty state for non-array values ({} / Response-like)", () => {
    renderInRouter(<ActivityTimeline items={{} as any} />);
    expect(screen.getByTestId("activity-timeline-empty")).toBeTruthy();
  });

  it("renders empty state for [] without items", () => {
    renderInRouter(<ActivityTimeline items={[]} />);
    expect(screen.getByTestId("activity-timeline-empty")).toBeTruthy();
  });

  it("renders the loading skeleton when loading", () => {
    renderInRouter(<ActivityTimeline items={[]} loading />);
    expect(screen.getByTestId("activity-timeline-loading")).toBeTruthy();
  });

  it("renders items when given a valid populated array", () => {
    const items: AdminActivityItem[] = [
      {
        id: "1",
        kind: "order",
        title: "New order #42",
        detail: "MYR 120",
        ts: new Date().toISOString(),
        tone: "success",
      },
      {
        id: "2",
        kind: "report",
        title: "Flag raised",
        ts: new Date().toISOString(),
        tone: "warning",
      },
    ];
    renderInRouter(<ActivityTimeline items={items} />);
    expect(screen.getByTestId("activity-timeline-list")).toBeTruthy();
    expect(screen.getByText("New order #42")).toBeTruthy();
    expect(screen.getByText("Flag raised")).toBeTruthy();
  });
});
