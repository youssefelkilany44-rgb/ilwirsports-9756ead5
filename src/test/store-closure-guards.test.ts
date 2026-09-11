/**
 * Store closure guards — the five production-boundary failures.
 *
 * A: the order simulator can never run in production, even for an admin.
 * B: refunds are bound to the order's own payment environment.
 * C: a webhook parked for reconciliation releases its dedupe claim, so the
 *    legitimate redelivery is not swallowed as "duplicate ignored".
 * D: a malformed or environment-switching payment response fails closed.
 * E: the shared HITPAY_SALT binds to the configured mode instead of turning
 *    the environment check off.
 */
import { describe, expect, it, vi } from "vitest";
import { checkSimulatorAllowed, resolveSimulatorEnvironment } from "@/lib/simulator-gate";
import { webhookDeliveryMode } from "@/lib/hitpay-mode";
import { getRefundAdapter, HitpayOnlineRefundAdapter } from "@/lib/refund/adapters";
import { releaseHitpayWebhookEvent, recordHitpayWebhookEvent } from "@/lib/hitpay-idempotency.server";
import { assertGuestPaymentResponse } from "@/routes/checkout.guest";

describe("A — simulator production lockout", () => {
  it("denies production by NODE_ENV, live mode or the production origin", () => {
    for (const env of [
      { NODE_ENV: "production" },
      { HITPAY_MODE: "live" },
      { HITPAY_MODE: "LIVE" },
      { PUBLIC_APP_ORIGIN: "https://ilwirsports.app" },
      { PUBLIC_APP_ORIGIN: "https://www.ilwirsports.app/" },
    ]) {
      expect(resolveSimulatorEnvironment(env)).toBe("production");
      const verdict = checkSimulatorAllowed(env);
      expect(verdict.allowed).toBe(false);
      expect(verdict.reason).toContain("SIMULATOR_DISABLED_IN_PRODUCTION");
    }
  });

  it("allows a sandbox preview environment", () => {
    const verdict = checkSimulatorAllowed({
      NODE_ENV: "development",
      HITPAY_MODE: "sandbox",
      PUBLIC_APP_ORIGIN: "https://project--x-dev.lovable.app",
    });
    expect(verdict.allowed).toBe(true);
    expect(verdict.environment).toBe("non-production");
  });

  it("has no admin or flag override in production", () => {
    expect(
      checkSimulatorAllowed({ NODE_ENV: "production", ALLOW_ORDER_SIMULATOR: "true" }).allowed,
    ).toBe(false);
  });
});

describe("B — refund environment binding", () => {
  it("refuses to build a HitPay refund adapter without an explicit mode", () => {
    expect(() => getRefundAdapter("hitpay-online")).toThrow(/REFUND_MODE_REQUIRED/);
  });

  it("sends live refunds to the live host and sandbox refunds to the sandbox host", async () => {
    const calls: string[] = [];
    const fetchFn = vi.fn(async (url: any) => {
      calls.push(String(url));
      return { ok: true, json: async () => ({ id: "refund-1" }) } as any;
    });
    const live = new HitpayOnlineRefundAdapter({ mode: "live", apiKey: "k", fetchFn: fetchFn as any });
    const sandbox = new HitpayOnlineRefundAdapter({ mode: "sandbox", apiKey: "k", fetchFn: fetchFn as any });
    const row = { id: "p", order_id: "o", amount_cents: 1000, status: "succeeded", hitpay_payment_id: "hp_1" } as any;

    await live.refund(row, 1000, "key-live");
    await sandbox.refund(row, 1000, "key-sandbox");

    expect(calls[0]).toBe("https://api.hit-pay.com/v1/refund");
    expect(calls[1]).toBe("https://api.sandbox.hit-pay.com/v1/refund");
  });

  it("fails closed when the mode's credential is missing rather than borrowing the other one", async () => {
    const adapter = new HitpayOnlineRefundAdapter({ mode: "live", apiKey: "", fetchFn: (async () => {
      throw new Error("must not be called");
    }) as any });
    await expect(
      adapter.refund({ id: "p", order_id: "o", amount_cents: 1, status: "s", hitpay_payment_id: "hp" } as any, 1, "k"),
    ).rejects.toThrow(/live HitPay API key/);
  });
});

