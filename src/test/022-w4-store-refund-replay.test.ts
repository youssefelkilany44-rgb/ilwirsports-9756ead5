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
  state.sb = {
    from: (table: string) => builder(table),
    // The ceiling refuses an order that is already fully refunded, exactly as the database does.
    rpc: state.rpc,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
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
    const result = await refund({ confirm: true });

    expect(state.rpc).toHaveBeenCalledTimes(1);
    expect(state.executeRefundOrder).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({
      ok: true,
      data: { status: "refunded", already_applied: false },
    });
  });
});
