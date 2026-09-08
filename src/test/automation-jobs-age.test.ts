import { describe, it, expect } from "vitest";
import { webhookRowToJob, RUNNING_WINDOW_MINUTES } from "@/lib/automation-jobs";

/**
 * `webhookRowToJob` shipped on the branch tip referencing an `ageMinutes` that
 * was never defined. TypeScript was red at HEAD and no test covered the branch,
 * so an AUTOMATE panel telling an operator whether a delivery is still in
 * flight could not compile.
 *
 * The distinction it draws is the whole point of the panel: "received a moment
 * ago, give it time" and "nobody ever recorded what happened to this" look
 * identical in the database and mean opposite things to the person on call.
 */

const NOW = new Date("2026-09-08T06:00:00Z");
const row = (over: Record<string, unknown> = {}) => ({
  id: "w1",
  provider: "hitpay",
  event_type: "payment.succeeded",
  order_id: "o1",
  http_status: null,
  signature_valid: null,
  error: null,
  created_at: NOW.toISOString(),
  ...over,
}) as any;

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

  it("a future-dated row is still inside the window, not negative-aged nonsense", () => {
    const ahead = new Date(NOW.getTime() + 60_000);
    expect(webhookRowToJob(row({ created_at: ahead.toISOString() }), NOW).detail)
      .toContain("not yet recorded");
  });
});

describe("recorded outcomes are unaffected by age", () => {
  it("a verified 2xx is succeeded", () => {
    const job = webhookRowToJob(row({ http_status: 200, signature_valid: true }), NOW);
    expect(job.state).toBe("succeeded");
  });

  it("a 2xx WITHOUT a recorded signature is unknown, not succeeded", () => {
    // The control that keeps "acknowledged" from being read as "fulfilled" —
    // this app has already shipped a webhook that returned 200 and did nothing.
    const job = webhookRowToJob(row({ http_status: 200, signature_valid: null }), NOW);
    expect(job.state).toBe("unknown");
  });

  it("an invalid signature is failed and says the order did not move", () => {
    const job = webhookRowToJob(row({ signature_valid: false }), NOW);
    expect(job.state).toBe("failed");
    expect(job.detail).toContain("NOT moved");
  });
});
