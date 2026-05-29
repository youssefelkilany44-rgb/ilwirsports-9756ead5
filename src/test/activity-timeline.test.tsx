/**
 * ActivityTimeline defensive-rendering tests.
 *
 * Verifies the admin ActivityTimeline never blanks the screen when the
 * upstream server fn (or the auth-fallback wrapper) returns anything other
 * than a populated array — i.e. null, undefined, an empty list, or an
 * unexpected non-array value.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import React from "react";

// Stub Link so we don't need a full router context just to render the
// populated list case.
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, ...rest }: any) => <a {...rest}>{children}</a>,
}));

import { ActivityTimeline } from "@/components/admin/ActivityTimeline";
import type { AdminActivityItem } from "@/lib/admin.functions";

afterEach(() => cleanup());

describe("ActivityTimeline", () => {
  it("renders empty state for null items without crashing", () => {
    render(<ActivityTimeline items={null} />);
    expect(screen.getByTestId("activity-timeline-empty")).toBeTruthy();
    expect(screen.getByText(/no recent activity/i)).toBeTruthy();
  });

  it("renders empty state for undefined items", () => {
    render(<ActivityTimeline items={undefined} />);
    expect(screen.getByTestId("activity-timeline-empty")).toBeTruthy();
  });

  it("renders empty state for non-array values ({} / Response-like)", () => {
    render(<ActivityTimeline items={{} as any} />);
    expect(screen.getByTestId("activity-timeline-empty")).toBeTruthy();
  });

  it("renders empty state for [] without items", () => {
    render(<ActivityTimeline items={[]} />);
    expect(screen.getByTestId("activity-timeline-empty")).toBeTruthy();
  });

  it("renders the loading skeleton when loading", () => {
    render(<ActivityTimeline items={[]} loading />);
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
    render(<ActivityTimeline items={items} />);
    expect(screen.getByTestId("activity-timeline-list")).toBeTruthy();
    expect(screen.getByText("New order #42")).toBeTruthy();
    expect(screen.getByText("Flag raised")).toBeTruthy();
  });
});
