/**
 * Webhook idempotency: first event activates, identical second event is a
 * no-op. The dedupe gate uses the UNIQUE(payment_request_id, event_type)
 * constraint on hitpay_webhook_events (Postgres SQLSTATE 23505).
 */
import { describe, it, expect, vi } from "vitest";
import { recordHitpayWebhookEvent } from "@/lib/hitpay-idempotency.server";

function makeAdmin(behaviour: Array<{ error: { code?: string; message?: string } | null }>) {
  const calls: Array<Record<string, unknown>> = [];
  let i = 0;
  const admin = {
    from: (_table: string) => ({
      insert: async (row: Record<string, unknown>) => {
        calls.push(row);
        return behaviour[i++] ?? { error: null };
      },
    }),
  };
  return { admin, calls };
}

describe("recordHitpayWebhookEvent — idempotency", () => {
  it("first event is recorded (not a duplicate)", async () => {
    const { admin, calls } = makeAdmin([{ error: null }]);
    const res = await recordHitpayWebhookEvent(admin, {
      paymentRequestId: "pr_123",
      eventType: "completed",
      payload: { hello: "world" },
    });
    expect(res.duplicate).toBe(false);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({
      payment_request_id: "pr_123",
      event_type: "completed",
    });
  });

  it("identical second event short-circuits as duplicate (SQLSTATE 23505)", async () => {
    const { admin } = makeAdmin([
      { error: null },
      { error: { code: "23505", message: "duplicate key value violates unique constraint" } },
    ]);
    const first = await recordHitpayWebhookEvent(admin, {
      paymentRequestId: "pr_dup",
      eventType: "completed",
      payload: {},
    });
    const second = await recordHitpayWebhookEvent(admin, {
      paymentRequestId: "pr_dup",
      eventType: "completed",
      payload: {},
    });
    expect(first.duplicate).toBe(false);
    expect(second.duplicate).toBe(true);
  });

  it("other DB errors fail closed instead of masquerading as a first event", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { admin } = makeAdmin([{ error: { code: "08006", message: "connection lost" } }]);
    try {
      await expect(recordHitpayWebhookEvent(admin, {
        paymentRequestId: "pr_unavailable",
        eventType: "completed",
        payload: {},
      })).rejects.toThrow("HITPAY_DEDUPE_UNAVAILABLE");
    } finally {
      warn.mockRestore();
    }
  });
});
