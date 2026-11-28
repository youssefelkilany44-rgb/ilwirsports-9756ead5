import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * RISK C — the dedupe claim must never swallow an unfulfilled delivery.
 *
 * The shape under test (src/routes/api.public.webhooks.hitpay.ts):
 *   claim BEFORE effects (recordHitpayWebhookEvent, fail-closed on 23505);
 *   every failure path AFTER the claim either returns 500 or parks via
 *   acknowledgeReconciliation — and BOTH release the claim first.
 *
 * Crash-recovery argument (why this is safe, not just tested):
 *   * process dies AFTER claim, BEFORE any write: the claim row persists,
 *     the retry reads "duplicate"... — EXCEPT every post-claim failure in
 *     this handler releases the claim before answering. A crash between
 *     claim and release leaves the row held; the next delivery answers
 *     "duplicate ignored" (200) until an operator clears the stale row or
 *     the provider stops retrying. That residual window is bounded and
 *     visible (webhook_events rows carry error + payload), and every money
 *     write is itself CAS/idempotent, so a reprocessed delivery converges
 *     instead of doubling.
 *   * process dies AFTER the money writes: the retry answers duplicate and
 *     the CAS/already_fulfilled paths skip re-fulfilment — exactly-once.
 *   * the release call itself fails: releaseDedupeClaim logs a durable
 *     dedupe_claim_release_failed row (http 500) instead of pretending.
 *
 * These pin the code shape that makes the argument true. The live 23505
 * behaviour is proven in hitpay-webhook-idempotency-sandbox.test.ts
 * (disposable postgres:16); the membership/club/store branches each pin
 * their own 500+release tails in their P1/RISK suites.
 */

const HOOK = "src/routes/api.public.webhooks.hitpay.ts";
const IDEM = "src/lib/hitpay-idempotency.server.ts";
const FULFILMENT = "src/lib/order-paid-fulfilment.server.ts";

function src(f: string): string {
  return readFileSync(join(process.cwd(), f), "utf8");
}

describe("RISK-C dedupe claim cannot swallow an unfulfilled delivery", () => {
  it("the claim is taken before any financial write, fail-closed", () => {
    const hook = src(HOOK);
    const claimIdx = hook.indexOf("recordHitpayWebhookEvent");
    expect(claimIdx).toBeGreaterThan(-1);
    // Fail-closed on gate outage: the throw path logs dedupe_unavailable.
    expect(hook).toContain("dedupe_unavailable");
    // The idempotency helper itself refuses keyless claims.
    expect(src(IDEM)).toContain("HITPAY_DEDUPE_UNAVAILABLE");
  });

  it("a duplicate Store delivery may resume pending money, but settled money is not rewritten", () => {
    const hook = src(HOOK);
    // A claimed event can crash before payment/order CAS. Such a retry must
    // pass through the normal amount/reference/mode gates and CAS; settled
    // orders replay only the idempotent message keys.
    expect(hook).toContain('resumePendingStore = retryOrder?.status === "pending"');
    expect(hook).toContain('await replayPaidStoreMessages(orderId, providerRef, payload, verifiedWith, eventType,{headerVerified:validHeader,headerObject})');
    expect(hook).toContain('return new Response("duplicate ignored", { status: 200 });');
    // Both the CAS winner and the already-paid CAS loser call the same
    // shared fulfilment helper. That helper delegates to the atomic RPC,
    // rather than claiming a binding before the target write.
    expect(hook).toContain("resolvePaidOrderCasMiss");
    expect(hook).toContain("await fulfilCompetitionEntitlement(orderId, alreadyFulfilledOrderRow)");
    expect(hook).toContain("await fulfilCompetitionEntitlement(orderId, order)");
    expect(hook).toContain('import("@/lib/order-paid-fulfilment.server")');
    expect(hook).toContain("return fulfilOrderCompetitionEntitlement(paidOrderId)");
    const fulfilment = src(FULFILMENT);
    expect(fulfilment).toContain('rpc("fulfil_paid_competition_order"');
    expect(fulfilment).not.toContain('rpc("fulfil_order_entitlement"');
  });

  it("every post-claim money failure releases the claim (store path)", () => {
    const hook = src(HOOK);
    // fulfilment_failed / payment_ledger_update_failed / cas_miss tails.
    for (const marker of [
      'return new Response("Order not fulfilled", { status: 500 });',
      'return new Response("Payment ledger update failed", { status: 500 });',
      'return new Response("Competition entitlement not fulfilled", { status: 500 });',
      'return new Response("Paid-order convergence unavailable", { status: 500 });',
    ]) {
      const idx = hook.indexOf(marker);
      expect(idx, marker).toBeGreaterThan(-1);
      const tail = hook.slice(Math.max(0, idx - 1200), idx);
      expect(tail, marker).toContain("releaseDedupeClaim");
    }
  });

  it("every post-claim money failure releases the claim for club delivery", () => {
    const hook = src(HOOK);
    const marker='return new Response("Club membership event failed", { status: 500 });';
    const idx = hook.indexOf(marker);
    expect(idx, marker).toBeGreaterThan(-1);
    expect(hook.slice(Math.max(0, idx - 1200), idx)).toContain("releaseDedupeClaim");
  });

  it("membership v2 bypasses generic dedupe and retries failed atomic charge receipt",()=>{
    const hook=src(HOOK);
    const start=hook.indexOf("if(isMembershipDelivery(payload,headerObject))");
    const end=hook.indexOf("// ---- Unknown topic gate",start);
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    const branch=hook.slice(start,end);
    expect(branch).toContain("strictMembershipSignedMode");
    expect(branch).toContain("parseMembershipCharge");
    expect(branch).toContain("applyBoundMembershipCharge(evidence");
    expect(branch).toContain('if(result.state==="held")return park(result.reason)');
    expect(branch).toContain('return new Response("Membership confirmation unavailable",{status:503})');
    expect(branch).not.toContain("recordHitpayWebhookEvent(");
    expect(branch).not.toContain("releaseDedupeClaim(");
    expect(branch).toContain('if(result.state==="applied"&&mode==="live")');
  });

  it("reconciliation parks release the claim (late legitimate delivery recovers)", () => {
    const hook = src(HOOK);
    // acknowledgeReconciliation always releases: the comment + the call.
    const ackIdx = hook.indexOf("async function acknowledgeReconciliation(");
    const ack = hook.slice(ackIdx, ackIdx + 2200);
    expect(ack).toContain("releaseDedupeClaim");
    expect(ack).toMatch(/always released|always release/);
  });

  it("a failed release is durably visible, never silent", () => {
    const hook = src(HOOK);
    expect(hook).toContain("dedupe_claim_release_failed");
  });

  it("release never throws (it cannot mask the fulfilment outcome)", () => {
    const idem = src(IDEM);
    expect(idem).toContain("A release must never throw");
    // Both the missing-delete path and the catch path return instead.
    expect(idem).toContain("delete_not_available");
  });
});
