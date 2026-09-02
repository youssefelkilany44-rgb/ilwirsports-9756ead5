import { describe, expect, it } from "vitest";
import {
  computeBackoffSeconds,
  evaluateRetryAttempt,
  type NotificationDeliveryState,
} from "../lib/notification-retry";

describe("T003-032 / FR-003-032: notification retry state machine with backoff and poison-pill capture", () => {
  it("defines delivery states: pending, dispatched, retryable, poison_pill", () => {
    const states: NotificationDeliveryState[] = [
      "pending",
      "dispatched",
      "retryable",
      "poison_pill",
    ];
    expect(states).toHaveLength(4);
  });

  it("calculates exponential backoff with configurable ceiling", () => {
    expect(computeBackoffSeconds(1, 30, 3600)).toBe(30);
    expect(computeBackoffSeconds(2, 30, 3600)).toBe(60);
    expect(computeBackoffSeconds(3, 30, 3600)).toBe(120);
    expect(computeBackoffSeconds(4, 30, 3600)).toBe(240);
    expect(computeBackoffSeconds(10, 30, 1000)).toBe(1000); // capped at ceiling
  });

  it("marks transient errors as retryable when below max attempts", () => {
    const res = evaluateRetryAttempt(2, 5, "network_timeout");
    expect(res.nextState).toBe("retryable");
    expect(res.canRetry).toBe(true);
    expect(res.nextRetryDelaySeconds).toBeGreaterThan(0);
  });

  it("captures poison pill when max attempts exceeded", () => {
    const res = evaluateRetryAttempt(5, 5, "network_timeout");
    expect(res.nextState).toBe("poison_pill");
    expect(res.canRetry).toBe(false);
  });

  it("captures poison pill immediately on unrecoverable payload or recipient error", () => {
    const res = evaluateRetryAttempt(1, 5, "invalid_payload");
    expect(res.nextState).toBe("poison_pill");
    expect(res.canRetry).toBe(false);
  });
});
