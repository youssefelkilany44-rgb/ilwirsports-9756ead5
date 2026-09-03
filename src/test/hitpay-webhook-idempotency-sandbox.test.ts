import { createHmac } from "node:crypto";
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";

let webhookEventsCallCount = 0;

vi.mock("@/lib/notify-admins.server", () => ({
  notifyAdmins: vi.fn().mockResolvedValue({ delivered: true }),
}));

vi.mock("@/lib/notify.server", () => ({
  notifyUsers: vi.fn().mockResolvedValue({ enqueued: 1 }),
}));

vi.mock("@/lib/store-events.server", () => ({
  recordStoreEvent: vi.fn().mockResolvedValue({ id: "evt_123" }),
}));

vi.mock("@/lib/guest-account.server", () => ({
  handleGuestOrderPaid: vi.fn().mockResolvedValue({ ok: true }),
  sendMemberOrderReceipt: vi.fn().mockResolvedValue({ ok: true }),
}));


vi.mock("@/integrations/supabase/client.server", () => {
  const createBuilder = (): any => {
    const b: any = {
      eq: () => b,
      order: () => b,
      limit: () => b,
      select: () => b,
      update: () => b,
      delete: () => b,
      upsert: () => b,
      insert: async () => ({ error: null }),
      maybeSingle: async () => ({
        data: {
          id: "550e8400-e29b-41d4-a716-446655440000",
          user_id: "usr_123",
          status: "pending",
          total_cents: 4500,
          currency: "MYR",
        },
        error: null,
      }),
      single: async () => ({
        data: {
          id: "550e8400-e29b-41d4-a716-446655440000",
          user_id: "usr_123",
          status: "pending",
        },
        error: null,
      }),
    };
    return b;
  };

  const insertIntoRealPostgres = (paymentRequestId: string, eventType: string): { error: { code?: string; message?: string } | null } => {
    try {
      const { execFileSync } = require("node:child_process");
      execFileSync(
        "docker",
        [
          "exec",
          "little_egypt_evolution_pg",
          "psql",
          "-U",
          "evolution",
          "-d",
          "evolution_db",
          "-c",
          `INSERT INTO public.hitpay_webhook_events (payment_request_id, event_type) VALUES ('${paymentRequestId}', '${eventType}');`,
        ],
        { stdio: "pipe" },
      );
      return { error: null };
    } catch (err: any) {
      const stderr = err.stderr ? err.stderr.toString("utf8") : err.message;
      if (stderr.includes("duplicate key value violates unique constraint") || stderr.includes("23505")) {
        return {
          error: {
            code: "23505",
            message: stderr.trim(),
          },
        };
      }
      return { error: { code: "UNKNOWN", message: stderr.trim() } };
    }
  };

  const mockAdmin = {
    from: (table: string) => {
      if (table === "hitpay_webhook_events") {
        return {
          insert: async (row: any) => {
            webhookEventsCallCount++;
            return insertIntoRealPostgres(row?.payment_request_id, row?.event_type);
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

describe("B7 / S-X02: HitPay Webhook Idempotency in Sandbox", () => {
  const originalSalt = process.env.HITPAY_SALT;
  const TEST_SALT = "hitpay_sandbox_test_salt_secret_987654";

  const cleanPostgres = () => {
    try {
      const { execFileSync } = require("node:child_process");
      execFileSync("docker", [
        "exec",
        "little_egypt_evolution_pg",
        "psql",
        "-U",
        "evolution",
        "-d",
        "evolution_db",
        "-c",
        "DELETE FROM public.hitpay_webhook_events WHERE payment_request_id LIKE 'pr_sandbox_%';",
      ], { stdio: "pipe" });
    } catch {}
  };

  beforeEach(() => {
    cleanPostgres();
    process.env.HITPAY_SALT = TEST_SALT;
    webhookEventsCallCount = 0;
  });

  afterEach(() => {
    cleanPostgres();
    process.env.HITPAY_SALT = originalSalt;
  });


  it("fires a correctly signed HitPay webhook twice: first processes, second is a duplicate no-op (200 duplicate ignored)", async () => {
    const { Route } = await import("@/routes/api.public.webhooks.hitpay");
    const handler = (Route.options as any).server?.handlers?.POST;
    expect(handler).toBeDefined();

    const orderId = "550e8400-e29b-41d4-a716-446655440000";
    const paymentId = "pr_sandbox_test_hitpay_idempotent_01";

    const basePayload: Record<string, string> = {
      payment_id: paymentId,
      payment_request_id: paymentId,
      reference_number: orderId,
      status: "completed",
      amount: "45.00",
      currency: "MYR",
    };

    // 1. Sign payload with server salt
    basePayload.hmac = signHitpay(basePayload, TEST_SALT);

    // 2. Fire First Delivery (Original event)
    const req1 = new Request("http://localhost/api/public/webhooks/hitpay", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(basePayload),
    });

    const res1 = await handler({ request: req1 });
    expect(res1.status).toBe(200);
    const text1 = await res1.text();
    // First call must NOT be duplicate ignored
    expect(text1).not.toBe("duplicate ignored");
    expect(webhookEventsCallCount).toBe(1);

    // 3. Fire Second Delivery (Duplicate event on same dedupeKey)
    const req2 = new Request("http://localhost/api/public/webhooks/hitpay", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(basePayload),
    });

    const res2 = await handler({ request: req2 });
    expect(res2.status).toBe(200);
    const text2 = await res2.text();
    // Second call MUST return "duplicate ignored" short-circuit
    expect(text2).toBe("duplicate ignored");
    expect(webhookEventsCallCount).toBe(2);
  });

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
  });

  it("proves PostgreSQL raises real SQLSTATE 23505 upon duplicate event insertion", () => {
    const { execFileSync } = require("node:child_process");
    const testKey = "pr_sandbox_pg_direct_23505";

    // First insert succeeds
    const res1 = execFileSync(
      "docker",
      [
        "exec",
        "little_egypt_evolution_pg",
        "psql",
        "-U",
        "evolution",
        "-d",
        "evolution_db",
        "-c",
        `INSERT INTO public.hitpay_webhook_events (payment_request_id, event_type) VALUES ('${testKey}', 'completed');`,
      ],
      { encoding: "utf8" },
    );
    expect(res1).toContain("INSERT 0 1");

    // Second insert with identical key MUST fail from PostgreSQL with unique constraint error
    let thrownError: any = null;
    try {
      execFileSync(
        "docker",
        [
          "exec",
          "little_egypt_evolution_pg",
          "psql",
          "-U",
          "evolution",
          "-d",
          "evolution_db",
          "-c",
          `INSERT INTO public.hitpay_webhook_events (payment_request_id, event_type) VALUES ('${testKey}', 'completed');`,
        ],
        { stdio: "pipe" },
      );
    } catch (err: any) {
      thrownError = err;
    }

    expect(thrownError).not.toBeNull();
    const stderr = thrownError.stderr ? thrownError.stderr.toString("utf8") : "";
    expect(stderr).toContain('ERROR:  duplicate key value violates unique constraint "hitpay_webhook_events_uniq"');
    expect(stderr).toContain(`Key (payment_request_id, event_type)=(${testKey}, completed) already exists.`);
  });
});

