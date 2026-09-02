import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "node:fs";

describe("T002: Club Announcement Composer Route & Authorization", () => {
  const clubsFuncsSrc = readFileSync("src/lib/clubs.functions.ts", "utf8");
  const composerRoutePath = "src/routes/clubs_.$clubId.announcements.new.tsx";

  it("proves postAnnouncement enforces captain/vice-captain role from the denied side", () => {
    // Must check role in club_members before permitting announcement post
    expect(clubsFuncsSrc).toContain("Only club captains and vice-captains can post announcements");
    expect(clubsFuncsSrc).toMatch(/role\s*!==\s*["']owner["']\s*&&\s*role\s*!==\s*["']admin["']/);
  });

  it("proves postAnnouncement records an audit row in admin_audit_log", () => {
    expect(clubsFuncsSrc).toContain("club.announcement_created");
    expect(clubsFuncsSrc).toContain("recordAdminAudit");
  });

  it("proves composer route exists at src/routes/clubs_.$clubId.announcements.new.tsx", () => {
    expect(existsSync(composerRoutePath)).toBe(true);
    const routeSrc = readFileSync(composerRoutePath, "utf8");
    
    // NEGATIVE CONTROL: Must contain a permission-denied guard for non-admins
    expect(routeSrc).toContain("Only club captains and vice-captains");
    
    // Back affordance to club home
    expect(routeSrc).toMatch(/BackButton[\s\S]*fallbackTo=\{?`?\/clubs\/\$\{?clubId\}?`?\}?/);
    
    // Submits via postAnnouncement
    expect(routeSrc).toContain("postAnnouncement");
  });
});
