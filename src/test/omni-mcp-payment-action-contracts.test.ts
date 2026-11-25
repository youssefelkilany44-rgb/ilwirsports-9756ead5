// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ToolContext } from "@lovable.dev/mcp-js";
import action from "@/lib/mcp/tools/admin-payments-action";
import { issueConfirmToken, verifyConfirmToken } from "@/lib/mcp/tools/_confirm-token";
import {
  paymentActionErrorSchema,
  paymentActionSuccessSchema,
  type PaymentActionInput,
} from "@/lib/mcp/payment-action-contracts.server";

const services = vi.hoisted(() => ({
  guard: vi.fn(),
  matches: vi.fn(),
  db: vi.fn(),
  approve: vi.fn(),
  recovery: vi.fn(),
  audit: vi.fn(),
}));
vi.mock("@/lib/mcp/tools/_admin", () => ({
  requireAdmin: services.guard,
  supabaseServiceRole: services.db,
}));
vi.mock("@/lib/mcp/tools/_admin-pulse", () => ({ requestMatchesStaffContext: services.matches }));
vi.mock("@/lib/mcp/tools/_admin-audit", () => ({ logAdminMutation: services.audit }));
vi.mock("@/lib/admin.functions", () => ({ approveManualPayment: services.approve }));
vi.mock("@/lib/order-recovery.server", () => ({
  retryCompetitionFulfilmentForAdmin: services.recovery,
}));
// Keep the real exported assertManualPaymentApproval predicate; its business
// dependencies are never invoked in this adapter test.
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {} }));
vi.mock("@/lib/staff-guard.server", () => ({ assertStaff: vi.fn() }));
vi.mock("@/lib/notify-best-effort", () => ({ notifyCustomerBestEffort: vi.fn() }));
vi.mock("@/lib/restock-reconciliation.server", () => ({ restockOrderItemsOrThrow: vi.fn() }));
vi.mock("@/lib/admin-order-paid.server", () => ({
  finishManualPaymentApproval: vi.fn(),
  markOrderPaidWithFallback: vi.fn(),
}));

type Row = Record<string, unknown>;
type QueryResult = { data?: unknown; error: unknown };
interface Query {
  select(columns: string): Query;
  eq(column: string, value: unknown): Query;
  maybeSingle(): Promise<QueryResult>;
  insert(row: Row): Promise<QueryResult>;
}
const ADMIN = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
const OTHER_ADMIN = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2";
const PAYER = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1";
const OTHER_PAYER = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2";
const PAYMENT = "cccccccc-cccc-4ccc-8ccc-ccccccccccc1";
const ORDER = "dddddddd-dddd-4ddd-8ddd-ddddddddddd1";
const PRIVATE = "PRIVATE_PROVIDER_OR_DATABASE_DETAIL";
let tables: Record<string, Row[]>;
let nonces: Set<string>;
let nonceWrites: Row[];
let invoked: boolean;
let receipt: unknown;
let failRead: string | null;
let failAfterRead: string | null;
let nonceError: unknown;
let applyPayment: boolean;
let applyOrder: boolean;
let afterEffect: (() => void) | undefined;
let reads: string[];

