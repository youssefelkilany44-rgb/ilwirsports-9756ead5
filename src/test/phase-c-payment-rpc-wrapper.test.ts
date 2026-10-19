// Phase C (R4) — what the refund-ledger wrapper does with each error. No database:
// a fake client records what the wrapper sends. phase-c-refund-ledger-rpc proves the
// RPC on the shipped SQL; this proves what the call sites get back from it, which is
// where a silent drop would hide. The last block pins the argument names to the
// migrations: PostgREST reports a name mismatch with the same "could not find the
// function" text as a missing function, so a mismatch would silently take the fallback.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  decidePaymentAtomic,
  isMissingRpc,
  recordLegacyLedgerRow,
  recordRefundLedgerRow,
  refundPaymentAtomic,
  type RefundLedgerRow,
} from "../lib/payment-rpc";

const ROW: RefundLedgerRow = {
  payment_id: "11111111-1111-4111-8111-111111111111",
  action: "manual_host_refund",
  note: "checked",
  actor_id: "22222222-2222-4222-8222-222222222222",
};
const MISSING_RPC = {
  code: "PGRST202",
  message:
    "Could not find the function public.record_payment_refund_event(_action, _amount_cents, _note, _payment_id) in the schema cache",
};
const REFUSED_INSERT = { message: 'new row violates row-level security policy for table "payment_refund_events"' };

function fakeClient(outcome: {
  rpcError?: { code?: string; message: string } | null;
  rpcData?: unknown;
  insertError?: { message: string } | null;
}) {
  const rpcCalls: Array<[string, Record<string, unknown>]> = [];
  const inserts: Array<[string, Record<string, unknown>]> = [];
  const supabase = {
    rpc: async (fn: string, args: Record<string, unknown>) => {
      rpcCalls.push([fn, args]);
      return { data: outcome.rpcData ?? null, error: outcome.rpcError ?? null };
    },
    from: (table: string) => ({
      insert: async (values: Record<string, unknown>) => {
        inserts.push([table, values]);
        return { error: outcome.insertError ?? null };
      },
    }),
  };
  return { supabase, rpcCalls, inserts };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("recordRefundLedgerRow — once the RPC is applied", () => {
  it("writes through the RPC with the four arguments the migration declares, and nothing else", async () => {
    const { supabase, rpcCalls, inserts } = fakeClient({});
    await expect(recordRefundLedgerRow(supabase, ROW)).resolves.toBeUndefined();
    expect(rpcCalls).toEqual([
      [
        "record_payment_refund_event",
        { _payment_id: ROW.payment_id, _action: "manual_host_refund", _note: "checked", _amount_cents: null },
      ],
    ]);
    expect(inserts).toEqual([]);
  });

  it("a real RPC failure (for example NOT_HOST) throws and never falls back to the direct insert", async () => {
    const { supabase, inserts } = fakeClient({ rpcError: { code: "42501", message: "NOT_HOST" } });
    await expect(recordRefundLedgerRow(supabase, ROW)).rejects.toThrow("NOT_HOST");
    expect(inserts).toEqual([]);
  });

  it("negative control: an error naming a different function is a real failure, not a missing RPC", async () => {
    const { supabase, inserts } = fakeClient({
      rpcError: {
        code: "PGRST202",
        message: "Could not find the function public.claim_receipt_ocr(_payment_id) in the schema cache",
      },
    });
    await expect(recordRefundLedgerRow(supabase, ROW)).rejects.toThrow(/claim_receipt_ocr/);
    expect(inserts).toEqual([]);
  });
});

describe("recordRefundLedgerRow — before the migration is applied", () => {
  it("missing RPC and a refused direct insert: resolves and logs, so decide and refund keep working", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const { supabase, inserts } = fakeClient({ rpcError: MISSING_RPC, insertError: REFUSED_INSERT });
    await expect(recordRefundLedgerRow(supabase, ROW)).resolves.toBeUndefined();
    expect(inserts.map(([table]) => table)).toEqual(["payment_refund_events"]);
    expect(warn).toHaveBeenCalled();
    expect(error).toHaveBeenCalledWith("[payment-rpc] legacy refund ledger insert refused", REFUSED_INSERT.message);
  });

  it("missing RPC, a refused direct insert and requireLedger: throws the refusal, as issueManualRefund always did", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { supabase } = fakeClient({ rpcError: MISSING_RPC, insertError: REFUSED_INSERT });
    await expect(recordRefundLedgerRow(supabase, ROW, { requireLedger: true })).rejects.toThrow(/row-level security/);
  });

  it("missing RPC and an accepted direct insert: resolves, with or without requireLedger", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { supabase, inserts } = fakeClient({ rpcError: MISSING_RPC, insertError: null });
    await expect(recordRefundLedgerRow(supabase, ROW, { requireLedger: true })).resolves.toBeUndefined();
    expect(inserts).toHaveLength(1);
  });
});

