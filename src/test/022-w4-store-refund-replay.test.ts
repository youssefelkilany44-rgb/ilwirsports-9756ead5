/**
 * 022 / Phase C / W4 — storeRefundOrder replay.
 *
 * The assert_refund_allowed pre-check ran before the idempotency ledger was read. A replay of a refund that
 * already completed (or is still processing) then saw the order fully refunded and was refused, so the caller
 * never received the existing result. A replay must return the recorded result with already_applied=true and
 * must not call the pre-check or the provider. A fresh refund still runs the pre-check.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  tables: {} as Record<string, any[]>,
  audits: [] as any[],
  nonces: new Set<string>(),
  rpc: vi.fn(),
  executeRefundOrder: vi.fn(),
  sb: null as any,
}));

function builder(table: string) {
  const filters: Array<(row: any) => boolean> = [];
  const rows = () => (state.tables[table] ?? []).filter((row) => filters.every((f) => f(row)));
  const query: any = {
    select: () => query,
    order: () => query,
    limit: () => query,
    eq: (column: string, value: unknown) => {
      filters.push((row) => row[column] === value);
      return query;
    },
    in: (column: string, values: unknown[]) => {
      filters.push((row) => values.includes(row[column]));
      return query;
    },
    maybeSingle: async () => ({ data: rows()[0] ?? null, error: null }),
    insert: async (payload: any) => {
      if (table === "store_audit_log") state.audits.push(payload);
      if (table === "mcp_confirm_token_uses") {
        if (state.nonces.has(payload?.nonce)) {
          return { data: null, error: { code: "23505", message: "duplicate key value" } };
        }
        state.nonces.add(payload?.nonce);
      }
      return { data: null, error: null };
    },
    then: (resolve: any, reject: any) =>
      Promise.resolve({ data: rows(), error: null }).then(resolve, reject),
  };
  return query;
}

vi.mock("@/lib/mcp/tools/_admin", () => ({
  errorResult: (message: string) => ({ isError: true, message }),
  jsonResult: (data: unknown) => ({ data }),
  supabaseForUser: () => ({}),
  supabaseServiceRole: () => state.sb,
}));
vi.mock("@/lib/mcp/tools/_staff", () => ({
  STORE_ROLES: ["admin", "store_manager"],
  requireStaff: vi.fn(async () => ({ ok: true, userId: "admin-1" })),
}));
vi.mock("@/lib/refund/refund-order", () => ({
  resolveOrderRefundMode: vi.fn(async () => "sandbox"),
  executeRefundOrder: state.executeRefundOrder,
}));

const ORDER_ID = "22222222-2222-4222-8222-222222222222";
const ORDER_B = "33333333-3333-4333-8333-333333333339";
const KEY = `mcp:${ORDER_ID}:full`;

function seed(ledgerStatus: string | null) {
  state.tables = {
    orders: [
      {
        id: ORDER_ID,
        status: "delivered",
        total_cents: 5000,
        currency: "MYR",
        payment_mode: "sandbox",
      },
      {
        id: ORDER_B,
        status: "delivered",
        total_cents: 5000,
        currency: "MYR",
        payment_mode: "sandbox",
      },
    ],
    payments: [
      {
        id: "p1",
        order_id: ORDER_ID,
        provider: "hitpay",
        status: "succeeded",
        amount_cents: 5000,
        created_at: "2026-10-01",
      },
      {
        id: "p2",
        order_id: ORDER_B,
        provider: "hitpay",
        status: "succeeded",
        amount_cents: 5000,
        created_at: "2026-10-01",
      },
    ],
    refund_requests: ledgerStatus
      ? [
          {
            idempotency_key: KEY,
            order_id: ORDER_ID,
            status: ledgerStatus,
            amount_cents: 5000,
            provider_ref: "hp-ref-1",
            rail_id: "hitpay",
            restock_requested: false,
          },
        ]
      : [],
  };
  state.audits = [];
  state.nonces.clear();
  state.sb = {
    from: (table: string) => builder(table),
    // The ceiling refuses an order that is already fully refunded, exactly as the database does.
    rpc: state.rpc,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  process.env.SUPABASE_SERVICE_ROLE_KEY = "svc-test-key";
  state.rpc.mockResolvedValue({ data: null, error: { message: "EXCEEDS_CAPTURED_AMOUNT" } });
  state.executeRefundOrder.mockResolvedValue({
    status: "refunded",
    providerRef: "hp-ref-2",
    railId: "hitpay",
    amount: 5000,
    alreadyApplied: false,
  });
});

async function refund(input: Record<string, unknown>) {
  const { storeRefundOrder } = await import("@/lib/store-order-ops.server");
  return storeRefundOrder(
    {} as never,
    { order_id: ORDER_ID, reason: "customer request", ...input } as never,
  );
}

describe("storeRefundOrder replay", () => {
  it.each(["refunded", "processing"])(
    "returns the recorded %s refund with already_applied and skips the ceiling pre-check",
    async (status) => {
      seed(status);
      const result = await refund({ confirm: true });

      expect(result).toMatchObject({
        ok: true,
        data: {
          order_id: ORDER_ID,
          status,
          amount_cents: 5000,
          provider_ref: "hp-ref-1",
          already_applied: true,
        },
      });
      expect(state.rpc).not.toHaveBeenCalled();
      expect(state.executeRefundOrder).not.toHaveBeenCalled();
      // Negative control: the replay is audited as a replay, not silently absorbed.
      expect(
        state.audits.find((row) => row.action === "mcp.store_refund_order")?.after,
      ).toMatchObject({ already_applied: true });
    },
  );

  it("returns the recorded result for a dry run or an unconfirmed replay without moving money", async () => {
    seed("refunded");
    const dry = await refund({ dry_run: true });
    expect(dry).toMatchObject({ ok: true, data: { already_applied: true, status: "refunded" } });
    expect(state.rpc).not.toHaveBeenCalled();
    expect(state.executeRefundOrder).not.toHaveBeenCalled();
    expect(state.audits).toHaveLength(0);
  });

  it("a fresh refund (no ledger row) still runs the pre-check and refuses when the ceiling refuses", async () => {
    seed(null);
    const result = await refund({ confirm: true });

    expect(state.rpc).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({ ok: false, code: "refund_refused" });
    expect(state.executeRefundOrder).not.toHaveBeenCalled();
  });

  it("a fresh refund that passes the pre-check reaches the provider path once", async () => {
    seed(null);
    state.rpc.mockResolvedValue({ data: { allowed: true }, error: null });
    // 025 S004: the apply must present the token the preview returned.
    const preview: any = await refund({ amount: 2000 });
    const result = await refund({ amount: 2000, confirm: true, confirm_token: preview.data.refund_token });

    expect(state.rpc).toHaveBeenCalledTimes(2);
    expect(state.executeRefundOrder).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({
      ok: true,
      data: { status: "refunded", already_applied: false },
    });
  });
});

describe("S004 — the refund token binds order, amount and idempotency key", () => {
  beforeEach(() => {
    seed(null);
    state.rpc.mockResolvedValue({ data: { allowed: true }, error: null });
  });

  it("preview returns a token and moves no money", async () => {
    const preview: any = await refund({ amount: 2000 });
    expect(preview.ok).toBe(true);
    expect(typeof preview.data.refund_token).toBe("string");
    expect(preview.data.refund_token.split(".")).toHaveLength(6);
    expect(preview.data.would_refund.refund_cents).toBe(2000);
    expect(state.executeRefundOrder).not.toHaveBeenCalled();
  });

  it("confirm without a token is refused and never reaches the provider", async () => {
    const r: any = await refund({ amount: 2000, confirm: true });
    expect(r.ok).toBe(false);
    expect(r.code).toBe("stale_preview");
    expect(state.executeRefundOrder).not.toHaveBeenCalled();
    expect(state.audits).toHaveLength(0);
  });

  it("a token minted for 2000 cannot execute a 5000 refund", async () => {
    const preview: any = await refund({ amount: 2000 });
    const r: any = await refund({ amount: 5000, confirm: true, confirm_token: preview.data.refund_token });
    expect(r.ok).toBe(false);
    expect(r.code).toBe("stale_preview");
    expect(state.executeRefundOrder).not.toHaveBeenCalled();
  });

  it("a token minted for one order cannot execute another order", async () => {
    const preview: any = await refund({ amount: 2000 });
    const { storeRefundOrder } = await import("@/lib/store-order-ops.server");
    const r: any = await storeRefundOrder(
      {} as never,
      {
        order_id: ORDER_B,
        amount: 2000,
        reason: "customer request",
        confirm: true,
        confirm_token: preview.data.refund_token,
      } as never,
    );
    expect(r.ok).toBe(false);
    expect(["stale_preview", "confirm_token_invalid"]).toContain(r.code);
    expect(state.executeRefundOrder).not.toHaveBeenCalled();
  });

  it("the same token cannot be spent twice", async () => {
    const preview: any = await refund({ amount: 2000 });
    await refund({ amount: 2000, confirm: true, confirm_token: preview.data.refund_token });
    expect(state.executeRefundOrder).toHaveBeenCalledTimes(1);

    const again: any = await refund({ amount: 2000, confirm: true, confirm_token: preview.data.refund_token });
    expect(again.ok).toBe(false);
    expect(again.code).toBe("confirm_token_used");
    expect(state.executeRefundOrder).toHaveBeenCalledTimes(1);
  });

  it("a replay with the same key still returns the recorded result without a token", async () => {
    seed("refunded");
    const r: any = await refund({ confirm: true });
    expect(r).toMatchObject({ ok: true, data: { already_applied: true, status: "refunded" } });
    expect(state.executeRefundOrder).not.toHaveBeenCalled();
  });
});
