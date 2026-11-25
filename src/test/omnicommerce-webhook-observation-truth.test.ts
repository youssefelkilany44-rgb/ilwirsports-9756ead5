import { describe, expect, it } from "vitest";
import {
  webhookRowToJob,
  summariseAutomationJobs,
  parseWebhookObservationRows,
  webhookObservationHealth,
  type WebhookJobRow,
} from "@/lib/automation-jobs";

const NOW = new Date("2026-11-25T02:30:00Z");
const row = (patch: Partial<WebhookJobRow> = {}): WebhookJobRow => ({
  id: "11111111-1111-4111-8111-111111111111",
  provider: "hitpay",
  event_type: "completed",
  order_id: "22222222-2222-4222-8222-222222222222",
  signature_valid: true,
  http_status: 200,
  error: null,
  created_at: "2026-11-25T02:29:00Z",
  ...patch,
});
const secondary =
  "signature_verified_with_secondary_salt:HITPAY_LIVE_STANDBY_SALT:salt_slot=standby";

describe("mixed webhook observation evidence", () => {
  it("keeps the valid secondary-salt observation informational", () => {
    const result = webhookRowToJob(row({ error: secondary }), NOW);
    expect(result.state).toBe("observed");
    expect(result).toMatchObject({
      origin: "unverified",
      signatureValid: true,
      httpStatus: 200,
      evidence: "secondary_signature_note",
    });
    expect(result.detail).toContain("Informational note");
    expect(result.detail).toContain("unverified");
    expect(result.detail).not.toContain("HITPAY_LIVE_STANDBY_SALT");
  });

  it("never turns signature=true plus 2xx into a delivery or background-job receipt", () => {
    const result = webhookRowToJob(row(), NOW);
    expect(result.state).toBe("observed");
    expect(result.origin).toBe("unverified");
    expect(result.detail).toContain("job completion remain unverified");
    expect(JSON.stringify(result)).not.toMatch(/succeeded|Delivery acknowledged|fulfilled/);
  });

  it.each([
    {
      label: "signature failure",
      patch: { signature_valid: false },
      evidence: "invalid_signature",
    },
    { label: "HTTP rejection", patch: { http_status: 422 }, evidence: "http_error" },
    { label: "HTTP rate limit", patch: { http_status: 429 }, evidence: "http_error" },
    { label: "HTTP server failure", patch: { http_status: 503 }, evidence: "http_error" },
  ] as const)("preserves $label even with an informational marker", ({ patch, evidence }) => {
    const result = webhookRowToJob(row({ ...patch, error: secondary }), NOW);
    expect(result.state).toBe("failed");
    expect(result.evidence).toBe(evidence);
    expect(result.origin).toBe("unverified");
    expect(result.detail).not.toMatch(/NOT moved|will retry|retry scheduled/);
  });

  it("records the existing internal-step failure without declaring the whole job failed", () => {
    const result = webhookRowToJob(
      row({
        error: "step_failed:email_receipt: order private-order: mail to person@example.test failed",
      }),
      NOW,
    );
    expect(result).toMatchObject({
      state: "failed",
      evidence: "internal_failure_note",
      origin: "unverified",
    });
    expect(result.detail).toContain("internal-step failure");
    expect(JSON.stringify(result)).not.toContain("person@example.test");
    expect(JSON.stringify(result)).not.toContain("private-order");
  });

  it.each([
    { label: "arbitrary diagnostic", error: "private user@example.test diagnostic" },
    { label: "known ignored event", error: "unknown_topic_ignored:private-event" },
    { label: "duplicate note", error: "duplicate ignored" },
    { label: "longer informational-prefix diagnostic", error: secondary + ":then_failed" },
    {
      label: "malformed informational marker",
      error: "signature_verified_with_secondary_salt:private-secret",
    },
  ])("does not infer failure from $label", ({ error }) => {
    const result = webhookRowToJob(row({ error }), NOW);
    expect(result).toMatchObject({ state: "unknown", evidence: "diagnostic_note" });
    expect(result.detail).toContain("diagnostic note");
    expect(JSON.stringify(result)).not.toContain(error);
  });

  it.each([
    { label: "missing signature", patch: { signature_valid: null } },
    { label: "missing response", patch: { http_status: null } },
    { label: "another provider", patch: { provider: "other" } },
  ] as const)("does not accept the informational marker with $label", ({ patch }) => {
    expect(webhookRowToJob(row({ ...patch, error: secondary }), NOW).state).toBe("unknown");
  });

  it.each([100, 199, 301, 399, 600, 0, -1, 200.5])(
    "keeps HTTP %s without a final supported outcome unknown",
    (http_status) => {
      const result = webhookRowToJob(row({ http_status }), NOW);
      expect(result.state).toBe("unknown");
      if (http_status < 100 || http_status > 599 || !Number.isInteger(http_status))
        expect(result.httpStatus).toBeNull();
    },
  );

  it("redacts unclassified provider and event text", () => {
    const result = webhookRowToJob(
      row({
        provider: "private-provider@example.test",
        event_type: "private-event@example.test",
      }),
      NOW,
    );
    expect(result.name).toBe("unverified provider · unclassified");
    expect(JSON.stringify(result)).not.toContain("@example.test");
  });

  it("counts observation rows independently without pretending to dedupe deliveries", () => {
    const jobs = [
      webhookRowToJob(row({ id: "one", error: secondary }), NOW),
      webhookRowToJob(row({ id: "two" }), NOW),
      webhookRowToJob(row({ id: "three", http_status: 500 }), NOW),
      webhookRowToJob(row({ id: "four", signature_valid: null }), NOW),
    ];
    expect(summariseAutomationJobs(jobs)).toEqual({ total: 4, observed: 2, failed: 1, unknown: 1 });
  });
});

