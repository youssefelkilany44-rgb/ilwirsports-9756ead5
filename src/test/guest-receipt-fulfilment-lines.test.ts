/**
 * Phase E Task 3 — the GUEST receipt needs the same fulfilment truth as the
 * signed-in one.
 *
 * A guest free claim lands on /checkout/success?order_id=…&token=…, which reads
 * the order through `getOrderByToken`, not `getOrderReceiptStatus`. A free claim
 * writes no `commerce_quote`, so unless this read also carries the derived
 * `fulfilment_lines`, the guest view keeps the legacy parcel default for a PDF —
 * the exact half-fix Task 1 already had to repair once.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  order: null as unknown,
  fulfilmentLines: vi.fn(),
}));

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    let validate = (value: any) => value;
    const chain: any = {
      middleware: () => chain,
      inputValidator: (fn: any) => {
        validate = fn;
        return chain;
      },
      handler: (fn: any) => (input: any) => fn({ ...input, data: validate(input?.data) }),
    };
    return chain;
  },
}));
vi.mock("@tanstack/react-start/server", () => ({ getRequest: () => null }));
vi.mock("@/lib/rate-limit.server", () => ({ checkRateLimit: () => ({ ok: true }) }));
vi.mock("@/lib/store/order-fulfilment.server", () => ({
  orderFulfilmentLinesById: mocks.fulfilmentLines,
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (table: string) => {
      const builder: any = {
        select: () => builder,
        eq: () => builder,
        limit: async () => ({ data: [], error: null }),
        maybeSingle: async () =>
          table === "orders" ? { data: mocks.order, error: null } : { data: null, error: null },
      };
      return builder;
    },
  },
}));

import { getOrderByToken } from "@/lib/guest-checkout.functions";

const ORDER_ID = "a099bd6d-0000-4000-8000-000000000001";
const TOKEN = "11111111-2222-4333-8444-555555555555";
const DOWNLOAD_LINES = [{ product_kind: "digital_download", delivery_method: null }];

beforeEach(() => {
  mocks.order = { id: ORDER_ID, status: "paid", commerce_quote: null, guest_expires_at: null };
  mocks.fulfilmentLines.mockReset();
  mocks.fulfilmentLines.mockResolvedValue(DOWNLOAD_LINES);
});

describe("getOrderByToken — fulfilment truth for the guest receipt", () => {
  it("returns the derived fulfilment lines for a token-verified order with no quote", async () => {
    const res: any = await (getOrderByToken as any)({ data: { order_id: ORDER_ID, token: TOKEN } });
    expect(res.fulfilment_lines).toEqual(DOWNLOAD_LINES);
    expect(mocks.fulfilmentLines).toHaveBeenCalledWith(ORDER_ID);
  });

  it("never reads fulfilment for a token that does not match an order (negative control)", async () => {
    mocks.order = null;
    await expect(
      (getOrderByToken as any)({ data: { order_id: ORDER_ID, token: TOKEN } }),
    ).rejects.toThrow(/Order not found/);
    expect(mocks.fulfilmentLines).not.toHaveBeenCalled();
  });
});
