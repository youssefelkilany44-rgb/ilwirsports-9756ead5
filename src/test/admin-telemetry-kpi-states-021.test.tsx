// 021 T031 / FR-017 — Mission Control telemetry renders a typed KPI state, never a blank or a zero. Rendered output:
// the server function and the router are mocked; the component, the query and the KPI classifier are real.
// Disposition: the empty payload used to show "Loading telemetry…" forever. It is now the named empty state.
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React from "react";

const h = vi.hoisted(() => ({ fetch: vi.fn() }));

vi.mock("@tanstack/react-start", () => ({ useServerFn: () => h.fetch }));
vi.mock("@/lib/admin-analytics.functions", () => ({ getMissionControlTelemetry: {} }));
vi.mock("@/lib/auth-lapse", () => ({ isAuthLapsed: () => false, markAuthLapse: vi.fn() }));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to, className }: { children: React.ReactNode; to: string; className?: string }) =>
    React.createElement("a", { href: to, className }, children),
}));

import { MissionControlTelemetry } from "@/components/admin/MissionControlTelemetry";

function renderTelemetry() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    React.createElement(QueryClientProvider, { client }, React.createElement(MissionControlTelemetry)),
  );
}

afterEach(() => {
  cleanup();
  h.fetch.mockReset();
});

describe("021 T031 Mission Control telemetry states", () => {
  it("an empty payload is the named empty state, not an endless loading state", async () => {
    h.fetch.mockResolvedValue({ state: "empty", value: null, message: null, asOf: "2026-10-19T00:00:00.000Z" });
    renderTelemetry();
    expect(await screen.findByText(/no telemetry recorded in this window/i)).toBeTruthy();
    expect(screen.queryByText(/loading telemetry/i)).toBeNull();
  });

  it("a payload with metrics renders one tile per metric, with its real value", async () => {
    h.fetch.mockResolvedValue({
      state: "ok",
      value: [{ id: "dau", label: "DAU", value: 12, pct: null, denominator: null, detail: "d", error: null }],
      message: null,
      asOf: "2026-10-19T00:00:00.000Z",
    });
    renderTelemetry();
    expect(await screen.findByTestId("telemetry-dau")).toBeTruthy();
    expect(screen.getByText("12")).toBeTruthy();
  });

  it("a failed read keeps its message and offers a retry, never a zero", async () => {
    h.fetch.mockRejectedValue(new Error("source down"));
    renderTelemetry();
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toMatch(/source down/);
    expect(alert.textContent).toMatch(/retry/i);
  });

  it("a lapsed session says so and offers sign-in, not a generic error", async () => {
    h.fetch.mockRejectedValue(Object.assign(new Error("unauthorized"), { __isAuthError: true }));
    renderTelemetry();
    expect(await screen.findByText(/sign in again/i)).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
