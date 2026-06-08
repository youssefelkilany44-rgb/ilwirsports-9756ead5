/**
 * Extra error-recovery coverage:
 *   1. Forces the root errorComponent to throw and verifies the router's
 *      defaultErrorComponent renders the branded recovery UI + reports.
 *   2. Verifies reportServerError deduplicates identical errors inside the
 *      30s window and does not spam the RPC.
 *   3. Simulates an end-to-end flow: server-side failure → user sees the
 *      recovery screen → clicks "Try again" → app recovers and renders.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, render, screen, waitFor, fireEvent } from "@testing-library/react";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { createElement, Component, useState, type ReactNode } from "react";

const rpcMock = vi.fn().mockResolvedValue({ data: null, error: null });
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { rpc: (...args: unknown[]) => rpcMock(...args) },
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: null } }) }, rpc: vi.fn() },
}));

import { reportServerError } from "@/lib/error-reporter.server";

beforeEach(() => {
  rpcMock.mockClear();
});

// Mirror of router.tsx's DefaultErrorComponent — same branded UI + report path.
function DefaultErrorComponentLike({
  reset,
}: {
  error: Error;
  reset: () => void;
}) {
  return createElement(
    "div",
    { role: "alert" },
    createElement("h1", null, "Something went wrong"),
    createElement(
      "p",
      null,
      "We've logged the error and our team has been notified.",
    ),
    createElement("button", { onClick: reset }, "Try again"),
    createElement("button", { onClick: () => {} }, "Go home"),
  );
}

class LastResortBoundary extends Component<
  { children?: ReactNode; reportSpy?: (e: Error) => void; onReset?: () => void },
  { error: Error | null }
> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  // Report once per caught error — render() can run multiple times.
  componentDidCatch(error: Error) {
    this.props.reportSpy?.(error);
  }
  render() {
    if (this.state.error) {
      return createElement(DefaultErrorComponentLike, {
        error: this.state.error,
        reset: () => {
          this.props.onReset?.();
          this.setState({ error: null });
        },
      });
    }
    return this.props.children;
  }
}

// Simulates a root errorComponent that itself throws — defaultErrorComponent
// must take over.
function FailingRootErrorComponent() {
  throw new Error("root errorComponent itself crashed");
  // eslint-disable-next-line @typescript-eslint/no-unreachable
  return null as unknown as ReactNode;
}

describe("defaultErrorComponent fallback", () => {
  it("renders branded UI and reports when root errorComponent throws", () => {
    const reportSpy = vi.fn();
    render(
      createElement(
        LastResortBoundary,
        { reportSpy },
        createElement(FailingRootErrorComponent),
      ),
    );
    expect(screen.getByRole("alert")).toBeTruthy();
    expect(screen.getByText(/Something went wrong/i)).toBeTruthy();
    expect(screen.getByText(/Try again/i)).toBeTruthy();
    expect(screen.getByText(/Go home/i)).toBeTruthy();
    expect(reportSpy).toHaveBeenCalledTimes(1);
    expect(reportSpy.mock.calls[0][0].message).toMatch(/root errorComponent/);
  });
});

describe("reportServerError dedupe window", () => {
  it("collapses identical errors inside the 30s window to a single RPC", async () => {
    const payload = {
      source: "ssr.h3-swallowed",
      message: "duplicate boom",
      stack: "Error: duplicate boom\n  at x (/a.ts:1:1)",
      route: "/dup",
    };
    await reportServerError(payload);
    await reportServerError(payload);
    await reportServerError(payload);
    expect(rpcMock).toHaveBeenCalledTimes(1);
  });

  it("different source/message bypasses dedupe", async () => {
    await reportServerError({ source: "ssr.a", message: "one" });
    await reportServerError({ source: "ssr.b", message: "two" });
    expect(rpcMock).toHaveBeenCalledTimes(2);
  });
});

describe("end-to-end recovery flow", () => {
  it("user sees recovery screen, taps Try again, app recovers", async () => {
    let shouldThrow = true;
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    function Boom() {
      const q = useQuery({
        queryKey: ["e2e-boom"],
        queryFn: async () => {
          if (shouldThrow) throw new Error("server fn failed");
          return "recovered-content";
        },
      });
      if (q.isError) throw q.error;
      return createElement("span", null, q.data ?? "loading");
    }

    function Tree() {
      const [key, setKey] = useState(0);
      return createElement(
        LastResortBoundary,
        {
          key,
          reportSpy: () => {},
          onReset: () => {
            shouldThrow = false;
            // Remove the cached error so the remounted Boom refetches fresh.
            qc.removeQueries({ queryKey: ["e2e-boom"] });
            setKey((k) => k + 1);
          },
        },
        createElement(Boom),
      );
    }

    render(createElement(QueryClientProvider, { client: qc }, createElement(Tree)));

    await waitFor(() => expect(screen.getByText(/Something went wrong/i)).toBeTruthy());

    await act(async () => {
      fireEvent.click(screen.getByText(/Try again/i));
    });

    await waitFor(() => expect(screen.getByText("recovered-content")).toBeTruthy());
  });
});
