import { describe, it, expect } from "vitest";
import {
  BROADCAST_AUDIENCE_CAP,
  broadcastDecision,
  buildBroadcastMessage,
  canBroadcastSession,
  filterBroadcastAudience,
} from "@/lib/session-broadcast";
import type { MembershipTier } from "@/lib/membership-perks";

// A moment safely OUTSIDE the KL quiet-hours window (22:00–08:00). 12:00 UTC
// = 20:00 Asia/Kuala_Lumpur (UTC+8), which is before 22:00 → not quiet.
const DAYTIME = new Date("2026-08-23T12:00:00Z");
// 16:00 UTC = 00:00 KL → inside quiet hours.
const NIGHT_KL = new Date("2026-08-23T16:00:00Z");

describe("canBroadcastSession — tier gate", () => {
  it("grants the perk to plus, pro and elite hosts", () => {
    for (const tier of ["plus", "pro", "elite"] as MembershipTier[]) {
      expect(canBroadcastSession(tier)).toBe(true);
    }
  });

  it("denies free hosts", () => {
    expect(canBroadcastSession("free")).toBe(false);
  });

  it("grants platform admins regardless of tier", () => {
    expect(canBroadcastSession("free", true)).toBe(true);
  });
});

describe("broadcastDecision — gate + quiet hours", () => {
  it("returns 'tier' for a free host even in daytime", () => {
    expect(broadcastDecision("free", false, DAYTIME)).toBe("tier");
  });

  it("returns 'ok' for a plus host in daytime", () => {
    expect(broadcastDecision("plus", false, DAYTIME)).toBe("ok");
  });

  it("returns 'quiet_hours' for an eligible host during KL night", () => {
    expect(broadcastDecision("pro", false, NIGHT_KL)).toBe("quiet_hours");
  });

  it("tier denial takes precedence over quiet hours", () => {
    expect(broadcastDecision("free", false, NIGHT_KL)).toBe("tier");
  });
});

describe("filterBroadcastAudience", () => {
  it("dedupes, drops the host, and drops falsy ids", () => {
    const out = filterBroadcastAudience(
      ["a", "a", "host", "b", null, undefined, ""],
      "host",
    );
    expect(out.sort()).toEqual(["a", "b"]);
  });

  it("caps the audience at the ceiling", () => {
    const many = Array.from({ length: BROADCAST_AUDIENCE_CAP + 50 }, (_, i) => `u${i}`);
    expect(filterBroadcastAudience(many, "host")).toHaveLength(BROADCAST_AUDIENCE_CAP);
  });

  it("respects a custom cap", () => {
    expect(filterBroadcastAudience(["a", "b", "c"], "host", 2)).toHaveLength(2);
  });

  it("returns empty when every id is the host or falsy", () => {
    expect(filterBroadcastAudience(["host", null, ""], "host")).toEqual([]);
  });
});

describe("buildBroadcastMessage", () => {
  it("names the sport and city when both are known", () => {
    const m = buildBroadcastMessage({ title: "Futsal Night", city: "Ipoh", sportName: "Futsal" });
    expect(m.title).toBe("New Futsal session in Ipoh");
    expect(m.body).toContain("Futsal Night");
  });

  it("falls back gracefully when sport/city/title are missing", () => {
    const m = buildBroadcastMessage({});
    expect(m.title).toBe("New session in your city");
    expect(m.body).toContain("A new session");
  });
});
