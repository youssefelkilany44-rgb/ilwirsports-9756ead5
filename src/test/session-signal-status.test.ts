import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { isTestSend, summarizeSignalDelivery } from "@/lib/session-signal.functions";

describe("summarizeSignalDelivery — pure fold of history rows", () => {
  it("counts sent, opens, taps and keeps the latest send time", () => {
    const out = summarizeSignalDelivery({
      historyRows: [
        { created_at: "2026-09-06T10:00:00Z", opened_at: null, clicked_at: null },
        {
          created_at: "2026-09-06T11:00:00Z",
          opened_at: "2026-09-06T12:00:00Z",
          clicked_at: "2026-09-06T12:01:00Z",
        },
        {
          created_at: "2026-09-06T09:00:00Z",
          opened_at: "2026-09-06T10:00:00Z",
          clicked_at: null,
        },
      ],
      joinsSinceSend: 2,
    });
    expect(out).toEqual({
      sent: 3,
      opened: 2,
      clicked: 1,
      lastSentAt: "2026-09-06T11:00:00Z",
      joinsSinceSend: 2,
    });
  });

  it("reports zero delivery with no rows", () => {
    expect(summarizeSignalDelivery({ historyRows: [], joinsSinceSend: 0 })).toEqual({
      sent: 0,
      opened: 0,
      clicked: 0,
      lastSentAt: null,
      joinsSinceSend: 0,
    });
  });
});

describe("isTestSend — stub gate for retries", () => {
  it("treats an explicit test flag as a stubbed send", async () => {
    await expect(isTestSend({ test: true })).resolves.toBe(true);
  });

  it("treats a normal host retry as live", async () => {
    await expect(isTestSend({})).resolves.toBe(false);
    await expect(isTestSend({ test: false })).resolves.toBe(false);
  });
});

describe("session-signal server contract (source-grounded)", () => {
  const src = readFileSync("src/lib/session-signal.functions.ts", "utf8");

  it("is host-only on both entry points", () => {
    expect(src).toContain("Only the session host can view signal status");
    expect(src).toContain("assertSessionHost(supabase, userId, data.sessionId)");
    // retry reuses the same host assertion — no second, weaker gate.
    expect(src.match(/assertSessionHost/g)?.length).toBeGreaterThanOrEqual(2);
  });

  it("reuses the single FCM chain via broadcastNewSession — no second push system", () => {
    expect(src).toContain("broadcastNewSession({");
    expect(src).not.toContain("sendFcmMessage");
    expect(src).not.toContain("fcm_tokens");
  });

  it("reads taps and joins from the existing truth tables", () => {
    expect(src).toContain("notification_history");
    expect(src).toContain("session_broadcast:${data.sessionId}");
    expect(src).toContain("session_participants");
    expect(src).toContain("joined_at");
  });

  it("stub-gates test retries so they never reach production users", () => {
    expect(src).toContain('reason: "test_stub"');
    expect(src).toContain("isTestSend({ test: data.test })");
  });
});
