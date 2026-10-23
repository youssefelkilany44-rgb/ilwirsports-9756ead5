/**
 * T014 — PD D3-F7: a missing preview order is an empty state, not an error.
 *
 * The task names the checkout wrapper, but the defect is on the preview-order
 * receipt route. That route already distinguishes empty from failed states;
 * getPreviewOrder must therefore resolve a missing row to null.
 */
import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";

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
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { from: vi.fn() } }));
vi.mock("@/lib/store-preview-quote.server", () => ({
  resolveStorePreviewQuote: vi.fn(),
  overlayPreviewInputDrafts: vi.fn(),
}));
vi.mock("@/lib/commerce-quote.functions", async () => {
  const { z } = await import("zod");
  return { CommerceQuoteRequestSchema: z.object({ items: z.array(z.any()) }) };
});
vi.mock("@/lib/store-admin-permissions", () => ({
  storePermissionsForRoles: (roles: string[]) => ({ edit: roles.some((role) => ["admin", "super_admin", "store_manager"].includes(role)) }),
}));

import { getPreviewOrder } from "@/lib/store-preview.functions";

const userId = "11111111-1111-4111-8111-111111111111";
const orderId = "22222222-2222-4222-8222-222222222222";

function query(result: any) {
  const builder: any = {};
  for (const key of ["select", "eq"]) builder[key] = vi.fn(() => builder);
  builder.maybeSingle = vi.fn(async () => result);
  builder.then = (resolve: (value: any) => unknown) => Promise.resolve(result).then(resolve);
  return builder;
}

const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
const from = supabaseAdmin.from as ReturnType<typeof vi.fn>;

describe("T014 — a missing preview order is an empty state, not an error", () => {
  it("resolves null for a missing row so the route can render its empty state", async () => {
    from.mockReturnValueOnce(query({ data: null, error: null }));

    await expect((getPreviewOrder as any)({
      data: { id: orderId },
      context: { userId, supabase: { from: vi.fn(() => query({ data: [{ role: "admin" }], error: null })) } },
    })).resolves.toBeNull();
  });

  it("still rejects a real database error instead of turning it into empty", async () => {
    from.mockReturnValueOnce(query({ data: null, error: { message: "preview_orders unavailable" } }));

    await expect((getPreviewOrder as any)({
      data: { id: orderId },
      context: { userId, supabase: { from: vi.fn(() => query({ data: [{ role: "admin" }], error: null })) } },
    })).rejects.toThrow("preview_orders unavailable");
  });
});
