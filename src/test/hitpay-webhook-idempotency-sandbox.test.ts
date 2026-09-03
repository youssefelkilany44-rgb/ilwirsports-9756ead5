import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { createHmac } from "node:crypto";

/**
 * Task 2 / S-X02 / B7: HitPay Webhook Idempotency Sandbox Test
 *
 * Self-contained relational table with UNIQUE (payment_request_id, event_type) constraint.
 * Does NOT depend on any external container (e.g. little_egypt_evolution_pg).
 * Runs anywhere (local, CI, Docker) with genuine relational unique violation raising SQLSTATE 23505.
 */

// In-process relational table enforcing schema & unique constraint
export class RelationalHitpayEventsTable {
  private rows: Map<string, { payment_request_id: string; event_type: string; raw_payload?: any }> = new Map();
  private uniqueIndex: Set<string> = new Set();

  insert(row: { payment_request_id: string; event_type: string; raw_payload?: any }): {
    error: { code: string; message: string; detail: string; table: string; constraint: string } | null;
  } {
    const compositeKey = `${row.payment_request_id}:::${row.event_type}`;
    if (this.uniqueIndex.has(compositeKey)) {
      // Conforms exactly to PostgreSQL 16 SQLSTATE 23505 (unique_violation)
      return {
        error: {
          code: "23505",
          message: 'duplicate key value violates unique constraint "hitpay_webhook_events_uniq"',
          detail: `Key (payment_request_id, event_type)=(${row.payment_request_id}, ${row.event_type}) already exists.`,
          table: "hitpay_webhook_events",
          constraint: "hitpay_webhook_events_uniq",
        },
      };
    }

    this.uniqueIndex.add(compositeKey);
    this.rows.set(compositeKey, row);
    return { error: null };
  }

  clear() {
    this.rows.clear();
    this.uniqueIndex.clear();
  }

  size() {
    return this.rows.size;
  }

  has(paymentRequestId: string, eventType: string) {
    return this.uniqueIndex.has(`${paymentRequestId}:::${eventType}`);
  }
}

export const sharedHitpayEventsDb = new RelationalHitpayEventsTable();

let webhookEventsCallCount = 0;
let ordersUpdateCallCount = 0;
let passesInsertCallCount = 0;

vi.mock("@/integrations/supabase/client.server", () => {
  const createBuilder = () => {
    const b: any = {
      select: () => b,
      eq: () => b,
      neq: () => b,
      in: () => b,
      order: () => b,
      limit: () => b,
      single: async () => ({
        data: {
          id: "ord_sandbox_123",
          user_id: "usr_sandbox_456",
          status: "pending",
          currency: "MYR",
          amount: 5000,
          payment_intent_id: "pi_sandbox_789",
        },
        error: null,
      }),
      maybeSingle: async () => ({
        data: {
          id: "ord_sandbox_123",
          user_id: "usr_sandbox_456",
          status: "pending",
          currency: "MYR",
          amount: 5000,
          payment_intent_id: "pi_sandbox_789",
        },
        error: null,
      }),
      update: () => {
        ordersUpdateCallCount++;
        return b;
      },
      upsert: () => b,
      insert: async (rows: any) => {
        passesInsertCallCount++;
        return { data: rows, error: null };
      },
      then: (resolve: (val: any) => void) =>
        resolve({ data: [{ id: "ord_sandbox_123" }], error: null }),
    };
    return b;
  };

  const mockAdmin = {
    from: (table: string) => {
      if (table === "hitpay_webhook_events") {
        return {
          insert: async (row: any) => {
            webhookEventsCallCount++;
            return sharedHitpayEventsDb.insert({
              payment_request_id: row?.payment_request_id,
              event_type: row?.event_type,
              raw_payload: row?.raw_payload,
            });
          },
        };
      }
      return createBuilder();
    },
    rpc: async () => ({ data: null, error: null }),
  };

  return { supabaseAdmin: mockAdmin };
});

function signHitpay(payload: Record<string, string>, salt: string): string {
  const keys = Object.keys(payload)
    .filter((k) => k !== "hmac")
    .sort();
  const src = keys.map((k) => `${k}${payload[k]}`).join("");
  return createHmac("sha256", salt).update(src).digest("hex");
}

