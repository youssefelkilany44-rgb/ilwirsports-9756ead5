import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import {
  recordHitpayWebhookEvent,
  releaseHitpayWebhookEvent,
} from "@/lib/hitpay-idempotency.server";

/**
 * The outage this file exists to prevent.
 *
 * Measured against the live database on 2026-09-05: 48 orders, 2 paid, both from
 * June. Six webhooks between 2026-08-20 and 2026-09-03 arrived with
 * signature_valid=true, http_status=200, error=null - and every one of their
 * orders was still `pending`. Order f1787c52 had payments.status='succeeded'
 * alongside orders.status='pending', which pins the failure to the orders write.
 *
 * The cause was not the URL, the salt, or the HMAC. It was that
 * `.update({ status: "paid" })` destructured only `data`, so a rejected write was
 * indistinguishable from a successful one and the handler still answered 200 -
 * which tells HitPay the event is settled and stops the retries.
 *
 * Every assertion below is about that shape: a write whose failure is visible,
 * and a response that does not claim success the database never granted.
 */
const WEBHOOK = "src/routes/api.public.webhooks.hitpay.ts";
const src = readFileSync(WEBHOOK, "utf8");

describe("HitPay fulfilment can never fail silently", () => {
  it("reads the error from the orders update instead of only the data", () => {
    const block = src.slice(src.indexOf('.update({ status: "paid" })') - 400);
    expect(block).toMatch(/const \{ data: order, error: orderUpdateError \}/);
  });

  it("treats an errored write, a missing row and a wrong status as visible outcomes", () => {
    // All three were silent before. Since 2026-09-16 the paid UPDATE is a
    // pending-only compare-and-set, so a zero-row miss is classified (a
    // concurrent winner may already have fulfilled) instead of blanket-failed.
    // A row that comes back with some other status means a trigger overrode
    // the write, which is still a customer who paid and an order that did
    // not move.
    expect(src).toContain("if (orderUpdateError)");
    expect(src).toContain("resolvePaidOrderCasMiss(currentStatus)");
    expect(src).toContain("update matched no row");
    expect(src).toContain("status stayed");
  });

  it("answers non-2xx when the order did not move, so HitPay redelivers", () => {
    const idx = src.indexOf("if (orderUpdateError)");
    expect(idx).toBeGreaterThan(-1);
    const branch = src.slice(idx, idx + 1600);
    expect(branch).toContain("http_status: 500");
    expect(branch).toMatch(/return new Response\("Order not fulfilled", \{ status: 500 \}\)/);
    // A 200 here is what made the outage permanent and invisible.
    expect(branch).not.toMatch(/return new Response\([^)]*status: 200/);
  });

  it("writes an audit row naming the order and the real reason", () => {
    const idx = src.indexOf("if (orderUpdateError)");
    const branch = src.slice(idx, idx + 1600);
    expect(branch).toContain('action: "webhook_fulfilment_failed"');
    expect(branch).toMatch(/reason: `order \$\{orderId\}: \$\{reason\}`/);
  });

  it("records a missing payments row rather than letting a zero-row update pass", () => {
    // The 2026-09-02/03 orders had no hitpay payments row at all, so the update
    // matched nothing and said nothing.
    expect(src).toMatch(/const \{ data: priorPayment, error: paymentLookupError \}/);
    expect(src).toMatch(/const \{ data: updatedPayment, error: paymentUpdateError \}/);
    expect(src).toContain('.eq("id", priorPayment.id)');
    expect(src).toContain('.select("id")');
    expect(src).toContain('if (paymentLookupError || !priorPayment)');
    expect(src).toContain('if (paymentUpdateError || !updatedPayment)');
  });

  it("releases the dedupe claim on failure, or the retry it just asked for is refused", () => {
    const idx = src.indexOf("if (orderUpdateError)");
    const branch = src.slice(idx, idx + 1600);
    expect(branch).toContain("releaseDedupeClaim");
    // The fail-closed CAS-miss tail (missing / conflict / still pending) must
    // also release, or its retry is answered "duplicate ignored" forever.
    const missIdx = src.indexOf("Missing / conflict / still pending: fail closed");
    expect(missIdx).toBeGreaterThan(-1);
    expect(src.slice(missIdx, missIdx + 1600)).toContain("releaseDedupeClaim");
  });

  it("a CAS loser that arrives after fulfilment acks without rerunning side effects", () => {
    // already_fulfilled / closed acknowledge 200 via the reconciliation path
    // and return before the paid-order side effects (receipt / account /
    // notify / flex / entry). The winner alone continues downstream.
    expect(src).toContain('action: "webhook_cas_already_fulfilled"');
    expect(src).toContain('action: "webhook_cas_paid_after_order_closed"');
    expect(src).toContain("cas_already_fulfilled: status");
    expect(src).toContain("cas_paid_after_order_closed: status");
    const loserIdx = src.indexOf("Zero-row CAS miss");
    const winnerIdx = src.indexOf("Decisive server-side money event");
    expect(loserIdx).toBeGreaterThan(-1);
    expect(winnerIdx).toBeGreaterThan(loserIdx);
  });

  it("does not stamp a sandbox payment into the money ledger as live revenue", () => {
    expect(src).not.toMatch(/mode: "live",/);
    expect(src).toMatch(/\(await resolveHitpayCurrentMode\(\)\)\.mode === "sandbox" \? "preview" : "live"/);
  });
});

describe("the idempotency claim protects a sale, not a failure", () => {
  function fakeAdmin(insertError: { code?: string; message?: string } | null) {
    const deleted: Array<[string, unknown]> = [];
    return {
      deleted,
      from: () => ({
        insert: async () => ({ error: insertError }),
        delete: () => ({
          eq: (c1: string, v1: unknown) => {
            deleted.push([c1, v1]);
            return {
              eq: async (c2: string, v2: unknown) => {
                deleted.push([c2, v2]);
                return { error: null };
              },
            };
          },
        }),
      }),
    };
  }

  it("claims the key on a first delivery", async () => {
    const admin = fakeAdmin(null);
    const r = await recordHitpayWebhookEvent(admin as any, {
      paymentRequestId: "pr_1",
      eventType: "completed",
      payload: {},
    });
    expect(r.duplicate).toBe(false);
  });

  it("reports a duplicate on 23505 so a retry cannot fulfil twice", async () => {
    const admin = fakeAdmin({ code: "23505", message: "duplicate key" });
    const r = await recordHitpayWebhookEvent(admin as any, {
      paymentRequestId: "pr_1",
      eventType: "completed",
      payload: {},
    });
    expect(r.duplicate).toBe(true);
  });

  it("releases the claim by both columns so the retry is processed, not ignored", async () => {
    const admin = fakeAdmin(null);
    await releaseHitpayWebhookEvent(admin as any, {
      paymentRequestId: "pr_1",
      eventType: "completed",
    });
    expect(admin.deleted).toEqual([
      ["payment_request_id", "pr_1"],
      ["event_type", "completed"],
    ]);
  });

  it("NEGATIVE CONTROL: an admin client with no delete is a no-op, never a throw", async () => {
    const noDelete = { from: () => ({ insert: async () => ({ error: null }) }) };
    await expect(
      releaseHitpayWebhookEvent(noDelete as any, {
        paymentRequestId: "pr_1",
        eventType: "completed",
      }),
    ).resolves.toMatchObject({ released: false, error: "delete_not_available" });
  });
});
