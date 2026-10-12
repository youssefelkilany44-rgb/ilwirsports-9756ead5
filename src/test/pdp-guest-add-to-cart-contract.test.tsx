/**
 * DEF-02 — guest PDP Add-to-cart contract.
 *
 * Established product contract (repository-grounded):
 *  A. guest cart IS supported via guest express checkout (/checkout/guest);
 *  C. anonymous Add-to-cart invokes the guest flow (never the authed mutation).
 * `addToCart` stays auth-walled (requireSupabaseAuth) — no anonymous cart rows.
 *
 * Source-fixable gap: a shopper with a truthy-but-dead identity (expired /
 * lapsed session) skips the guest branch, dies inside the authenticated
 * mutation, and gets a dead-end rejection toast with no way forward. To the
 * shopper they are effectively anonymous — yet neither the guest flow nor a
 * sign-in recovery is offered.
 *
 * Fix: on a live+real add failure with provably no live session, route
 * through sign-in with the PDP as return (member pricing/cart restore on
 * re-auth; a silent guest-checkout dump would forfeit them). Stock and other
 * live-session failures keep the existing shopper-copy toast.
 */
import { describe, expect, it, beforeEach, afterEach, vi } from "vitest";
import { cleanup, render, act } from "@testing-library/react";
import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const mocks = vi.hoisted(() => ({
  addLive: vi.fn(),
  addPreview: vi.fn(),
  getSession: vi.fn(),
  navigate: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock("@tanstack/react-start", () => ({
  useServerFn: (fn: unknown) => fn,
}));

vi.mock("@/lib/cart.functions", () => ({
  addToCart: (...args: unknown[]) => mocks.addLive(...args),
}));

vi.mock("@/lib/store-preview.functions", () => ({
  addPreviewCartItem: (...args: unknown[]) => mocks.addPreview(...args),
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { auth: { getSession: (...args: unknown[]) => mocks.getSession(...args) } },
}));

vi.mock("sonner", () => ({
  toast: {
    success: (...args: unknown[]) => mocks.toastSuccess(...args),
    error: (...args: unknown[]) => mocks.toastError(...args),
  },
}));

vi.mock("@/lib/analytics", () => ({ track: vi.fn() }));
vi.mock("@/lib/commerce-events", () => ({ trackAddToCart: vi.fn() }));

import { useAddToCartFlow } from "@/components/store/useAddToCartFlow";
import { readGuestPersonalizationDraft } from "@/lib/guest-personalization-draft";

function InnerProbe({
  user,
  qc,
  onReady,
}: {
  user: unknown;
  qc: QueryClient;
  onReady: (api: ReturnType<typeof useAddToCartFlow>) => void;
}) {
  const api = useAddToCartFlow({
    source: "live",
    mode: "real",
    user,
    navigate: mocks.navigate as never,
    qc,
  });
  React.useEffect(() => {
    onReady(api);
  }, [api, onReady]);
  return null;
}

function Harness({
  user,
  onReady,
}: {
  user: unknown;
  onReady: (api: ReturnType<typeof useAddToCartFlow>) => void;
}) {
  const qc = React.useMemo(() => new QueryClient(), []);
  return (
    <QueryClientProvider client={qc}>
      <InnerProbe user={user} qc={qc} onReady={onReady} />
    </QueryClientProvider>
  );
}

async function getApi(user: unknown) {
  const box: { api: ReturnType<typeof useAddToCartFlow> | null } = { api: null };
  render(<Harness user={user} onReady={(a) => (box.api = a)} />);
  await act(async () => {});
  if (!box.api) throw new Error("harness did not mount");
  return box.api;
}

const INPUT = {
  variantId: "11111111-1111-4111-8111-111111111111",
  slug: "alpha-jersey",
  quantity: 2,
  placement: "pdp" as const,
};

beforeEach(() => {
  vi.clearAllMocks();
  window.sessionStorage.clear();
  mocks.addLive.mockResolvedValue({ ok: true });
  mocks.addPreview.mockResolvedValue({ ok: true });
  mocks.getSession.mockResolvedValue({ data: { session: { user: { id: "u1" } } } });
});

afterEach(() => cleanup());

describe("DEF-02 PDP add-to-cart identity contract", () => {
  it("keeps a guest printed name out of the checkout URL and carries the exact 07", async () => {
    const api = await getApi(null);
    await act(async () => {
      await api.addVariant({ ...INPUT, customization: {
        config_revision: "22222222-2222-4222-8222-222222222222",
        values: { personalization_mode: "name_number", printed_name: "YUSUF", player_number: "07" },
      } });
    });
    const destination = mocks.navigate.mock.calls[0]?.[0];
    expect(destination.to).toBe("/checkout/guest");
    expect(destination.search.draft).toEqual(expect.any(String));
    // Phase E Task 6: the old assertion stringified the whole payload and
    // matched /YUSUF|07/ — but `draft` is a random UUID containing "07"
    // ~9.27% of runs. Assert the ABSENT keys/values instead of bare digits.
    expect(destination.search.printed_name).toBeUndefined();
    expect(destination.search.player_number).toBeUndefined();
    expect(destination.search.customization).toBeUndefined();
    expect(destination.search.values).toBeUndefined();
    const { draft, ...rest } = destination.search as Record<string, unknown>;
    expect(JSON.stringify(rest)).not.toMatch(/YUSUF/);
    expect(readGuestPersonalizationDraft(destination.search.draft, INPUT.variantId,
      window.sessionStorage)?.customization.values.player_number).toBe("07");
  });

  it("anonymous shopper routes to guest checkout without touching the authed mutation", async () => {
    const api = await getApi(null);
    let result: unknown;
    await act(async () => {
      result = await api.addVariant(INPUT);
    });
    expect(mocks.addLive).not.toHaveBeenCalled();
    expect(mocks.navigate).toHaveBeenCalledWith({
      to: "/checkout/guest",
      search: { variant: INPUT.variantId, qty: 2, slug: "alpha-jersey" },
    });
    expect(result).toMatchObject({ status: "guest", variantId: INPUT.variantId });
  });

  it("authenticated member with a live session adds via the authed mutation", async () => {
    const api = await getApi({ id: "u1" });
    let result: unknown;
    await act(async () => {
      result = await api.addVariant(INPUT);
    });
    expect(mocks.addLive).toHaveBeenCalledWith({
      data: { variant_id: INPUT.variantId, quantity: 2 },
    });
    expect(mocks.navigate).not.toHaveBeenCalled();
    expect(result).toMatchObject({ status: "added" });
  });

  it("expired session (stale identity, dead session) recovers via sign-in with PDP return", async () => {
    mocks.addLive.mockRejectedValue(new Error("Unauthorized: Invalid token"));
    mocks.getSession.mockResolvedValue({ data: { session: null } });
    const api = await getApi({ id: "u1" });
    let result: unknown;
    await act(async () => {
      result = await api.addVariant(INPUT);
    });
    // Recovery, not a dead-end rejection: back through sign-in with the PDP
    // as the return route so member pricing/cart restore on re-auth.
    expect(mocks.navigate).toHaveBeenCalledWith({
      to: "/login",
      search: { redirect: "/product/alpha-jersey" },
    });
    expect(mocks.toastError).not.toHaveBeenCalled();
    expect(result).toMatchObject({ status: "failed", variantId: INPUT.variantId });
  });

  it("live session + stock refusal keeps the shopper-copy toast and does not reroute", async () => {
    mocks.addLive.mockRejectedValue(new Error("Only 2 left in stock."));
    const api = await getApi({ id: "u1" });
    await act(async () => {
      await api.addVariant(INPUT);
    });
    expect(mocks.toastError).toHaveBeenCalledWith("Only 2 left in stock.");
    expect(mocks.navigate).not.toHaveBeenCalled();
  });

  it("sandbox/preview guest still uses the preview mutation, not guest checkout", async () => {
    let api: ReturnType<typeof useAddToCartFlow> | null = null;
    const qc = new QueryClient();
    render(
      <QueryClientProvider client={qc}>
        <HookProbe
          onReady={(a) => (api = a)}
        />
      </QueryClientProvider>,
    );
    await act(async () => {});
    await act(async () => {
      await api!.addVariant(INPUT);
    });
    expect(mocks.addPreview).toHaveBeenCalled();
    expect(mocks.navigate).not.toHaveBeenCalledWith(
      expect.objectContaining({ to: "/checkout/guest" }),
    );
  });
});

function HookProbe({ onReady }: { onReady: (api: ReturnType<typeof useAddToCartFlow>) => void }) {
  const qc = new QueryClient();
  const api = useAddToCartFlow({
    source: "preview",
    mode: "sandbox",
    user: null,
    navigate: mocks.navigate as never,
    qc,
  });
  React.useEffect(() => {
    onReady(api);
  }, [api, onReady]);
  return null;
}
