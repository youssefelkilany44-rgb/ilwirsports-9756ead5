import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { releaseHitpayWebhookEvent } from "@/lib/hitpay-idempotency.server";
import { verifyMembershipReturnAmount } from "@/lib/membership-billing.functions";

const webhook = readFileSync("src/routes/api.public.webhooks.hitpay.ts", "utf8");
const audit = readFileSync("src/lib/payment-audit.server.ts", "utf8");
const membership = readFileSync("src/lib/membership-billing.functions.ts", "utf8");

/**
 * Static assertions below read source text, so they break when a formatter
 * wraps a condition — not when the condition changes. T205 exists because five
 * of these had gone stale that way. Collapsing whitespace keeps the assertion
 * about the code and not about its line breaks.
 */
const squash = (source: string) => source.replace(/\s+/g, " ");
const webhookFlat = squash(webhook);

describe("release payment boundaries", () => {
  it("binds successful store callbacks to the persisted provider reference and ledger money", () => {
    expect(webhook).toContain('select("id, status, provider_ref, amount_cents, currency")');
    expect(webhook).toContain("webhook_provider_reference_unverified");
    expect(webhook).toContain("payment_ledger_");
    expect(webhook).toContain("verifyProviderAmount(payload");
  });

  it("checks membership RPC results and does not acknowledge a failed activation", () => {
    expect(webhook).toContain("membership event RPC failed");
    expect(webhook).toContain('return new Response("Membership event failed", { status: 500 })');
    expect(webhook).toContain("membership intent update failed");
  });

  it("uses one idempotency key for return-page and initial webhook activation", () => {
    expect(webhook).toContain("`hitpay:membership-initial:${intent.id}`");
    expect(membership).toContain("`hitpay:membership-initial:${intent.id}`");
    expect(webhookFlat).toContain('isMembershipInitial && status === "active"');
  });

  it("makes payment status updates compare-and-set against the read snapshot", () => {
    expect(webhook).toContain('.eq("status", priorPayment.status)');
  });

  it("keeps commerce audit identifiers out of participant-payment foreign keys", () => {
    expect(audit).toContain('subject_type === "commerce_webhook"');
    expect(audit).toContain('from("webhook_events")');
    expect(audit).toContain("provider_reference");
  });

  it("reports a returned release error instead of pretending the claim was released", async () => {
    const admin = {
      from: () => ({
        delete: () => ({
          eq: () => ({ eq: async () => ({ error: { message: "db unavailable" } }) }),
        }),
      }),
    };
    await expect(releaseHitpayWebhookEvent(admin as any, {
      paymentRequestId: "provider-ref",
      eventType: "completed",
    })).resolves.toEqual({ released: false, error: "db unavailable" });
  });

  it("accepts HitPay's numeric recurring amount and ignores cumulative total_charge", () => {
    expect(
      verifyMembershipReturnAmount(
        { amount: 29.9, price: 29.9, total_charge: 0, currency: "myr" },
        { amount_cents: 2990, currency: "MYR" },
      ),
    ).toEqual({ state: "match", amountCents: 2990, currency: "MYR" });
  });

  it("does not round a malformed numeric provider amount into a valid price", () => {
    expect(
      verifyMembershipReturnAmount(
        { amount: 29.005, currency: "MYR" },
        { amount_cents: 2900, currency: "MYR" },
      ).state,
    ).toBe("absent");
  });
});
