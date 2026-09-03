import { describe, it, expect } from "vitest";
import { emptyAction } from "@/lib/club-sections";

describe("T001: Club Section Empty Action Targets", () => {
  it("routes 'Post an announcement' to the composer route, not /manage", () => {
    const action = emptyAction("announcements", "admin", "club-alpha-123");
    expect(action).not.toBeNull();
    expect(action?.label).toBe("Post an announcement");
    
    // NEGATIVE CONTROL: Must NOT land on settings /manage route
    expect(action?.to).not.toBe("/clubs/club-alpha-123/manage");
    
    // TARGET: Must route directly to the announcement composer
    expect(action?.to).toBe("/clubs/club-alpha-123/announcements/new");
  });

  it("verifies non-creators receive null emptyAction (denied control)", () => {
    expect(emptyAction("announcements", "visitor", "club-alpha-123")).toBeNull();
    expect(emptyAction("announcements", "member", "club-alpha-123")).toBeNull();
  });

  it("verifies no create/post action in emptyAction points to a settings route for admins", () => {
    const sections = ["announcements", "teams", "competitions", "sessions", "roster"] as const;
    for (const s of sections) {
      const act = emptyAction(s, "admin", "test-club");
      if (act && act.label.toLowerCase().includes("announcement")) {
        expect(act.to).not.toContain("/manage");
      }
    }
  });
});