function query(table: string): Query {
  let selected: string[] = [];
  const filters: Array<(row: Row) => boolean> = [];
  const builder: Query = {
    select: (columns) => ((selected = columns.split(",").map((column) => column.trim())), builder),
    eq: (column, value) => (filters.push((row) => row[column] === value), builder),
    maybeSingle: async () => {
      reads.push(table);
      if (table === failRead || (invoked && table === failAfterRead))
        return { data: null, error: { message: PRIVATE } };
      const row = (tables[table] ?? []).find((value) => filters.every((filter) => filter(value)));
      return {
        data: row ? Object.fromEntries(selected.map((column) => [column, row[column]])) : null,
        error: null,
      };
    },
    insert: async (row) => {
      if (table !== "mcp_confirm_token_uses") throw new Error("Unexpected database mutation");
      nonceWrites.push(row);
      if (nonceError) return { error: nonceError };
      const nonce = String(row.nonce);
      if (nonces.has(nonce)) return { error: { code: "23505" } };
      nonces.add(nonce);
      return { error: null };
    },
  };
  return builder;
}
const db = { from: vi.fn((table: string) => query(table)) };
function context(userId = ADMIN): ToolContext {
  return {
    isAuthenticated: () => true,
    getUserId: () => userId,
    getToken: () => "synthetic-caller-token",
  } as unknown as ToolContext;
}
const call = (input: Partial<PaymentActionInput> = {}, ctx = context()) =>
  action.handler(
    {
      action: "approve_manual",
      reason: "Owner reviewed the receipt",
      payment_id: PAYMENT,
      payout_id: undefined,
      payout_status: undefined,
      payout_reference: undefined,
      failure_reason: undefined,
      order_id: undefined,
      webhook_status: undefined,
      notes: undefined,
      confirm_token: undefined,
      trace_id: undefined,
      ...input,
    },
    ctx,
  );
