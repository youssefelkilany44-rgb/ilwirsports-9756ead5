import { beforeEach, describe, expect, it, vi } from "vitest";

const PAYMENT = "11111111-1111-4111-8111-111111111111";
const ORDER = "22222222-2222-4222-8222-222222222222";
type HandlerArgs = { data: unknown; context: { userId: string; supabase: unknown } };
const h = vi.hoisted(() => ({
  role: "admin",
  status: "pending_review",
  redeem: vi.fn(async (): Promise<{ ok: boolean; code?: string }> => ({ ok: true })),
  core: vi.fn(async () => ({ ok: true })),
  assertStaff: vi.fn(async () => ["admin"]),
}));

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    let validate = (value: unknown) => value;
    const chain = {
      middleware: () => chain,
      inputValidator: (fn: typeof validate) => {
        validate = fn;
        return chain;
      },
      handler: (fn: (args: HandlerArgs) => unknown) => (args: HandlerArgs) =>
        fn({ ...args, data: validate(args.data) }),
    };
    return chain;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/lib/staff-guard.server", () => ({ assertStaff: h.assertStaff }));
vi.mock("@/lib/admin-payment-status.server", () => ({ updatePaymentStatusCore: h.core }));
vi.mock("@/lib/mcp/tools/_confirm-token", () => ({
  fingerprintConfirmState: () => "fingerprint",
  redeemConfirmTokens: h.redeem,
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from(table: string) {
      if (table === "user_roles")
        return { select: () => ({ eq: async () => ({ data: [{ role: h.role }], error: null }) }) };
      if (table === "admin_audit_log") return { insert: async () => ({ error: null }) };
      const row =
        table === "payments"
          ? {
              id: "11111111-1111-4111-8111-111111111111",
              order_id: "22222222-2222-4222-8222-222222222222",
              status: h.status,
              provider: "duitnow",
              provider_ref: "receipt",
              amount_cents: 1000,
              currency: "MYR",
            }
          : {
              id: "22222222-2222-4222-8222-222222222222",
              status: h.status === "succeeded" ? "paid" : "pending_review",
            };
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: row, error: null }),
            single: async () => ({ data: row, error: null }),
          }),
        }),
      };
    },
  },
}));

import { approveManualPayment as adminApprove, updatePaymentStatus } from "@/lib/admin.functions";
import { approveManualPayment as flowApprove } from "@/lib/payments-flow.functions";

const context = { userId: "staff-1", supabase: {} };
beforeEach(() => {
  h.role = "admin";
  h.status = "pending_review";
  h.core.mockClear();
  h.assertStaff.mockClear();
  h.redeem.mockReset().mockResolvedValue({ ok: true });
});

describe("payment entrypoints delegate to the server core", () => {
  it("routes both admin mutations through the core with the authenticated actor", async () => {
    await adminApprove({ data: { payment_id: PAYMENT }, context } as never);
    await updatePaymentStatus({ data: { id: PAYMENT, status: "failed" }, context } as never);
    expect(h.core).toHaveBeenNthCalledWith(1, { id: PAYMENT, status: "succeeded" }, context);
    expect(h.core).toHaveBeenNthCalledWith(2, { id: PAYMENT, status: "failed" }, context);
    expect(h.assertStaff).toHaveBeenCalledWith("staff-1", ["admin"]);
  });

  it("requires an admin and confirmation before the normal flow invokes the core", async () => {
    const args = { data: { payment_id: PAYMENT, confirm_token: "synthetic-token-123" }, context };
    h.role = "store_manager";
    await expect(flowApprove(args as never)).rejects.toThrow(/Admin access required/);
    h.role = "admin";
    h.redeem.mockResolvedValueOnce({ ok: false, code: "confirm_token_stale" });
    await expect(flowApprove(args as never)).rejects.toThrow(/confirm_token_stale/);
    expect(h.core).not.toHaveBeenCalled();
    const result = await flowApprove(args as never);
    expect(result).toMatchObject({ id: ORDER });
    expect(h.core).toHaveBeenCalledOnce();
    expect(h.core).toHaveBeenCalledWith({ id: PAYMENT, status: "succeeded" }, context);
  });

  it("routes already-succeeded recovery through the same core without consuming a second token", async () => {
    h.status = "succeeded";
    await flowApprove({
      data: { payment_id: PAYMENT, confirm_token: "synthetic-token-123" },
      context,
    } as never);
    expect(h.core).toHaveBeenCalledWith({ id: PAYMENT, status: "succeeded" }, context);
    expect(h.redeem).not.toHaveBeenCalled();
  });
});
