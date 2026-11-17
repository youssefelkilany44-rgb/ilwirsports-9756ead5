import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { emitGa4SessionConversion, mapGa4SessionConversion } from "@/lib/ga4-session-conversions";

const analytics = readFileSync("src/lib/analytics.ts", "utf8");
const join = readFileSync("src/routes/sessions.$sessionId.tsx", "utf8");
const host = readFileSync("src/routes/sessions.new.tsx", "utf8");

describe("Spec036 R187 GA4 real bookings and host creation", () => {
  afterEach(() => { delete (window as any).gtag; });

  it("maps only server-confirmed joined seats, NEVER waitlist or failed join", () => {
    expect(mapGa4SessionConversion("join_success", { flow: "paid", outcome: "paid" }))
      .toEqual({ name: "session_join_confirmed", parameters: { flow: "paid", source: "confirmed_server_result" } });
    expect(mapGa4SessionConversion("join_success", { flow: "free", outcome: "free" })?.name)
      .toBe("session_join_confirmed");
    for (const outcome of ["waitlist", "pending", "unknown", "failed", "joined", null]) {
      expect(mapGa4SessionConversion("join_success", { flow: "paid", outcome })).toBeNull();
    }
    expect(mapGa4SessionConversion("join_attempt", { flow: "paid", outcome: "paid" })).toBeNull();
  });

  it("does not mistake a host submit, unknown outcome or payment attempt for a new session", () => {
    expect(mapGa4SessionConversion("host_create_confirmed", { flow: "free", result: "created" })?.name)
      .toBe("host_session_created");
    expect(mapGa4SessionConversion("host_create_confirmed", { flow: "paid", result: "reconciled" })?.name)
      .toBe("host_session_created");
    for (const result of ["pending", "submitted", "rejected", "unknown", null]) {
      expect(mapGa4SessionConversion("host_create_confirmed", { flow: "free", result })).toBeNull();
    }
    expect(mapGa4SessionConversion("host_create_confirmed", { flow: "other", result: "created" })).toBeNull();
  });

  it("sends only whitelisted non-PII event parameters even when internal analytics includes IDs", () => {
    const gtag = vi.fn();
    (window as any).gtag = gtag;
    expect(emitGa4SessionConversion("join_success", {
      flow: "paid", outcome: "paid", session_id: "private-session-id",
      user_id: "user-secret", payment_qr_url: "sensitive", city: "secret-location",
    })).toBe(true);
    expect(gtag).toHaveBeenCalledExactlyOnceWith("event", "session_join_confirmed", {
      flow: "paid", source: "confirmed_server_result",
    });
    expect(JSON.stringify(gtag.mock.calls)).not.toMatch(/private-session-id|user-secret|sensitive|secret-location/);
  });

  it("never breaks a booking when GA4 is absent or throws", () => {
    expect(emitGa4SessionConversion("join_success", { flow: "free", outcome: "free" })).toBe(false);
    (window as any).gtag = vi.fn(() => { throw new Error("blocked by browser"); });
    expect(emitGa4SessionConversion("join_success", { flow: "free", outcome: "free" })).toBe(false);
  });

  it("wires after the application's privacy and dedupe guards; preserves internal event", () => {
    expect(analytics).toContain('import { emitGa4SessionConversion }');
    expect(analytics.indexOf("emitGa4SessionConversion(name, cleanProps)"))
      .toBeGreaterThan(analytics.indexOf('if (isWorshipEvent(name, props)) return;'));
    expect(analytics).toContain("enqueuePersist(event)");
    expect(join).toContain('track("join_success", {');
    expect(join).toContain('const outcome = confirmedStatus === "waitlist" ? "waitlist" : flow;');
    expect(host).toContain('track("host_create_confirmed", { flow: (optimisticRow.fee_cents ?? 0) > 0 ? "paid" : "free", result: "created" });');
    expect(host).toContain('track("host_create_confirmed", { flow: (optimisticRow.fee_cents ?? 0) > 0 ? "paid" : "free", result: "reconciled" });');
    expect(host).toContain('if (!SESSION_ID_RE.test(String(row?.id ?? "")))');
    expect(host).toContain('checked?.status === "found" && SESSION_ID_RE.test(checked.id ?? "")');
  });
});