function structured(result: unknown): Record<string, unknown> {
  return (result as { structuredContent: Record<string, unknown> }).structuredContent;
}
function preview(result: unknown) {
  const value = paymentActionSuccessSchema.parse(structured(result).payment_action);
  if (!("mode" in value) || value.mode !== "preview") throw new Error("Expected approval preview");
  return value;
}
function error(result: unknown, code: string, outcome = "not_attempted") {
  expect(result).toMatchObject({ isError: true });
  const value = paymentActionErrorSchema.parse(structured(result).error);
  expect(value).toMatchObject({ code, outcome });
  expect(Object.keys(structured(result))).toEqual(["error"]);
  expect(JSON.stringify(result)).not.toContain(PRIVATE);
  return value;
}
function canonicalRecoveryToken() {
  return issueConfirmToken({
    actorId: ADMIN,
    tool: "retryOrderCompetitionFulfilment",
    target: ORDER,
    fingerprint: "a".repeat(64),
  });
}
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv(
    "SUPABASE_SERVICE_ROLE_KEY",
    "synthetic-unit-test-signing-key-never-a-real-credential",
  );
  services.guard.mockResolvedValue({ ok: true, userId: ADMIN });
  services.matches.mockReturnValue(true);
  services.db.mockReturnValue(db);
  services.audit.mockResolvedValue(undefined);
  tables = {
    payments: [
      {
        id: PAYMENT,
        order_id: ORDER,
        amount_cents: 5000,
        currency: "MYR",
        status: "pending_review",
        user_id: PAYER,
        provider: "duitnow",
        provider_ref: "synthetic-receipt-object",
      },
    ],
    orders: [
      { id: ORDER, total_cents: 5000, currency: "MYR", status: "pending_review", user_id: PAYER },
    ],
    profiles: [{ id: PAYER, display_name: "Test Payer", email: PRIVATE, phone: PRIVATE }],
  };
  nonces = new Set();
  nonceWrites = [];
  reads = [];
  invoked = false;
  receipt = { ok: true };
  failRead = null;
  failAfterRead = null;
  nonceError = null;
  applyPayment = true;
  applyOrder = true;
  afterEffect = undefined;
  services.approve.mockImplementation(async ({ data }: { data: { payment_id: string } }) => {
    expect(data).toEqual({ payment_id: PAYMENT });
    expect(nonceWrites.length).toBeGreaterThan(0);
    expect(nonces.has(String(nonceWrites.at(-1)?.nonce))).toBe(true);
    invoked = true;
    if (applyPayment) tables.payments[0].status = "succeeded";
    if (applyOrder) tables.orders[0].status = "paid";
    afterEffect?.();
    return receipt;
  });
  services.recovery.mockResolvedValue({
    phase: "preview",
    order_id: ORDER,
    confirm_token: canonicalRecoveryToken(),
    summary: {
      eligible: true,
      reason: "Paid competition entry can be fulfilled.",
      status: "paid",
      binding_kind: "flex_entry",
    },
  });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe("payment action adapter and real confirmation boundary", () => {
  it.each(["reject_manual", "mark_payout", "retry_webhook"] as const)(
    "refuses unavailable %s before preview, redemption or service access",
    async (selected) => {
      for (const confirm_token of [undefined, "a-previous-confirmation-token"]) {
        error(
          await call({
            action: selected,
            order_id: ORDER,
            payout_id: ORDER,
            payout_reference: "synthetic-reference",
            confirm_token,
          }),
          "action_unavailable",
        );
      }
      expect(services.db).not.toHaveBeenCalled();
      expect(nonceWrites).toEqual([]);
      expect(services.approve).not.toHaveBeenCalled();
      expect(services.recovery).not.toHaveBeenCalled();
    },
  );
  it("keeps request identity and admin authority before privileged reads", async () => {
    services.matches.mockReturnValue(false);
    error(await call(), "auth_context_mismatch");
    expect(services.guard).not.toHaveBeenCalled();
    services.matches.mockReturnValue(true);
    services.guard.mockResolvedValue({ ok: false, code: "forbidden", error: PRIVATE });
    error(await call(), "forbidden");
    expect(services.db).not.toHaveBeenCalled();
  });
  it("rejects invalid action data before any confirmation consumption", async () => {
    error(
      await call({ payment_id: undefined, confirm_token: "old-confirmation-token" }),
      "invalid_input",
    );
    error(
      await call({ action: "retry_fulfilment", order_id: ORDER, confirm_token: "short" }),
      "invalid_input",
    );
    expect(nonceWrites).toEqual([]);
    expect(services.approve).not.toHaveBeenCalled();
    expect(services.recovery).not.toHaveBeenCalled();
  });
  it("issues a precise masked preview and verifies both bound records after confirmation", async () => {
    const shown = preview(await call());
    expect(shown.preview.record).toMatchObject({
      payment_id: PAYMENT,
      order_id: ORDER,
      amount_cents: 5000,
      currency: "MYR",
      payer: "T•••",
    });
    expect(JSON.stringify(shown)).not.toContain("Test Payer");
    expect(JSON.stringify(shown)).not.toContain("synthetic-receipt-object");
    expect(nonceWrites).toEqual([]);
    const result = await call({ confirm_token: shown.confirm_token });
    expect(paymentActionSuccessSchema.parse(structured(result).payment_action)).toMatchObject({
      ok: true,
      mode: "confirmed",
      audit_failed: false,
      result: {
        ok: true,
        payment_status: "succeeded",
        order_status: "paid",
        amount_cents: 5000,
        provider: "duitnow",
        bank_transfer_performed: false,
      },
    });
    expect(services.approve).toHaveBeenCalledTimes(1);
    expect(services.audit).toHaveBeenCalledTimes(1);
    expect(reads.filter((table) => table === "orders")).toHaveLength(3);
  });
  it("keeps payer display-name changes outside the financial fingerprint", async () => {
    const shown = preview(await call());
    tables.profiles[0].display_name = "Renamed Payer";
    expect(
      paymentActionSuccessSchema.parse(
        structured(await call({ confirm_token: shown.confirm_token })).payment_action,
      ),
    ).toMatchObject({ mode: "confirmed" });
  });
  it.each(["amount", "currency", "receipt", "state", "reason", "notes"])(
    "refuses changed %s evidence without spending confirmation",
    async (changed) => {
      const shown = preview(await call());
      const input: Partial<PaymentActionInput> = { confirm_token: shown.confirm_token };
      if (changed === "amount") {
        tables.payments[0].amount_cents = 6000;
        tables.orders[0].total_cents = 6000;
      }
      if (changed === "currency") {
        tables.payments[0].currency = "SGD";
        tables.orders[0].currency = "SGD";
      }
      if (changed === "receipt") tables.payments[0].provider_ref = "different-synthetic-receipt";
      if (changed === "state") {
        tables.payments[0].status = "succeeded";
        tables.orders[0].status = "paid";
      }
      if (changed === "reason") input.reason = "A different approval reason";
      if (changed === "notes") input.notes = "Different notes";
      error(await call(input), "confirm_token_stale");
      expect(nonceWrites).toEqual([]);
      expect(services.approve).not.toHaveBeenCalled();
    },
  );
  it("binds confirmation to the verified admin", async () => {
    const shown = preview(await call());
    services.guard.mockResolvedValue({ ok: true, userId: OTHER_ADMIN });
    error(
      await call({ confirm_token: shown.confirm_token }, context(OTHER_ADMIN)),
      "confirm_token_invalid",
    );
    expect(nonceWrites).toEqual([]);
    expect(services.approve).not.toHaveBeenCalled();
  });
  it("rejects expiry and consumes a valid reconciliation token only once", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-25T00:00:00Z"));
    const shown = preview(await call());
    vi.setSystemTime(new Date("2026-11-25T00:16:00Z"));
    error(await call({ confirm_token: shown.confirm_token }), "confirm_token_expired");
    expect(nonceWrites).toEqual([]);
    tables.payments[0].status = "succeeded";
    tables.orders[0].status = "paid";
    const fresh = preview(await call());
    await call({ confirm_token: fresh.confirm_token });
    error(await call({ confirm_token: fresh.confirm_token }), "confirm_token_used");
    expect(services.approve).toHaveBeenCalledTimes(1);
  });
  it("refuses unavailable nonce storage before the payment service", async () => {
    const shown = preview(await call());
    nonceError = { code: "08006", message: PRIVATE };
    error(await call({ confirm_token: shown.confirm_token }), "confirm_token_unavailable");
    expect(services.approve).not.toHaveBeenCalled();
  });
});

