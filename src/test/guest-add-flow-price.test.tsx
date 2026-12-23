/**
 * The guest add-to-cart path must store the line's price in cents. The PDP
 * passes `price` in ringgit (RM 35 -> 35); copying that straight into the
 * guest bag's `priceCents` field made the cart read RM 0.35 (23 Dec 2026).
 */
import { describe, expect, it, beforeEach, afterEach, vi } from "vitest";
import { cleanup, render, act } from "@testing-library/react";
import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const mocks = vi.hoisted(() => ({
  addLive: vi.fn(),
  addPreview: vi.fn(),
  navigate: vi.fn(),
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
  supabase: {
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
    },
  },
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/analytics", () => ({ track: vi.fn() }));
vi.mock("@/lib/commerce-events", () => ({ trackAddToCart: vi.fn() }));

import { useAddToCartFlow } from "@/components/store/useAddToCartFlow";
import { clearGuestBag, readGuestBag } from "@/lib/guest-bag";

function Probe({
  qc,
  onReady,
}: {
  qc: QueryClient;
  onReady: (api: ReturnType<typeof useAddToCartFlow>) => void;
}) {
  const api = useAddToCartFlow({
    source: "live",
    mode: "real",
    user: null,
    navigate: mocks.navigate as never,
    qc,
  });
  React.useEffect(() => {
    onReady(api);
  }, [api, onReady]);
  return null;
}

async function mountApi() {
  const box: { api: ReturnType<typeof useAddToCartFlow> | null } = { api: null };
  const qc = new QueryClient();
  render(
    <QueryClientProvider client={qc}>
      <Probe qc={qc} onReady={(a) => (box.api = a)} />
    </QueryClientProvider>,
  );
  await act(async () => {});
  if (!box.api) throw new Error("harness did not mount");
  return box.api;
}

beforeEach(() => {
  vi.clearAllMocks();
  clearGuestBag();
  mocks.addLive.mockResolvedValue({ ok: true });
  mocks.addPreview.mockResolvedValue({ ok: true });
});

afterEach(() => {
  cleanup();
  clearGuestBag();
});

describe("guest add-to-cart price snapshot", () => {
  it("stores RM 35.00 as 3500 cents in the guest bag", async () => {
    const api = await mountApi();
    await act(async () => {
      await api.addVariant({
        variantId: "11111111-1111-4111-8111-111111111111",
        slug: "ilwir-obsidian-energy",
        quantity: 1,
        placement: "pdp",
        itemName: "ILWIR Obsidian Energy",
        price: 35,
        currency: "MYR",
      });
    });
    const line = readGuestBag();
    expect(line?.priceCents).toBe(3500);
    expect(line?.qty).toBe(1);
    expect((line!.priceCents! * line!.qty) / 100).toBe(35);
    expect(mocks.addLive).not.toHaveBeenCalled();
    expect(mocks.navigate).toHaveBeenCalledWith({
      to: "/checkout/guest",
      search: {
        variant: "11111111-1111-4111-8111-111111111111",
        qty: 1,
        slug: "ilwir-obsidian-energy",
      },
    });
  });
});
