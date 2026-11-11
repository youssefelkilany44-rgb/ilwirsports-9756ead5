import { describe, expect, it } from "vitest";
import { formatPublicSessionWhenMYT } from "@/lib/session-preview-time";

describe("Spec036 guest invite SSR/client time hydration", () => {
  it("always formats Malaysia time rather than the process default", () => {
    const input = "2026-11-11T13:00:00.000Z"; // 9 PM in Kuala Lumpur
    const old = process.env.TZ;
    try {
      process.env.TZ = "UTC";
      const server = formatPublicSessionWhenMYT(input);
      process.env.TZ = "Asia/Kuala_Lumpur";
      const local = formatPublicSessionWhenMYT(input);
      process.env.TZ = "America/Los_Angeles";
      const overseas = formatPublicSessionWhenMYT(input);
      expect(server).toBe("Wed, Nov 11 · 9:00 PM MYT");
      expect(local).toBe(server);
      expect(overseas).toBe(server);
    } finally {
      if (old === undefined) delete process.env.TZ;
      else process.env.TZ = old;
    }
  });
  it("handles midnight rollovers and 12-hour boundaries without depending on locale", () => {
    expect(formatPublicSessionWhenMYT("2026-11-11T16:00:00Z")).toBe("Thu, Nov 12 · 12:00 AM MYT");
    expect(formatPublicSessionWhenMYT("2026-11-12T04:05:00Z")).toBe("Thu, Nov 12 · 12:05 PM MYT");
    expect(formatPublicSessionWhenMYT("2026-11-12T07:59:00Z")).toBe("Thu, Nov 12 · 3:59 PM MYT");
  });
  it("does not invent times for missing or malformed public data", () => {
    expect(formatPublicSessionWhenMYT(null)).toBeNull();
    expect(formatPublicSessionWhenMYT("")).toBeNull();
    expect(formatPublicSessionWhenMYT("not a date")).toBeNull();
  });
});
