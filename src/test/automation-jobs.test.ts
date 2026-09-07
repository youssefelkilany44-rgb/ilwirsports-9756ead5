/**
 * Lane A — automation ledger contract.
 *
 * Paid orders and published products are authoritative the moment their rows
 * commit. Everything after (webhook confirmation, notify, email, feeds) is a
 * job with a visible state. A side effect may fail loudly; it may never roll
 * back the write.
 */
import { describe, it, expect, vi } from "vitest";
import {
  webhookRowToJob,
  summariseAutomationJobs,
  nextRetryAt,
  runSideEffect,
  type WebhookJobRow,
} from "@/lib/automation-jobs";

const row = (over: Partial<WebhookJobRow> = {}): WebhookJobRow => ({
  id: "job-1",
  provider: "hitpay",
  event_type: "payment.success",
  order_id: "order-1",
  signature_valid: true,
  http_status: 200,
  error: null,
  created_at: "2026-09-07T05:00:00Z",
  ...over,
});

const NOW = new Date("2026-09-07T06:00:00Z");

describe("webhookRowToJob", () => {
  it("maps a confirmed delivery to succeeded", () => {
    const job = webhookRowToJob(row(), NOW);
    expect(job.state).toBe("succeeded");
    expect(job.orderId).toBe("order-1");
  });

  it("maps an invalid signature to failed — the order was NOT moved", () => {
    const job = webhookRowToJob(row({ signature_valid: false, http_status: 401 }), NOW);
    expect(job.state).toBe("failed");
    expect(job.detail).toMatch(/NOT moved/);
  });

  it("does not invent scheduled retries from rate-limits or 5xx", () => {
    expect(webhookRowToJob(row({ http_status: 429 }), NOW).state).toBe("failed");
    expect(webhookRowToJob(row({ http_status: 500 }), NOW).state).toBe("failed");
  });

  it("maps a 4xx to failed — rejected, not retried", () => {
    const job = webhookRowToJob(row({ http_status: 422, error: "bad payload" }), NOW);
    expect(job.state).toBe("failed");
    expect(job.detail).toMatch(/bad payload/);
  });

  it("does not infer queue or execution state from delivery age", () => {
    const fresh = webhookRowToJob(
      row({ http_status: null, created_at: "2026-09-07T05:59:00Z" }),
      NOW,
    );
    expect(fresh.state).toBe("unknown");
    const stale = webhookRowToJob(row({ http_status: null }), NOW);
    expect(stale.state).toBe("unknown");
  });
  it("never treats missing signature verification or a recorded error as success", () => {
    expect(webhookRowToJob(row({ signature_valid: null }), NOW).state).toBe("unknown");
    expect(webhookRowToJob(row({ error: "order update failed" }), NOW).state).toBe("failed");
  });

  it("names the job in operator words, never an id", () => {
    expect(webhookRowToJob(row(), NOW).name).toBe("hitpay · payment.success");
  });
});

describe("summariseAutomationJobs", () => {
  it("counts every state and the total", () => {
    const jobs = [
      webhookRowToJob(row({ id: "a" }), NOW),
      webhookRowToJob(row({ id: "b", signature_valid: false, http_status: 401 }), NOW),
      webhookRowToJob(row({ id: "c", http_status: 500 }), NOW),
      webhookRowToJob(row({ id: "d", http_status: null }), NOW),
    ];
    const s = summariseAutomationJobs(jobs);
    expect(s).toEqual({
      total: 4,
      succeeded: 1,
      failed: 2,
      retrying: 0,
      running: 0,
      queued: 0,
      unknown: 1,
    });
  });
});

describe("nextRetryAt", () => {
  it("backs off 5min, doubling, capped at a day", () => {
    const t0 = new Date("2026-09-07T06:00:00Z");
    expect(nextRetryAt(t0, 0).getTime()).toBe(t0.getTime());
    expect(nextRetryAt(t0, 1).getTime() - t0.getTime()).toBe(5 * 60_000);
    expect(nextRetryAt(t0, 2).getTime() - t0.getTime()).toBe(10 * 60_000);
    expect(nextRetryAt(t0, 99).getTime() - t0.getTime()).toBe(24 * 3_600_000);
  });
});

describe("runSideEffect", () => {
  it("passes values through on success", async () => {
    await expect(runSideEffect(async () => 42, "t")).resolves.toEqual({
      ok: true,
      value: 42,
    });
  });

  it("never throws — a failed side effect is a result, not an exception", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const out = await runSideEffect(async () => {
        throw new Error("smtp down");
      }, "email-receipt");
      expect(out).toEqual({ ok: false, error: "smtp down" });
    } finally {
      err.mockRestore();
    }
  });

  it("coerces non-Error throws to a capped string (negative control)", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const out = await runSideEffect(async () => {
        // eslint-disable-next-line @typescript-eslint/only-throw-error
        throw "plain string failure";
      }, "t");
      expect(out.ok).toBe(false);
      if (!out.ok) expect(out.error).toBe("plain string failure");
    } finally {
      err.mockRestore();
    }
  });
});