describe("approval evidence and truthful mutation receipts", () => {
  it.each([
    ["payer identity", "payments", "user_id", OTHER_PAYER],
    ["amount mismatch", "orders", "total_cents", 4999],
    ["currency mismatch", "orders", "currency", "SGD"],
    ["zero amount", "payments", "amount_cents", 0],
    ["provider payment", "payments", "provider", "hitpay"],
    ["missing receipt", "payments", "provider_ref", null],
    ["failed payment", "payments", "status", "failed"],
    ["refunded payment", "payments", "status", "refunded"],
    ["closed order", "orders", "status", "cancelled"],
  ] as const)(
    "rejects %s before token issue or action invocation",
    async (_label, table, key, value) => {
      tables[table][0][key] = value;
      error(await call(), "payment_not_eligible");
      expect(nonceWrites).toEqual([]);
      expect(services.approve).not.toHaveBeenCalled();
    },
  );
  it("preserves both-null guest ownership while refusing a one-sided identity", async () => {
    tables.payments[0].user_id = null;
    tables.orders[0].user_id = null;
    expect(preview(await call()).preview.record.payer).toBeNull();
    tables.orders[0].user_id = PAYER;
    error(await call(), "payment_not_eligible");
  });
  it.each([
    undefined,
    null,
    false,
    {},
    [],
    { ok: false },
    { ok: "true" },
    { ok: 1 },
    { ok: true, partial: true },
  ])(
    "rejects malformed service receipt %j after invocation without claiming rollback",
    async (malformed) => {
      const shown = preview(await call());
      receipt = malformed;
      const unavailable = error(
        await call({ confirm_token: shown.confirm_token }),
        "payment_action_unverified",
        "unverified",
      );
      expect(unavailable.trace_id).toBeTruthy();
      expect(tables.payments[0].status).toBe("succeeded");
      expect(services.approve).toHaveBeenCalledTimes(1);
      expect(services.audit).not.toHaveBeenCalled();
    },
  );
  it.each(["payment", "order", "read", "amount"])(
    "does not certify a partial or changed %s result",
    async (broken) => {
      const shown = preview(await call());
      if (broken === "payment") applyPayment = false;
      if (broken === "order") applyOrder = false;
      if (broken === "read") failAfterRead = "orders";
      if (broken === "amount")
        afterEffect = () => {
          tables.payments[0].amount_cents = 6000;
          tables.orders[0].total_cents = 6000;
        };
      error(
        await call({ confirm_token: shown.confirm_token }),
        "payment_action_unverified",
        "unverified",
      );
      expect(services.approve).toHaveBeenCalledTimes(1);
    },
  );
  it("sanitizes a thrown post-invocation failure and preserves a successful audit warning", async () => {
    const shown = preview(await call());
    services.approve.mockRejectedValueOnce(new Error(PRIVATE));
    error(
      await call({ confirm_token: shown.confirm_token }),
      "payment_action_unverified",
      "unverified",
    );
    const fresh = preview(await call());
    services.audit.mockRejectedValueOnce(new Error(PRIVATE));
    const result = await call({ confirm_token: fresh.confirm_token });
    expect(paymentActionSuccessSchema.parse(structured(result).payment_action)).toMatchObject({
      mode: "confirmed",
      audit_failed: true,
    });
    expect(JSON.stringify(result)).not.toContain(PRIVATE);
  });
  it("does not turn a failed preview read into an executable confirmation", async () => {
    failRead = "payments";
    error(await call(), "read_failed");
    expect(nonceWrites).toEqual([]);
    expect(services.approve).not.toHaveBeenCalled();
  });
});

