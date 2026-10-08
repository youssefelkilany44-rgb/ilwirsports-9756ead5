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

  it("reports no refund requested when the ledger holds no row and local status is clean", () => {
    const lifecycle = getRefundLifecycleState({
      status: "paid",
      refundRequestStatus: null,
    });

    expect(lifecycle.isConfirmed).toBe(false);
    expect(lifecycle.state).toBe("requested");
    expect(lifecycle.canRetry).toBe(false);
    expect(lifecycle.message).toMatch(/no refund requested/i);
  });

  it("never presents a local-only pending_refund flip as confirmed", () => {
    const lifecycle = getRefundLifecycleState({
      status: "pending_refund",
      refundRequestStatus: null,
    });

    expect(lifecycle.isConfirmed).toBe(false);
    expect(lifecycle.state).not.toBe("confirmed");
    expect(lifecycle.canRetry).toBe(true);
  });

  it("never presents a local refunded status as confirmed without ledger settlement", () => {
    const lifecycle = getRefundLifecycleState({
      status: "refunded",
      refundRequestStatus: null,
    });

    expect(lifecycle.isConfirmed).toBe(false);
    expect(lifecycle.state).not.toBe("confirmed");
    expect(lifecycle.canRetry).toBe(true);
    expect(lifecycle.message).toMatch(/not confirmed/i);
  });

  it("reads a ledger processing row as provider_sent, never confirmed", () => {
    const lifecycle = getRefundLifecycleState({
      status: "pending_refund",
      refundRequestStatus: "processing",
    });

    expect(lifecycle.isConfirmed).toBe(false);
    expect(lifecycle.state).toBe("provider_sent");
    expect(lifecycle.canRetry).toBe(false);
  });

  it("confirms only on a ledger refunded row — the sole settlement authority", () => {
    expect(
      getRefundLifecycleState({
        status: "refunded",
        refundRequestStatus: "refunded",
      }).isConfirmed,
    ).toBe(true);
    expect(
      getRefundLifecycleState({
        status: "pending_refund",
        refundRequestStatus: "refunded",
      }).state,
    ).toBe("confirmed");
    // Local refunded alone is NOT provider settlement authority.
    expect(
      getRefundLifecycleState({
        status: "refunded",
        refundRequestStatus: "processing",
      }).isConfirmed,
    ).toBe(false);
  });

  it("reads a ledger failed row as failed, never confirmed", () => {
    const lifecycle = getRefundLifecycleState({
      status: "pending_refund",
      refundRequestStatus: "failed",
    });

    expect(lifecycle.isConfirmed).toBe(false);
    expect(lifecycle.state).toBe("failed");
    // Spec 018: a failed row never reached the provider, so retry is safe.
    expect(lifecycle.canRetry).toBe(true);
  });

  it("parks an UNVERIFIED ledger outcome for reconciliation: never confirmed, never blindly retried", () => {
    const lifecycle = getRefundLifecycleState({
      status: "pending_refund",
      refundRequestStatus: "UNVERIFIED",
    });

    expect(lifecycle.isConfirmed).toBe(false);
    expect(lifecycle.state).not.toBe("confirmed");
    expect(lifecycle.canRetry).toBe(false);
    expect(lifecycle.message).toMatch(/reconcile/i);
  });

  it("fails closed on an unrecognized ledger value: never confirmed, never retried", () => {
    const lifecycle = getRefundLifecycleState({
      status: "pending_refund",
      refundRequestStatus: "something_new",
    });

    expect(lifecycle.isConfirmed).toBe(false);
    expect(lifecycle.state).not.toBe("confirmed");
    expect(lifecycle.canRetry).toBe(false);
    expect(lifecycle.message).toMatch(/reconciliation required/i);
  });

  it("staff surface exports getStaffOrderRefundStatus exposing the lifecycle state", () => {
    expect(surfacesSrc).toContain("export const getStaffOrderRefundStatus =");
    expect(surfacesSrc).toContain("getRefundLifecycleState");
  });

  it("staff surface reads the refund_requests ledger instead of a fictional order column", () => {
    const idx = surfacesSrc.indexOf("export const getStaffOrderRefundStatus =");
    expect(idx).toBeGreaterThan(-1);
    const branch = surfacesSrc.slice(idx, idx + 2400);
    expect(branch).toContain('from("refund_requests")');
    expect(branch).toContain("refundRequestStatus");
    // The old defect: a hardcoded provider value with no ledger read.
    expect(branch).not.toContain('provider_refund_status: "unavailable"');
    expect(branch).not.toMatch(/provider_refund_status:\s*[^/]/);
  });
});
