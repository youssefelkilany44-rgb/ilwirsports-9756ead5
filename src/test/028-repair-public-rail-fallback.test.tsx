import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToString } from "react-dom/server";

const mocks = vi.hoisted(() => ({ rpc: vi.fn() }));

vi.mock("@tanstack/react-start", () => ({
  useServerFn: (fn: unknown) => fn,
  createServerFn: () => {
    const chain = {
      inputValidator: () => chain,
      handler: (handler: (input: unknown) => unknown) => handler,
    };
    return chain;
  },
}));
vi.mock("@tanstack/react-start/server", () => ({ setResponseHeader: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: mocks.rpc } }));
vi.mock("@/integrations/supabase/safe-channel", () => ({
  createSafeChannel: () => () => {},
}));

import { getPublicPaymentMethods, normalizePublicPaymentMethods } from "@/lib/payment-methods.functions";
import { railAllowed, useRealtimePaymentMethods } from "@/lib/use-realtime-payment-methods";

const available = {
  authority_version: "payment-authority-v2",
  accepting_new_payments: true,
  hitpay_ready_until: null,
  hitpay_enabled: true,
  whatsapp_enabled: true,
  duitnow_enabled: false,
  hitpay_ready: true,
  whatsapp_ready: true,
  duitnow_ready: false,
  whatsapp_number: "+60123456789",
  domain_rules: { store: { hitpay: true, whatsapp: true, duitnow: false } },
};

beforeEach(() => {
  onlineManager.setOnline(true);
  mocks.rpc.mockReset();
});
afterEach(() => {
  cleanup();
  onlineManager.setOnline(true);
});

describe("public payment availability", () => {
  it("fails closed when readiness or domain restrictions are absent", () => {
    expect(normalizePublicPaymentMethods({}).allowed_for_domain).toEqual([]);
    expect(normalizePublicPaymentMethods({ hitpay_enabled: true }).hitpayReady).toBe(false);
    expect(normalizePublicPaymentMethods({ ...available, domain_rules: {} }).allowed_for_domain).toEqual([]);
    expect(normalizePublicPaymentMethods(available).allowed_for_domain).toEqual(["hitpay", "whatsapp"]);
    expect(normalizePublicPaymentMethods({ ...available, accepting_new_payments: false }).allowed_for_domain).toEqual([]);
    expect(normalizePublicPaymentMethods({ ...available, accepting_new_payments: false }).acceptingNewPayments).toBe(false);
    expect(normalizePublicPaymentMethods({ ...available, accepting_new_payments: false }).hitpayEnabled).toBe(true);
    expect(normalizePublicPaymentMethods({ ...available, accepting_new_payments: undefined }).allowed_for_domain).toEqual([]);
    expect(normalizePublicPaymentMethods({...available,authority_version:undefined}).allowed_for_domain).toEqual([]);
    expect(normalizePublicPaymentMethods({...available,hitpay_ready_until:undefined}).hitpayReady).toBe(false);
    expect(normalizePublicPaymentMethods({...available,hitpay_ready_until:new Date(Date.now()-1000).toISOString()}).hitpayReady).toBe(false);
    expect(normalizePublicPaymentMethods({...available,hitpay_ready_until:new Date(Date.now()+10000).toISOString()}).hitpayReady).toBe(true);
    expect(normalizePublicPaymentMethods({ ...available, hitpay_enabled: false }).allowed_for_domain).toEqual(["whatsapp"]);
    expect(normalizePublicPaymentMethods({ ...available, whatsapp_ready: false }).allowed_for_domain).toEqual(["hitpay"]);
    expect(normalizePublicPaymentMethods(available, "memberships").allowed_for_domain).toEqual(["hitpay"]);
  });

  it("reports failed or missing projection reads instead of advertising a default rail", async () => {
    mocks.rpc.mockResolvedValueOnce({ data: null, error: new Error("database down") });
    await expect(getPublicPaymentMethods({ data: { domain: "store" } })).rejects.toThrow(/payment/i);
    mocks.rpc.mockResolvedValueOnce({ data: null, error: null });
    await expect(getPublicPaymentMethods({ data: { domain: "store" } })).rejects.toThrow(/payment/i);
    mocks.rpc.mockResolvedValueOnce({ data: [], error: null });
    await expect(getPublicPaymentMethods({ data: { domain: "store" } })).rejects.toThrow(/payment/i);
  });

  it("hides methods during loading, failed refresh and offline, then recovers", async () => {
    let finish!: (value: unknown) => void;
    mocks.rpc.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: React.PropsWithChildren) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(() => useRealtimePaymentMethods("store"), { wrapper });
    expect(result.current.rails.every((rail) => !rail.ready)).toBe(true);
    await act(async () => { finish({ data: available, error: null }); });
    await waitFor(() => expect(railAllowed(result.current, "store", "hitpay")).toBe(true));

    mocks.rpc.mockResolvedValueOnce({ data: null, error: new Error("read failed") });
    await act(async () => { await result.current.refetch(); });
    await waitFor(() => expect(result.current.rails.every((rail) => !rail.ready)).toBe(true));
    expect(result.current.isError).toBe(true);
    expect(railAllowed(result.current, "store", "hitpay")).toBe(false);

    mocks.rpc.mockResolvedValueOnce({ data: available, error: null });
    await act(async () => { await result.current.refetch(); });
    await waitFor(() => expect(railAllowed(result.current, "store", "hitpay")).toBe(true));
    act(() => { onlineManager.setOnline(false); });
    await waitFor(() => expect(result.current.rails.every((rail) => !rail.ready)).toBe(true));
    client.clear();
  });

  it("does not claim a network failure during server rendering", () => {
    function Status() {
      const state = useRealtimePaymentMethods("store");
      return <span>{state.isError ? "failed" : state.isLoading ? "checking" : "ready"}</span>;
    }
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const html = renderToString(<QueryClientProvider client={client}><Status /></QueryClientProvider>);
    expect(html).toContain("checking");
    expect(html).not.toContain("failed");
    client.clear();
  });
});