describe("canonical competition recovery delegation", () => {
  it("keeps the recovery token namespace and never redeems an adapter token", async () => {
    const result = await call({ action: "retry_fulfilment", order_id: ORDER });
    const payload = paymentActionSuccessSchema.parse(structured(result).payment_action);
    if (!("recovery" in payload) || payload.recovery.phase !== "preview")
      throw new Error("Expected recovery preview");
    const token = payload.recovery.confirm_token!;
    expect(
      verifyConfirmToken({
        token,
        actorId: ADMIN,
        tool: "retryOrderCompetitionFulfilment",
        target: ORDER,
        fingerprint: "a".repeat(64),
      }).ok,
    ).toBe(true);
    expect(
      verifyConfirmToken({
        token,
        actorId: ADMIN,
        tool: "admin_payments_action",
        target: ORDER,
        fingerprint: "a".repeat(64),
      }).ok,
    ).toBe(false);
    expect(services.db).not.toHaveBeenCalled();
    expect(nonceWrites).toEqual([]);
  });
  it.each([
    [true, false],
    [false, true],
  ])("preserves the exact atomic receipt fulfilled=%s skipped=%s", async (fulfilled, skipped) => {
    services.recovery.mockResolvedValue({
      phase: "completed",
      order_id: ORDER,
      fulfilled,
      skipped,
    });
    const confirm_token = canonicalRecoveryToken();
    const result = await call({ action: "retry_fulfilment", order_id: ORDER, confirm_token });
    expect(paymentActionSuccessSchema.parse(structured(result).payment_action)).toMatchObject({
      recovery: { phase: "completed", fulfilled, skipped },
    });
    expect(services.recovery).toHaveBeenCalledWith(
      { order_id: ORDER, reason: "Owner reviewed the receipt", confirm_token },
      ADMIN,
    );
    expect(nonceWrites).toEqual([]);
  });
  it.each([
    { fulfilled: true, skipped: true },
    { fulfilled: false, skipped: false },
    { fulfilled: "true", skipped: false },
    {},
  ])("rejects incoherent post-call recovery evidence %j", async (flags) => {
    services.recovery.mockResolvedValue({ phase: "completed", order_id: ORDER, ...flags });
    error(
      await call({
        action: "retry_fulfilment",
        order_id: ORDER,
        confirm_token: canonicalRecoveryToken(),
      }),
      "payment_action_unverified",
      "unverified",
    );
  });
  it("sanitizes a canonical recovery exception without a completed result", async () => {
    services.recovery.mockRejectedValue(new Error(PRIVATE));
    error(
      await call({
        action: "retry_fulfilment",
        order_id: ORDER,
        confirm_token: canonicalRecoveryToken(),
      }),
      "payment_action_unverified",
      "unverified",
    );
  });
});