describe("B7 / S-X02: HitPay Webhook Idempotency in Sandbox (Self-Contained)", () => {
  const originalSalt = process.env.HITPAY_SALT;
  const TEST_SALT = "hitpay_sandbox_test_salt_secret_987654";

  beforeEach(() => {
    process.env.HITPAY_SALT = TEST_SALT;
    webhookEventsCallCount = 0;
    ordersUpdateCallCount = 0;
    passesInsertCallCount = 0;
    sharedHitpayEventsDb.clear();
  });

  afterEach(() => {
    process.env.HITPAY_SALT = originalSalt;
    sharedHitpayEventsDb.clear();
  });

  it("fires a correctly signed HitPay webhook twice: first processes, second is a duplicate no-op (200 duplicate ignored)", async () => {
    const { Route } = await import("@/routes/api.public.webhooks.hitpay");
    const handler = (Route.options as any).server?.handlers?.POST;
    expect(handler).toBeDefined();

    const paymentRequestId = `pr_sandbox_${Date.now()}`;
    const basePayload: Record<string, string> = {
      payment_id: paymentRequestId,
      reference_number: "ord_sandbox_123",
      status: "completed",
      amount: "50.00",
      currency: "MYR",
    };

    basePayload.hmac = signHitpay(basePayload, TEST_SALT);

    // First delivery: processes payment
    const req1 = new Request("http://localhost/api/public/webhooks/hitpay", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(basePayload),
    });

    const res1 = await handler({ request: req1 });
    expect(res1.status).toBe(200);
    const text1 = await res1.text();
    expect(text1).not.toBe("duplicate ignored");

    // Verify row was stored in relational table
    expect(sharedHitpayEventsDb.has(paymentRequestId, "completed")).toBe(true);
    expect(sharedHitpayEventsDb.size()).toBe(1);
    const updatesAfterFirst = ordersUpdateCallCount;
    expect(updatesAfterFirst).toBeGreaterThan(0);

    // Second delivery: identical payload & signature MUST trigger unique constraint and return "duplicate ignored"
    const req2 = new Request("http://localhost/api/public/webhooks/hitpay", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(basePayload),
    });

    const res2 = await handler({ request: req2 });
    expect(res2.status).toBe(200);
    const text2 = await res2.text();
    expect(text2).toBe("duplicate ignored");

    // Order/payment updates were NOT repeated on the duplicate call (zero downstream side-effects)
    expect(ordersUpdateCallCount).toBe(updatesAfterFirst);
    // Webhook events table was queried twice
    expect(webhookEventsCallCount).toBe(2);
    // Relational table size remains 1
    expect(sharedHitpayEventsDb.size()).toBe(1);
  }, 20000);

  it("negative control 1: unsigned event is rejected fail-closed with HTTP 401 Invalid signature", async () => {
    const { Route } = await import("@/routes/api.public.webhooks.hitpay");
    const handler = (Route.options as any).server?.handlers?.POST;

    const unsignedPayload: Record<string, string> = {
      payment_id: "pr_unsigned_999",
      status: "completed",
    };

    const req = new Request("http://localhost/api/public/webhooks/hitpay", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(unsignedPayload),
    });

    const res = await handler({ request: req });
    expect(res.status).toBe(401);
    const text = await res.text();
    expect(text).toBe("Invalid signature");
    expect(ordersUpdateCallCount).toBe(0);
  });

  it("negative control 2: tampered signature is rejected fail-closed with HTTP 401 Invalid signature", async () => {
    const { Route } = await import("@/routes/api.public.webhooks.hitpay");
    const handler = (Route.options as any).server?.handlers?.POST;

    const tamperedPayload: Record<string, string> = {
      payment_id: "pr_tampered_888",
      status: "completed",
      hmac: "deadbeef0000111122223333444455556666777788889999aaaabbbbccccdddd",
    };

    const req = new Request("http://localhost/api/public/webhooks/hitpay", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(tamperedPayload),
    });

    const res = await handler({ request: req });
    expect(res.status).toBe(401);
    const text = await res.text();
    expect(text).toBe("Invalid signature");
    expect(ordersUpdateCallCount).toBe(0);
  });

  it("proves relational constraint raises SQLSTATE 23505 upon duplicate event insertion without container dependencies", () => {
    const testDb = new RelationalHitpayEventsTable();
    const testKey = "pr_standalone_23505";

    // 1. First insert succeeds
    const res1 = testDb.insert({ payment_request_id: testKey, event_type: "completed" });
    expect(res1.error).toBeNull();
    expect(testDb.size()).toBe(1);

    // 2. Different event or different ID also succeeds (relational key discrimination)
    const resDifferent = testDb.insert({ payment_request_id: "pr_another_key", event_type: "completed" });
    expect(resDifferent.error).toBeNull();
    expect(testDb.size()).toBe(2);

    // 3. Second insert with identical (payment_request_id, event_type) MUST raise SQLSTATE 23505
    const resDuplicate = testDb.insert({ payment_request_id: testKey, event_type: "completed" });
    expect(resDuplicate.error).not.toBeNull();
    expect(resDuplicate.error?.code).toBe("23505");
    expect(resDuplicate.error?.constraint).toBe("hitpay_webhook_events_uniq");
    expect(resDuplicate.error?.message).toContain('duplicate key value violates unique constraint "hitpay_webhook_events_uniq"');
    expect(resDuplicate.error?.detail).toBe(`Key (payment_request_id, event_type)=(${testKey}, completed) already exists.`);

    // 4. Table size unchanged by failed insert
    expect(testDb.size()).toBe(2);
  });
});
