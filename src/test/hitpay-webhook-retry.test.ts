import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

describe("T003-032 / FR-003-032: HitPay webhook staff retry and idempotency preservation", () => {
  const surfacesSrc = readFileSync("src/lib/staff-surfaces.functions.ts", "utf8");
  const webhookLogsSrc = readFileSync("src/routes/admin.webhook-logs.tsx", "utf8");

  it("staff surfaces exports retryHitpayWebhookEvent gated by staff role", () => {
    expect(surfacesSrc).toContain("export const retryHitpayWebhookEvent =");
    expect(surfacesSrc).toContain("isStaff(supabase, userId)");
    expect(surfacesSrc).toContain("replayHitpayCompletedWebhook");
    expect(surfacesSrc).toContain('action: "webhook.retry"');
  });

  it("admin.webhook-logs.tsx renders retry button calling retryHitpayWebhookEvent", () => {
    expect(webhookLogsSrc).toContain("retryHitpayWebhookEvent");
    expect(webhookLogsSrc).toContain("retryWebhook({");
    expect(webhookLogsSrc).toContain("Retry");
  });
});