describe("isMissingRpc — recognises the name, not the code", () => {
  it("matches PostgREST's schema-cache text and Postgres's 42883 text for the named function", () => {
    expect(isMissingRpc(MISSING_RPC, "record_payment_refund_event")).toBe(true);
    expect(
      isMissingRpc(
        {
          code: "42883",
          message: "function public.record_receipt_ocr_result(uuid, timestamp with time zone, text) does not exist",
        },
        "record_receipt_ocr_result",
      ),
    ).toBe(true);
  });

  it("negative control: 42883 'operator does not exist' is a real error, not a missing RPC", () => {
    expect(
      isMissingRpc(
        { code: "42883", message: "operator does not exist: payment_review_status <> payment_status" },
        "claim_my_receipt_ocr",
      ),
    ).toBe(false);
  });
});

// The decision and settlement fallback (2026-10-20). The ledger RPC refuses these
// actions now, so the call sites write them with the direct insert and never call it.
describe("recordLegacyLedgerRow — the decision and settlement fallback never calls the ledger RPC", () => {
  const WRITE = { payment_id: ROW.payment_id, action: "approved" as const, note: "Looks good", actor_id: ROW.actor_id };

  it("writes the direct insert and does not call record_payment_refund_event", async () => {
    const { supabase, rpcCalls, inserts } = fakeClient({});
    await recordLegacyLedgerRow(supabase, WRITE);
    expect(rpcCalls).toEqual([]);
    expect(inserts).toEqual([
      [
        "payment_refund_events",
        { payment_id: ROW.payment_id, action: "approved", actor_id: ROW.actor_id, note: "Looks good", amount_cents: null },
      ],
    ]);
  });

  it("a refused direct insert is logged, not thrown, so the decision keeps working", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const { supabase } = fakeClient({ insertError: REFUSED_INSERT });
    await expect(recordLegacyLedgerRow(supabase, { ...WRITE, action: "refunded", amount_cents: 1200 })).resolves.toBeUndefined();
    expect(error).toHaveBeenCalledWith("[payment-rpc] legacy refund ledger insert refused", REFUSED_INSERT.message);
  });
});

// The host's atomic writes (20261019170000). The RPC returns the ledger row id when it
// writes, and NULL for a repeated decision. A missing function is the fallback (null);
// any other refusal throws.
describe("decidePaymentAtomic — the decision and its ledger row in one call", () => {
  const WRITE = { payment_id: ROW.payment_id, decision: "rejected" as const, reason: "Receipt not legible" };

  it("sends the three arguments the migration declares, and reports applied when a ledger row id comes back", async () => {
    const { supabase, rpcCalls } = fakeClient({ rpcData: "33333333-3333-4333-8333-333333333333" });
    await expect(decidePaymentAtomic(supabase, WRITE)).resolves.toEqual({ applied: true });
    expect(rpcCalls).toEqual([
      [
        "decide_payment_with_ledger",
        { _payment_id: ROW.payment_id, _decision: "rejected", _reason: "Receipt not legible" },
      ],
    ]);
  });

  it("a NULL result means the payment already carries this decision: applied false", async () => {
    const { supabase, rpcCalls, inserts } = fakeClient({ rpcData: null });
    await expect(decidePaymentAtomic(supabase, WRITE)).resolves.toEqual({ applied: false });
    expect(rpcCalls).toHaveLength(1);
    expect(inserts).toEqual([]);
  });

  it("the migration not applied yet (RPC missing): resolves null, so the caller runs its previous two-step write", async () => {
    const { supabase } = fakeClient({
      rpcError: {
        code: "PGRST202",
        message:
          "Could not find the function public.decide_payment_with_ledger(_decision, _payment_id, _reason) in the schema cache",
      },
    });
    await expect(decidePaymentAtomic(supabase, WRITE)).resolves.toBeNull();
  });

  it("a host refusal reads as the host's message, and the wrapper writes nothing itself", async () => {
    const { supabase, inserts } = fakeClient({ rpcError: { code: "42501", message: "NOT_HOST" } });
    await expect(decidePaymentAtomic(supabase, WRITE)).rejects.toThrow("Not the host");
    expect(inserts).toEqual([]);
  });

  it("negative control: a missing function with another name is a real failure, not the fallback", async () => {
    const { supabase } = fakeClient({
      rpcError: {
        code: "PGRST202",
        message: "Could not find the function public.record_refund_with_ledger(_amount_cents, _note, _payment_id) in the schema cache",
      },
    });
    await expect(decidePaymentAtomic(supabase, WRITE)).rejects.toThrow(/record_refund_with_ledger/);
  });
});

