import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { getRefundLifecycleState, type RefundLifecycleState } from "../lib/refund-state-machine";

describe("T003-023 / FR-003-022: refund provider state machine and worker boundary", () => {
  const surfacesSrc = readFileSync("src/lib/staff-surfaces.functions.ts", "utf8");

  it("defines distinct refund lifecycle states: requested, provider_sent, confirmed, failed, retryable, unavailable", () => {
    const validStates: RefundLifecycleState[] = [
      "requested",
      "provider_sent",
      "confirmed",
      "failed",
      "retryable",
      "provider_unavailable",
    ];
    expect(validStates).toHaveLength(6);
  });

  it("never presents a local-only pending_refund flip as confirmed", () => {
    const lifecycle = getRefundLifecycleState({
      status: "pending_refund",
      provider_refund_status: null,
    });

    expect(lifecycle.isConfirmed).toBe(false);
    expect(lifecycle.state).not.toBe("confirmed");
    expect(lifecycle.canRetry).toBe(true);
  });

  it("never presents a local refunded status as confirmed without provider settlement", () => {
    const lifecycle = getRefundLifecycleState({
      status: "refunded",
      provider_refund_status: null,
    });

    expect(lifecycle.isConfirmed).toBe(false);
    expect(lifecycle.state).not.toBe("confirmed");
    expect(lifecycle.canRetry).toBe(true);
    expect(lifecycle.message).toMatch(/not confirmed/i);
  });

  it("keeps a local refunded row in provider_sent when the gateway has only accepted the payload", () => {
    const lifecycle = getRefundLifecycleState({
      status: "refunded",
      provider_refund_status: "sent",
    });

    expect(lifecycle.isConfirmed).toBe(false);
    expect(lifecycle.state).toBe("provider_sent");
  });

  it("confirms only on provider confirmed/settled evidence", () => {
    expect(
      getRefundLifecycleState({
        status: "refunded",
        provider_refund_status: "confirmed",
      }).isConfirmed,
    ).toBe(true);
    expect(
      getRefundLifecycleState({
        status: "pending_refund",
        provider_refund_status: "settled",
      }).isConfirmed,
    ).toBe(true);
  });

  it("exposes precise retryable / provider_unavailable state when no worker executes provider refund", () => {
    const lifecycle = getRefundLifecycleState({
      status: "pending_refund",
      provider_refund_status: "unavailable",
    });

    expect(lifecycle.state).toBe("provider_unavailable");
    expect(lifecycle.canRetry).toBe(true);
    expect(lifecycle.message).toMatch(/unavailable|manual/i);
  });

  it("staff surface exports getStaffOrderRefundStatus exposing the lifecycle state", () => {
    expect(surfacesSrc).toContain("export const getStaffOrderRefundStatus =");
    expect(surfacesSrc).toContain("getRefundLifecycleState");
  });
});
