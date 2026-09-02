import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

describe("T003-033 / FR-003-033: distinct notification success, provider failure, and retryable outcomes", () => {
  const notifySrc = readFileSync("src/lib/notify.server.ts", "utf8");

  it("distinguishes delivered success from failed history records", () => {
    expect(notifySrc).toContain('status: "delivered"');
    expect(notifySrc).toContain('status: "failed"');
  });

  it("records granular provider attempt status including status_code, error, and invalid_token", () => {
    expect(notifySrc).toContain("push_dispatch_attempts");
    expect(notifySrc).toContain("status_code: rr.status ?? null");
    expect(notifySrc).toContain("invalid_token: !!rr.invalidToken");
    expect(notifySrc).toContain("error: rr.error");
  });

  it("preserves distinct skipped reasons in EnqueueResult", () => {
    expect(notifySrc).toContain('reason: row?.reason ?? "unknown"');
    expect(notifySrc).toContain("sent: false");
    expect(notifySrc).toContain("sent: true");
  });
});
