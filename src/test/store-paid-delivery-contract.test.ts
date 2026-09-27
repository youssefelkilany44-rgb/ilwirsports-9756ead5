import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { resolveStorePaidDeliveryOutboxOwnership } from "@/lib/store-paid-delivery-contract";

describe("Store paid delivery ownership", () => {
  it("uses persisted jobs independently for each email kind", () => {
    expect(
      resolveStorePaidDeliveryOutboxOwnership({
        data: [{ kind: "merchant_email" }],
        error: null,
      }),
    ).toEqual({ merchantEmailOwned: true, buyerReceiptOwned: false, lookupFailed: false });
    expect(
      resolveStorePaidDeliveryOutboxOwnership({
        data: [{ kind: "buyer_receipt" }],
        error: null,
      }),
    ).toEqual({ merchantEmailOwned: false, buyerReceiptOwned: true, lookupFailed: false });
  });

  it("keeps paid orders with no outbox job on the legacy replay path", () => {
    expect(resolveStorePaidDeliveryOutboxOwnership({ data: [], error: null })).toEqual({
      merchantEmailOwned: false,
      buyerReceiptOwned: false,
      lookupFailed: false,
    });
  });

  it("falls back before the migration creates the outbox table", () => {
    expect(
      resolveStorePaidDeliveryOutboxOwnership({
        data: null,
        error: { code: "PGRST205" },
      }),
    ).toEqual({ merchantEmailOwned: false, buyerReceiptOwned: false, lookupFailed: false });
  });

  it("fails closed on an ambiguous lookup error to avoid duplicate sends", () => {
    expect(
      resolveStorePaidDeliveryOutboxOwnership({
        data: null,
        error: { code: "08006" },
      }),
    ).toEqual({ merchantEmailOwned: true, buyerReceiptOwned: true, lookupFailed: true });
  });

  it("queries durable jobs for webhook ownership", () => {
    const source = readFileSync(
      join(process.cwd(), "src/routes/api.public.webhooks.hitpay.ts"),
      "utf8",
    );
    expect(source).toMatch(/\.from\("store_paid_delivery_jobs"(?: as any)?\)/);
    expect(source).toContain("alsoEmail: !outboxOwnership.merchantEmailOwned");
    expect(source).toContain("if (outboxOwnership.buyerReceiptOwned) return;");
  });
});
