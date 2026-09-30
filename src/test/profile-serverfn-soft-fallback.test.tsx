// @vitest-environment happy-dom
import React, { useEffect, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import {
  callServerFnWithRetry,
  getLastServerFnDebugSnapshot,
  resetServerFnDebugForTests,
} from "@/lib/serverfn-client";

const trackMock = vi.fn();

vi.mock("@/lib/analytics", () => ({
  track: (...args: any[]) => trackMock(...args),
}));

beforeEach(() => {
  vi.useFakeTimers();
  trackMock.mockReset();
  resetServerFnDebugForTests();
  sessionStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function FallbackHarness({ serverFn }: { serverFn: () => Promise<any> }) {
  const [items, setItems] = useState<any[] | null>(null);
  useEffect(() => {
    void callServerFnWithRetry("getPlanCompletions", serverFn, {
      maxRetries: 0,
      fallback: {
        weekStart: "2026-06-22",
        items: [],
        milestone: null,
        fallback: true,
      },
    }).then((result: any) => setItems(result.items));
  }, [serverFn]);
  return <div data-testid="profile-shell">Weekly cards: {items ? items.length : "loading"}</div>;
}

describe("profile serverFn soft fallback", () => {
  it("renders the UI with an empty fallback when getPlanCompletions throws once", async () => {
    vi.useRealTimers();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const transient = Object.assign(new Error("server function returned 500"), { status: 500 });
    const serverFn = vi.fn().mockRejectedValueOnce(transient);

    render(<FallbackHarness serverFn={serverFn} />);

    await waitFor(() =>
      expect(screen.getByTestId("profile-shell")).toHaveTextContent("Weekly cards: 0"),
    );
    expect(serverFn).toHaveBeenCalledTimes(1);
    expect(getLastServerFnDebugSnapshot()?.status).toBe("soft-fallback");
    // 5xx telemetry is console-only: no analytics DB insert per 500.
    expect(warn).toHaveBeenCalledWith(
      "[serverfn_500_frequency]",
      expect.objectContaining({ endpoint: "getPlanCompletions", count: 1, status: 500 }),
    );
    await new Promise((r) => setTimeout(r, 0));
    expect(trackMock).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it("retries a single transient 500 with exponential backoff before using successful data", async () => {
    const transient = Object.assign(new Error("temporary 500"), { status: 500 });
    const serverFn = vi
      .fn()
      .mockRejectedValueOnce(transient)
      .mockResolvedValueOnce({
        weekStart: "2026-06-22",
        items: [{ title: "Done" }],
        milestone: null,
      });

    const promise = callServerFnWithRetry("getPlanCompletions", serverFn, {
      maxRetries: 1,
      initialDelayMs: 10,
      fallback: { weekStart: "2026-06-22", items: [], milestone: null, fallback: true },
    });

    await vi.advanceTimersByTimeAsync(20);
    await expect(promise).resolves.toMatchObject({ items: [{ title: "Done" }] });
    expect(serverFn).toHaveBeenCalledTimes(2);
    expect(getLastServerFnDebugSnapshot()?.status).toBe("success");
  });
});
