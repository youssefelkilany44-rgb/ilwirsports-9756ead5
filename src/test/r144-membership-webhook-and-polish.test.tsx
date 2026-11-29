// @vitest-environment node
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { isMembershipDelivery, parseMembershipCharge } from "@/lib/membership-charge.server";

const ROOT = resolve(process.cwd());
const read = (rel: string) => readFileSync(resolve(ROOT, rel), "utf8");

describe("R144: HitPay relatable.business_charge Membership Webhook & Day/Admin Polish", () => {
  const chargeId = "a357aaeb-212a-408e-ab16-22824a58a5e4";
  const subId = "a357a966-1097-4c7f-a99b-be6a4d30b0e4";
  const intentId = "be83e35f-39ac-4f3a-bf16-9d28a73cc6da";

  it("parseMembershipCharge unwraps HitPay nested relatable.business_charge subscription_id and mem_ reference", () => {
    const raw = {
      id: chargeId,
      channel: "recurrent",
      status: "succeeded",
      amount: "29",
      currency: "myr",
      created_at: "2026-11-29T16:20:59Z",
      relatable: {
        business_charge: {
          subscription_id: subId,
          reference: `mem_${intentId}`,
        },
      },
    };
    expect(isMembershipDelivery(raw, "charge")).toBe(true);
    const parsed = parseMembershipCharge(raw, "sandbox", "charge", "created");
    expect(parsed).toEqual({
      mode: "sandbox",
      subscriptionId: subId,
      chargeId,
      reference: `mem_${intentId}`,
      amountCents: 2900,
      currency: "MYR",
      occurredAt: "2026-11-29T16:20:59Z",
      status: "succeeded",
    });
  });

  it("parseMembershipCharge also unwraps relatable.business_charge.id when bound to mem_ reference", () => {
    const raw = {
      id: chargeId,
      channel: "recurrent",
      status: "succeeded",
      amount: 29,
      currency: "MYR",
      closed_at: "2026-11-29T16:20:59.123Z",
      relatable: {
        business_charge: {
          id: subId,
          reference: `mem_${intentId}`,
        },
      },
    };
    const parsed = parseMembershipCharge(raw, "live", "charge", "created");
    expect(parsed?.subscriptionId).toBe(subId);
    expect(parsed?.reference).toBe(`mem_${intentId}`);
    expect(parsed?.mode).toBe("live");
  });

  it("parseMembershipCharge still fails closed when subscription identity is absent or collides with charge id", () => {
    expect(
      parseMembershipCharge(
        {
          id: chargeId,
          channel: "recurrent",
          status: "succeeded",
          amount: "29",
          currency: "MYR",
          created_at: "2026-11-29T16:20:59Z",
        },
        "sandbox",
        "charge",
        "created",
      ),
    ).toBeNull();

    expect(
      parseMembershipCharge(
        {
          id: chargeId,
          channel: "recurrent",
          status: "succeeded",
          amount: "29",
          currency: "MYR",
          created_at: "2026-11-29T16:20:59Z",
          relatable: { business_charge: { subscription_id: chargeId, reference: `mem_${intentId}` } },
        },
        "sandbox",
        "charge",
        "created",
      ),
    ).toBeNull();
  });

  it("checkout.success sandbox notice uses Day+Night readable text-foreground and admin payment status dots have zero animate-pulse", () => {
    const successSrc = read("src/routes/checkout.success.tsx");
    expect(successSrc).toContain('data-testid="sandbox-notice-body" className="mt-1 text-xs leading-relaxed text-foreground"');
    expect(successSrc).not.toContain("text-amber-100/80");

    const streamSrc = read("src/components/admin/payments/TransactionStream.tsx");
    const headerSrc = read("src/components/admin/payments/TelemetryHeader.tsx");
    expect(streamSrc).not.toContain("animate-pulse");
    expect(headerSrc).not.toContain("animate-pulse");

    const ordersSrc = read("src/routes/orders.tsx");
    expect(ordersSrc).toContain("shrink-0 whitespace-nowrap font-mono text-[10px] text-amber-200");
  });
});
