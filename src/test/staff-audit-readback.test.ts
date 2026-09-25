import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

describe("T003-022 / FR-003-021: staff audit trail writing and read-back", () => {
  const surfacesSrc = readFileSync("src/lib/staff-surfaces.functions.ts", "utf8");

  it("writes before, after, reason, and actor for void match action", () => {
    const voidStart = surfacesSrc.indexOf("export const voidFlexMatch =");
    const voidEnd = surfacesSrc.indexOf("export const forceConfirmFlexMatch =");
    const voidFn = surfacesSrc.slice(voidStart, voidEnd);

    expect(voidFn).toContain('action: "match.void"');
    expect(voidFn).toContain("before,");
    expect(voidFn).toContain("after,");
    expect(voidFn).toContain("reason: data.reason");
    expect(voidFn).toContain("actorUserId: userId");
  });

  it("writes before, after, reason, and actor for force-confirm match action", () => {
    const start = surfacesSrc.indexOf("export const forceConfirmFlexMatch =");
    const end = surfacesSrc.indexOf("export const updateStaffLeagueTier =");
    const fn = surfacesSrc.slice(start, end);

    expect(fn).toContain('action: "match.force_confirm"');
    expect(fn).toContain("before,");
    expect(fn).toContain("after,");
    expect(fn).toContain("reason:");
    expect(fn).toContain("actorUserId: userId");
  });

  it("writes before, after, reason, and actor for session cancel and kick actions", () => {
    const cancelStart = surfacesSrc.indexOf("export const cancelStaffSession =");
    const kickEnd = surfacesSrc.indexOf("export const getStaffClubDetail =");
    const block = surfacesSrc.slice(cancelStart, kickEnd);

    expect(block).toContain('action: "session.cancel"');
    expect(block).toContain('action: "session.kick"');
    expect(block).toContain("actorUserId: userId");
    expect(block).toContain("reason: data.reason");
  });

  it("routes staff refund through the provider-verified idempotent ledger", () => {
    const start = surfacesSrc.indexOf("export const initiateOrderRefund =");
    const end = surfacesSrc.indexOf("export const getStaffSessionDetail =");
    const fn = surfacesSrc.slice(start, end);

    expect(fn).toContain("executeRefundOrder(");
    expect(fn).toContain("reason: data.reason");
    expect(fn).toContain("idempotencyKey: `refund:${data.orderId}:full`");
    expect(fn).not.toContain('status: "pending_refund"');
  });

  it("exports getStaffEntityAudit allowing staff to read back full audit rows", () => {
    expect(surfacesSrc).toContain("export const getStaffEntityAudit =");
    expect(surfacesSrc).toContain("actorId: r.actor_id");
    expect(surfacesSrc).toContain("before: r.before");
    expect(surfacesSrc).toContain("after: r.after");
    expect(surfacesSrc).toContain("reason:");
    expect(surfacesSrc).toContain("createdAt: r.created_at");
  });
});
