import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
const h = vi.hoisted(() => ({
  result: [] as Array<{ count: number | null; error: unknown }>,
  calls: 0,
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => {
      const q = {
        select: () => q,
        gte: () => q,
        eq: () => q,
        or: () => q,
        then: (resolve: (v: unknown) => unknown) =>
          Promise.resolve(h.result[h.calls++]).then(resolve),
      };
      return q;
    },
  },
}));
import { TelemetryHeader } from "@/components/admin/payments/TelemetryHeader";
let qc: QueryClient;
function mount() {
  qc = new QueryClient({ defaultOptions: { queries: { throwOnError: true, retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <TelemetryHeader activeMode="sandbox" authorityUnverified />
    </QueryClientProvider>,
  );
}
afterEach(() => {
  cleanup();
  qc?.clear();
  h.calls = 0;
  h.result = [];
});
describe("R69 payment telemetry", () => {
  it("reports actual zero separately from failed and nonnumeric counts", async () => {
    h.result = [
      { count: 0, error: null },
      { count: 12, error: null },
      { count: 99, error: { message: "denied" } },
    ];
    mount();
    expect(await screen.findByText("12")).toBeTruthy();
    expect(screen.getByText("0", { exact: true })).toBeTruthy();
    expect(screen.getByText("Unavailable", { exact: true })).toBeTruthy();
    expect(screen.getByText(/Reported mode: sandbox; readiness unverified/)).toBeTruthy();
    expect(screen.queryByText(/ACTIVE: SANDBOX/)).toBeNull();
  });
  it("never presents missing counts as zero", async () => {
    h.result = [
      { count: null, error: null },
      { count: null, error: { message: "denied" } },
      { count: -1, error: null },
    ];
    mount();
    await waitFor(() => expect(h.calls).toBe(3));
    expect(screen.getAllByText("Unavailable")).toHaveLength(3);
  });
});
