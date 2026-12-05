import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { refundRequestAlert } from "@/lib/refund-request-notify.server";
import { NOTIFICATION_EVENTS } from "@/lib/notification-events";

const read = (p: string) => readFileSync(p, "utf8");

describe("refund request admin alerts", () => {
  it("event is registered", () => {
    expect(NOTIFICATION_EVENTS.some((e) => e.event === "admin_refund_request")).toBe(true);
  });
  it("builds a stable dedupe key per request and says nothing is automatic", () => {
    const a = refundRequestAlert("order_appeal", "abc", "damaged: broken");
    expect(a.dedupeKey).toBe("admin_refund_request:order_appeal:abc");
    expect(a.url).toBe("/admin/orders/abc");
    expect(a.body).toMatch(/no refund is issued automatically/);
    expect(refundRequestAlert("session_payment", "p1").url).toBe("/admin/payments");
  });
  it("truncates long reasons", () => {
    expect(refundRequestAlert("host_request", "x", "y".repeat(500)).body.length).toBeLessThan(320);
  });
  it("is wired at every submit point and never calls a refund executor", () => {
    for (const f of [
      "src/lib/store-refund-appeal.functions.ts",
      "src/lib/payments-flow.functions.ts",
      "src/lib/host-ops.functions.ts",
      "src/lib/session-host-ops.server.ts",
    ]) expect(read(f)).toContain("notifyAdminsOfRefundRequest(");
    expect(read("src/lib/refund-request-notify.server.ts")).not.toMatch(/executeRefundOrder|\/v1\/refund/);
  });
});
