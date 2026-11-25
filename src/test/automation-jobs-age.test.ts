import { describe, it, expect } from "vitest";
import { webhookRowToJob, RUNNING_WINDOW_MINUTES, type WebhookJobRow } from "@/lib/automation-jobs";

/**
 * Recency can describe a saved observation, but cannot establish a live job,
 * an external delivery or a future retry. Invalid/future timestamps do not
 * justify describing an observation as recently received.
 */

const NOW = new Date("2026-09-08T06:00:00Z");
const row = (over: Record<string, unknown> = {}) =>
  ({
    id: "w1",
    provider: "hitpay",
    event_type: "payment.succeeded",
    order_id: "o1",
    http_status: null,
    signature_valid: null,
    error: null,
    created_at: NOW.toISOString(),
    ...over,
  }) as WebhookJobRow;

describe("a delivery with no recorded outcome", () => {
  it("is 'not yet recorded' inside the window", () => {
    const job = webhookRowToJob(row(), NOW);
    expect(job.state).toBe("unknown");
    expect(job.detail).toContain("not yet recorded");
  });

  it("stops claiming that once the window has passed", () => {
    const stale = new Date(NOW.getTime() - (RUNNING_WINDOW_MINUTES + 1) * 60_000);
    const job = webhookRowToJob(row({ created_at: stale.toISOString() }), NOW);
    expect(job.state).toBe("unknown");
    expect(job.detail).toContain("was not recorded");
    expect(job.detail).not.toContain("not yet recorded");
  });

  it("treats an unreadable timestamp as old, never as fresh", () => {
    // Fail toward "nobody recorded this". Telling an operator to wait for a
    // delivery whose age is unknown is the one answer that costs them time.
    for (const created_at of ["", "not-a-date", null]) {
      const job = webhookRowToJob(row({ created_at }), NOW);
      expect(job.detail, String(created_at)).toContain("was not recorded");
    }
  });

  it("a future-dated row cannot claim recency or work in progress", () => {
    const ahead = new Date(NOW.getTime() + 60_000);
    expect(webhookRowToJob(row({ created_at: ahead.toISOString() }), NOW).detail).toContain(
      "was not recorded",
    );
  });
});

describe("recorded outcomes are unaffected by age", () => {
  it("a recorded verified 2xx is observed with unverified origin", () => {
    const job = webhookRowToJob(row({ http_status: 200, signature_valid: true }), NOW);
    expect(job.state).toBe("observed");
    expect(job.origin).toBe("unverified");
  });

  it("a 2xx WITHOUT a recorded signature is unknown, not succeeded", () => {
    // The control that keeps "acknowledged" from being read as "fulfilled" —
    // this app has already shipped a webhook that returned 200 and did nothing.
    const job = webhookRowToJob(row({ http_status: 200, signature_valid: null }), NOW);
    expect(job.state).toBe("unknown");
  });

  it("an invalid signature records failure without claiming order state", () => {
    const job = webhookRowToJob(row({ signature_valid: false }), NOW);
    expect(job.state).toBe("failed");
    expect(job.detail).toContain("invalid signature");
    expect(job.detail).not.toContain("NOT moved");
  });
});
