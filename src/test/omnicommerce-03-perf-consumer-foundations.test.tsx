// @vitest-environment happy-dom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
const state = vi.hoisted(() => ({
  path: "/",
  rows: [
    {
      name: "perf.tab_switch_tti",
      props: { from: "/", to: "/store", ms: 40 },
      created_at: "2026-11-25T00:00:00Z",
    },
    {
      name: "perf.tab_switch_tti",
      props: {
        from: "/",
        to: "/store",
        ms: 85,
        measurement: "route_to_next_frame",
        measurement_version: 2,
      },
      created_at: "2026-11-25T00:01:00Z",
    },
  ],
}));
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: unknown) => ({ options }),
  useRouterState: ({ select }: { select: (value: unknown) => unknown }) =>
    select({ location: { pathname: state.path } }),
}));
vi.mock("@/components/admin/AdminTabGuide", () => ({ AdminTabGuide: () => null }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => {
      const chain = {
        select: () => chain,
        in: () => chain,
        gte: () => chain,
        order: () => chain,
        limit: async () => ({ data: state.rows, error: null }),
      };
      return chain;
    },
  },
}));
import { Route } from "@/routes/admin.perf";
import { PerfLoggerOverlay } from "@/components/PerfLoggerOverlay";
const Page = Route.options.component as React.ComponentType;

beforeEach(() => {
  state.path = "/";
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("performance measurement labels", () => {
  it("keeps legacy route-effect samples separate from version 2 next-frame samples", async () => {
    render(<Page />);
    const corrected = await screen.findByText("/ → /store · Next frame");
    const legacy = screen.getByText("/ → /store · Legacy route effect");
    expect(within(corrected.closest("tr")!).getAllByText("85")).toHaveLength(3);
    expect(within(legacy.closest("tr")!).getAllByText("40")).toHaveLength(3);
    expect(screen.getByText(/These are not TTI or Core Web Vitals/)).toBeTruthy();
  });

  it("cancels both overlay frame probes on navigation and disable, and ignores legacy events", () => {
    let sequence = 0;
    const frames = new Map<number, FrameRequestCallback>();
    const cancelled: number[] = [];
    vi.stubGlobal(
      "requestAnimationFrame",
      vi.fn((callback: FrameRequestCallback) => {
        frames.set(++sequence, callback);
        return sequence;
      }),
    );
    vi.stubGlobal(
      "cancelAnimationFrame",
      vi.fn((id: number) => {
        cancelled.push(id);
        frames.delete(id);
      }),
    );
    localStorage.setItem("ilwir.debug.perf", "1");
    const view = render(<PerfLoggerOverlay />);
    state.path = "/store";
    view.rerender(<PerfLoggerOverlay />);
    const firstBatch = [...frames.values()];
    frames.clear();
    act(() => firstBatch.forEach((callback) => callback(200)));
    const queuedSecond = sequence;
    state.path = "/profile";
    view.rerender(<PerfLoggerOverlay />);
    expect(cancelled).toContain(queuedSecond);
    act(() =>
      window.dispatchEvent(
        new CustomEvent("ilwir:analytics", {
          detail: { name: "perf.tab_switch_tti", props: { to: "/store", ms: 40 } },
        }),
      ),
    );
    const row = screen.getByText("Tab to frame").parentElement!;
    expect(row.textContent).not.toContain("40ms");
    act(() =>
      window.dispatchEvent(
        new CustomEvent("ilwir:analytics", {
          detail: {
            name: "perf.tab_switch_tti",
            props: {
              to: "/store",
              ms: 85,
              measurement: "route_to_next_frame",
              measurement_version: 2,
            },
          },
        }),
      ),
    );
    expect(row.textContent).toContain("85ms");
    fireEvent.click(screen.getByLabelText("Close perf overlay"));
    expect(frames.size).toBe(0);
  });
});
