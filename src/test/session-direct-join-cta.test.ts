import { describe, it, expect } from "vitest";
import { directJoinCtaLabel } from "@/lib/session-cta";

/**
 * D3.1 — the direct-join branch performs an immediate join (no host approval),
 * so it must read "Join session", never the misleading "Request to Join".
 * Host-approval and invite-gated flows render their own branches upstream and
 * are unaffected by this label.
 */
describe("directJoinCtaLabel", () => {
  it("reads 'Join session' for an open session with free slots", () => {
    expect(directJoinCtaLabel({ acting: false, full: false })).toBe("Join session");
  });

  it("never says 'Request to Join' (the D3.1 regression)", () => {
    expect(directJoinCtaLabel({ acting: false, full: false })).not.toMatch(/request/i);
  });

  it("switches to 'Join waitlist' once capacity is reached", () => {
    expect(directJoinCtaLabel({ acting: false, full: true })).toBe("Join waitlist");
  });

  it("shows the in-flight 'Joining…' state while acting", () => {
    expect(directJoinCtaLabel({ acting: true, full: false })).toBe("Joining…");
  });

  it("prioritises the acting state over the full state", () => {
    expect(directJoinCtaLabel({ acting: true, full: true })).toBe("Joining…");
  });
});
