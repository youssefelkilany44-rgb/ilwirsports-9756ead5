import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";

const mocks = vi.hoisted(() => ({ from: vi.fn(), resolveQuote: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    let validate = (value: any) => value;
    const chain: any = {
      middleware: () => chain,
      inputValidator: (fn: any) => { validate = fn; return chain; },
      handler: (fn: any) => (input: any) => fn({ ...input, data: validate(input.data) }),
    };
    return chain;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { from: mocks.from } }));
vi.mock("@/lib/commerce-quote.functions", async () => {
  const { z } = await import("zod");
  return { CommerceQuoteRequestSchema: z.object({ items: z.array(z.any()) }) };
});
vi.mock("@/lib/store-preview-quote.server", () => ({
  resolveStorePreviewQuote: mocks.resolveQuote, overlayPreviewInputDrafts: vi.fn(),
}));

import { getPreviewCommerceQuote, simulatePreviewPayment } from "@/lib/store-preview.functions";

function query(result: any) {
  const builder: any = {};
  for (const key of ["select", "eq", "update"]) builder[key] = vi.fn(() => builder);
  builder.maybeSingle = vi.fn(async () => result);
  builder.then = (resolve: any) => Promise.resolve(result).then(resolve);
  return builder;
}
function context(role: string) {
  return { userId: "11111111-1111-4111-8111-111111111111",
    supabase: { from: vi.fn(() => query({ data: [{ role }], error: null })) } };
}
const orderId = "22222222-2222-4222-8222-222222222222";
beforeEach(() => { mocks.from.mockReset(); mocks.resolveQuote.mockReset(); });

// Covering evidence for catalogue-consumers-converted: every preview quote is resolved with the service client.
describe("preview quote call sites inject the service client", () => {
  it("every resolveStorePreviewQuote call in store-preview.functions passes supabaseAdmin", () => {
    const src = readFileSync("src/lib/store-preview.functions.ts", "utf8");
    expect(src).toContain("resolveStorePreviewQuote(supabaseAdmin");
    expect(src).not.toMatch(/resolveStorePreviewQuote\((?!supabaseAdmin)/);
  });
});

describe("preview server boundary (authentication middleware tested separately)", () => {
  it.each(["member", "moderator"])("denies %s before any service-role catalogue read", async (role) => {
    await expect((getPreviewCommerceQuote as any)({ data: { items: [] }, context: context(role) }))
      .rejects.toThrow("Admin access required");
    expect(mocks.from).not.toHaveBeenCalled();
    expect(mocks.resolveQuote).not.toHaveBeenCalled();
  });

  it.each(["admin", "super_admin", "store_manager"])("allows %s through the shared resolver", async (role) => {
    mocks.from.mockReturnValue(query({ data: null, error: null }));
    mocks.resolveQuote.mockResolvedValue({ quote_hash: "resolved" });
    expect(await (getPreviewCommerceQuote as any)({ data: { items: [] }, context: context(role) }))
      .toEqual({ quote_hash: "resolved" });
    expect(mocks.resolveQuote).toHaveBeenCalledWith(expect.anything(), { items: [] }, undefined);
  });

  it("does not silently switch away from an unavailable pinned version", async () => {
    mocks.from.mockReturnValueOnce(query({ data: { preview_version_id: "missing" }, error: null }))
      .mockReturnValueOnce(query({ data: null, error: null }));
    await expect((getPreviewCommerceQuote as any)({ data: { items: [] }, context: context("admin") }))
      .rejects.toThrow("pinned preview version is unavailable");
    expect(mocks.resolveQuote).not.toHaveBeenCalled();
  });

  it("cannot overwrite another terminal simulated payment outcome", async () => {
    const pending = query({ data: { id: orderId, status: "pending" }, error: null });
    // 022-s T014 (D3-F8) counts the order lines before settling; that read comes second.
    const itemCount = query({ data: null, count: 1, error: null });
    const lostRace = query({ data: null, error: null });
    const settled = query({ data: { status: "paid" }, error: null });
    mocks.from
      .mockReturnValueOnce(pending)
      .mockReturnValueOnce(itemCount)
      .mockReturnValueOnce(lostRace)
      .mockReturnValueOnce(settled);
    const result = await (simulatePreviewPayment as any)({
      data: { order_id: orderId, outcome: "failure" }, context: context("admin"),
    });
    expect(lostRace.eq).toHaveBeenCalledWith("status", "pending");
    expect(lostRace.eq).toHaveBeenCalledWith("user_id", context("admin").userId);
    expect(result.status).toBe("paid");
    expect(settled.update).not.toHaveBeenCalled();
  });
});
