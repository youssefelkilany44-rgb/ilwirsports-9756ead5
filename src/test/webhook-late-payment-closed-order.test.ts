import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

/**
 * A payment that arrives after the order is already closed.
 *
 * The reservation lasts 30 minutes. The cron sweeper abandons the order. The
 * customer, still on the HitPay page they opened before lunch, pays.
 *
 * That delivery used to fall through to `UPDATE orders SET status='paid'`,
 * where the inventory trigger raised PAYMENT_REQUIRES_RECONCILIATION, the
 * handler answered 500, and HitPay retried the same doomed delivery on its
 * whole retry schedule. The money was never wrongly consumed — that part was
 * right — but the customer was stranded, and a failure that needed to be seen
 * once instead repeated indefinitely against the error budget.
 *
 * There is no correct automatic answer: real money exists and the order cannot
 * be filled, so the choice between reinstating and refunding is the operator's.
 * What the code owes them is one durable row saying so.
 */

const src = readFileSync("src/routes/api.public.webhooks.hitpay.ts", "utf8");
const stripped = src.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/\/\/.*/g, " ");

describe("which statuses count as closed", () => {
  // Read the set out of the source rather than restating it, so the test
  // cannot drift into agreeing with a copy of itself.
  const declared = stripped.match(/CLOSED_ORDER_STATUSES = new Set\(\[([^\]]*)\]\)/);
  const statuses = (declared?.[1] ?? "").match(/"[a-z_]+"/g)?.map((s) => s.replaceAll('"', "")) ?? [];

  it("covers every terminal status an order can be swept into", () => {
    expect(statuses.sort()).toEqual(["abandoned", "cancelled", "failed", "refunded"]);
  });

  it("NEGATIVE CONTROL: does not include the statuses a payment must still be able to fulfil", () => {
    // `pending` is the normal path and `pending_review` is a held order that a
    // payment should still complete. Including either would stop fulfilment
    // outright — a far larger outage than the one being fixed.
    for (const live of ["pending", "pending_review", "paid", "packed", "shipped", "delivered"]) {
      expect(statuses, live).not.toContain(live);
    }
  });
});

describe("what the handler does with one", () => {
  it("decides before it writes, not after the trigger throws", () => {
    const guard = stripped.indexOf("CLOSED_ORDER_STATUSES.has(closedStatus)");
    const write = stripped.indexOf('.update({ status: "paid" })');
    expect(guard).toBeGreaterThan(-1);
    expect(guard).toBeLessThan(write);
  });

  it("selects the status — and the stamped mode — it is about to judge", () => {
    // The pre-check read must actually carry `status`, or the guard silently
    // compares against undefined and never fires. `payment_mode` rides the same
    // read for the mode-binding guard: a live-signed delivery against a
    // sandbox-stamped order must never auto-fulfil.
    expect(stripped).toMatch(/\.select\("total_cents, currency, status, payment_mode"\)/);
  });

  it("records a row that names the money and the decision owed", () => {
    expect(src).toContain('action: "webhook_paid_after_order_closed"');
    const row = src.slice(src.indexOf('action: "webhook_paid_after_order_closed"'));
    expect(row.slice(0, 600)).toContain("Money was taken");
    expect(row.slice(0, 600)).toContain("reinstate or refund");
  });

  it("answers 200 so the provider stops retrying a delivery that cannot succeed", () => {
    const block = src.slice(src.indexOf('action: "webhook_paid_after_order_closed"'));
    expect(block.slice(0, 1400)).toContain("return acknowledgeReconciliation");
    expect(src).toContain("new Response(message, { status: 200 })");
    expect(src).toContain("Reconciliation record unavailable");
  });

  it("does not release the dedupe claim — this event IS settled", () => {
    // The fulfilment-failure path releases the claim so a retry can recover.
    // Here there is nothing to recover: releasing would invite the same dead
    // delivery back in.
    const block = src.slice(
      src.indexOf('action: "webhook_paid_after_order_closed"'),
      src.indexOf("Order already closed"),
    );
    expect(block).not.toContain("releaseHitpayWebhookEvent");
  });
});

describe("an operator can actually see it", () => {
  const health = readFileSync("src/lib/store-admin.functions.ts", "utf8");

  it("HEALTH asks whether any payment is waiting on a human", () => {
    // Commerce provider references and nullable system actors do not belong in
    // the participant payment audit table. Health reads the webhook ledger.
    const block = health.slice(health.indexOf('key: "reconciliation"'));
    expect(block.slice(0, 100)).toContain("No payment is waiting on a human");
    expect(health).toContain('.from("webhook_events")');
    expect(health).toContain('.select("id, error, order_id, created_at")');
    expect(health).toContain('.eq("provider", "hitpay")');
    for (const prefix of [
      "amount_mismatch:%",
      "amount_unverified:%",
      "paid_after_order_closed:%",
      "fulfilment_failed:%",
      "payment_ledger_unavailable:%",
      "payment_ledger_update_failed:%",
      "mode_mismatch:%",
    ]) {
      expect(health, prefix).toContain(`error.like.${prefix}`);
    }
  });

  it("a check that could not run reads unknown, never pass", () => {
    // UNKNOWN is not HEALTHY. A failed read here must not be silence.
    const catchBlock = health.slice(health.indexOf('key: "reconciliation"'));
    const second = catchBlock.indexOf('key: "reconciliation"', 1);
    expect(catchBlock.slice(second, second + 600)).toContain('state: "unknown"');
    expect(catchBlock.slice(second, second + 600)).toContain("webhook ledger");
    expect(catchBlock.slice(second, second + 600)).toContain("Money may be stranded");
  });
});