describe("refundPaymentAtomic — the settlement and its ledger row in one call", () => {
  const WRITE = { payment_id: ROW.payment_id, amount_cents: 1200, note: "Processed by bank transfer" };

  it("sends the three arguments the migration declares, and reports applied when a ledger row id comes back", async () => {
    const { supabase, rpcCalls } = fakeClient({ rpcData: "44444444-4444-4444-8444-444444444444" });
    await expect(refundPaymentAtomic(supabase, WRITE)).resolves.toEqual({ applied: true });
    expect(rpcCalls).toEqual([
      [
        "record_refund_with_ledger",
        { _payment_id: ROW.payment_id, _amount_cents: 1200, _note: "Processed by bank transfer" },
      ],
    ]);
  });

  it("the migration not applied yet (RPC missing): resolves null, so the caller runs its previous two-step write", async () => {
    const { supabase } = fakeClient({
      rpcError: {
        code: "PGRST202",
        message:
          "Could not find the function public.record_refund_with_ledger(_amount_cents, _note, _payment_id) in the schema cache",
      },
    });
    await expect(refundPaymentAtomic(supabase, WRITE)).resolves.toBeNull();
  });

  it("a host refusal throws the host's message", async () => {
    const { supabase } = fakeClient({ rpcError: { code: "42501", message: "NOT_HOST" } });
    await expect(refundPaymentAtomic(supabase, WRITE)).rejects.toThrow("Not the host");
  });

  it("negative control: a refused amount is a real failure, not the fallback", async () => {
    const { supabase } = fakeClient({ rpcError: { code: "22023", message: "INVALID_AMOUNT" } });
    await expect(refundPaymentAtomic(supabase, WRITE)).rejects.toThrow("INVALID_AMOUNT");
  });
});

// The client sends argument names. A mismatch reads as a missing function and would
// silently take the fallback, so the names are pinned to the migrations' signatures.
describe("the RPC argument names match the shipped migrations", () => {
  const migration = (file: string) => readFileSync(join(__dirname, "../../supabase/migrations", file), "utf8");
  const ledgerSql = migration("20261019150000_host_refund_ledger_rpc.sql");
  const ocrSql = migration("20261019140000_payer_receipt_ocr_rpcs.sql");
  const decisionSql = migration("20261019170000_atomic_payment_decision_rpcs.sql");
  const rpcSrc = readFileSync(join(__dirname, "../lib/payment-rpc.ts"), "utf8");
  const flowSrc = readFileSync(join(__dirname, "../lib/payments-flow.functions.ts"), "utf8");

  /** Parameter names of `CREATE OR REPLACE FUNCTION public.<fn>(...)`, sorted. */
  function sqlParams(sql: string, fn: string): string[] {
    const m = sql.match(
      new RegExp(`CREATE OR REPLACE FUNCTION public\\.${fn}\\(([\\s\\S]*?)\\)\\s*\\n(?:RETURNS|LANGUAGE)`),
    );
    if (!m) throw new Error(`no SQL signature for ${fn}`);
    return [...m[1].matchAll(/(_[a-z_]+)\s+[a-z]/g)].map((x) => x[1]).sort();
  }

  /** Keys of the object literal passed to `supabase.rpc("<fn>", {...})`, sorted. */
  function clientParams(src: string, fn: string): string[] {
    const m = src.match(new RegExp(`rpc\\("${fn}",\\s*\\{([\\s\\S]*?)\\}\\s*\\)`));
    if (!m) throw new Error(`no client call for ${fn}`);
    return [...m[1].matchAll(/(_[a-z_]+)\s*:/g)].map((x) => x[1]).sort();
  }

  it("record_payment_refund_event (payment-rpc.ts)", () => {
    expect(clientParams(rpcSrc, "record_payment_refund_event")).toEqual(
      sqlParams(ledgerSql, "record_payment_refund_event"),
    );
  });

  it("claim_my_receipt_ocr (payments-flow.functions.ts)", () => {
    expect(clientParams(flowSrc, "claim_my_receipt_ocr")).toEqual(sqlParams(ocrSql, "claim_my_receipt_ocr"));
  });

  it("record_receipt_ocr_result (payments-flow.functions.ts)", () => {
    expect(clientParams(flowSrc, "record_receipt_ocr_result")).toEqual(
      sqlParams(ocrSql, "record_receipt_ocr_result"),
    );
  });

  it("decide_payment_with_ledger (payment-rpc.ts)", () => {
    expect(clientParams(rpcSrc, "decide_payment_with_ledger")).toEqual(
      sqlParams(decisionSql, "decide_payment_with_ledger"),
    );
  });

  it("record_refund_with_ledger (payment-rpc.ts)", () => {
    expect(clientParams(rpcSrc, "record_refund_with_ledger")).toEqual(
      sqlParams(decisionSql, "record_refund_with_ledger"),
    );
  });
});