describe("bounded observation read validation", () => {
  it("accepts explicit empty data and strips unselected raw content", () => {
    expect(parseWebhookObservationRows([], 101)).toEqual([]);
    expect(
      parseWebhookObservationRows([{ ...row(), payload: { secret: "private" } }], 101),
    ).toEqual([row()]);
  });

  it.each([
    { label: "null", value: null },
    { label: "object", value: {} },
    { label: "missing fields", value: [{ id: "broken" }] },
    { label: "invalid timestamp", value: [row({ created_at: "not-a-time" })] },
    { label: "non-boolean signature", value: [{ ...row(), signature_valid: "true" }] },
    { label: "duplicate row", value: [row(), row()] },
  ])("rejects $label instead of returning a quiet ledger", ({ value }) => {
    expect(() => parseWebhookObservationRows(value, 101)).toThrow(
      "AUTOMATION_OBSERVATIONS_INVALID",
    );
  });

  it("rejects results larger than the requested bound", () => {
    expect(() => parseWebhookObservationRows([row()], 0)).toThrow(
      "AUTOMATION_OBSERVATIONS_INVALID",
    );
  });
});

describe("same-source health projection", () => {
  it("leaves an all-verified 2xx sample unknown without external provenance", () => {
    const health = webhookObservationHealth([row(), row({ error: secondary })], false);
    expect(health.signature.state).toBe("unknown");
    expect(health.outcome.state).toBe("unknown");
    expect(health.outcome.actual).toContain("2 status observations");
    expect(health.outcome.actual).toContain("0 recorded failures");
    expect(health.outcome.actual).toContain("not distinct deliveries or jobs");
  });

  it("retains a recorded negative signal and bounded sample coverage", () => {
    const health = webhookObservationHealth(
      [row({ signature_valid: false, http_status: 401 })],
      true,
    );
    expect(health.signature.state).toBe("fail");
    expect(health.outcome.state).toBe("fail");
    expect(health.signature.actual).toContain("more rows exist beyond this sample");
    expect(health.signature.actual).not.toContain("NOT moved");
  });

  it("does not turn absence into no traffic or no background jobs", () => {
    const health = webhookObservationHealth([], false);
    expect(health.signature.state).toBe("unknown");
    expect(health.outcome.state).toBe("unknown");
    expect(health.signature.actual).toContain("traffic and signature health are unverified");
    expect(health.outcome.actual).toContain("Background-job execution is unverified");
  });
});