describe("C — dedupe claim lifecycle", () => {
  function admin(state: { rows: Set<string>; deleted: string[] }) {
    return {
      from: () => ({
        insert: async (row: Record<string, unknown>) => {
          const key = `${row.payment_request_id}:${row.event_type}`;
          if (state.rows.has(key)) return { error: { code: "23505", message: "duplicate" } };
          state.rows.add(key);
          return { error: null };
        },
        delete: () => ({
          eq: (_c: string, id: unknown) => ({
            eq: async (_c2: string, evt: unknown) => {
              const key = `${id}:${evt}`;
              state.rows.delete(key);
              state.deleted.push(key);
              return { error: null };
            },
          }),
        }),
      }),
    };
  }

  it("lets a released claim be re-claimed by a later legitimate redelivery", async () => {
    const state = { rows: new Set<string>(), deleted: [] as string[] };
    const a = admin(state) as any;
    const args = { paymentRequestId: "pr_1", eventType: "completed", payload: {} };

    expect(await recordHitpayWebhookEvent(a, args)).toEqual({ duplicate: false });
    // Parked for reconciliation (mode mismatch / closed order): claim released.
    expect((await releaseHitpayWebhookEvent(a, args)).released).toBe(true);
    // The operator fixes the order; HitPay redelivers. It must NOT be ignored.
    expect(await recordHitpayWebhookEvent(a, args)).toEqual({ duplicate: false });
  });

  it("still ignores a true duplicate of a claim that was kept", async () => {
    const state = { rows: new Set<string>(), deleted: [] as string[] };
    const a = admin(state) as any;
    const args = { paymentRequestId: "pr_2", eventType: "completed", payload: {} };
    expect(await recordHitpayWebhookEvent(a, args)).toEqual({ duplicate: false });
    expect(await recordHitpayWebhookEvent(a, args)).toEqual({ duplicate: true });
  });
});

describe("D — payment response contract (embed and redirect fallback)", () => {
  const good = {
    url: "https://api.sandbox.hit-pay.com/payment-request/x",
    id: "pr_1",
    mode: "sandbox" as const,
    order_id: "order-1",
  };

  it("accepts a complete response", () => {
    expect(assertGuestPaymentResponse(good, { orderId: "order-1" }).id).toBe("pr_1");
  });

  it("fails closed on a missing payment_request_id, url, bad mode or wrong order", () => {
    expect(() => assertGuestPaymentResponse({ ...good, id: "" }, { orderId: "order-1" })).toThrow(
      "PAYMENT_REQUEST_ID_MISSING",
    );
    expect(() => assertGuestPaymentResponse({ ...good, url: "" }, { orderId: "order-1" })).toThrow(
      "PAYMENT_URL_MISSING",
    );
    expect(() =>
      assertGuestPaymentResponse({ ...good, mode: "test" as any }, { orderId: "order-1" }),
    ).toThrow("PAYMENT_MODE_INVALID");
    expect(() => assertGuestPaymentResponse(good, { orderId: "order-2" })).toThrow(
      "PAYMENT_ORDER_MISMATCH",
    );
  });

  it("refuses an environment switch across a resume", () => {
    expect(() =>
      assertGuestPaymentResponse(good, { orderId: "order-1", previousMode: "live" }),
    ).toThrow("PAYMENT_MODE_CHANGED");
    expect(
      assertGuestPaymentResponse(good, { orderId: "order-1", previousMode: "sandbox" }).mode,
    ).toBe("sandbox");
  });
});

describe("E — salt/mode binding", () => {
  it("binds mode-specific salts unambiguously", () => {
    expect(webhookDeliveryMode("HITPAY_LIVE_SALT", "sandbox")).toBe("live");
    expect(webhookDeliveryMode("HITPAY_SANDBOX_SALT", "live")).toBe("sandbox");
  });

  it("binds the shared salt to the configured mode instead of 'unknown'", () => {
    expect(webhookDeliveryMode("HITPAY_SALT", "live")).toBe("live");
    expect(webhookDeliveryMode("HITPAY_SALT", "sandbox")).toBe("sandbox");
  });

  it("keeps 'unknown' only when no salt verified the delivery", () => {
    expect(webhookDeliveryMode(null, "sandbox")).toBe("unknown");
  });
});
