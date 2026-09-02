import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

describe("T004: Single-Action Return to Club Home Across Tabs and Child Routes", () => {
  const clubMainSrc = readFileSync("src/routes/clubs.$clubId.tsx", "utf8");
  const clubRoomSrc = readFileSync("src/routes/clubs_.$clubId.room.tsx", "utf8");
  const clubManageSrc = readFileSync("src/routes/clubs_.$clubId.manage.tsx", "utf8");
  const clubTeamsNewSrc = readFileSync("src/routes/clubs_.$clubId.teams.new.tsx", "utf8");
  const clubAnnounceNewSrc = readFileSync("src/routes/clubs_.$clubId.announcements.new.tsx", "utf8");

  it("proves clubs.$clubId.tsx provides a single-action return to Overview on non-Overview tabs", () => {
    // Must contain a return affordance that switches tab back to Overview
    expect(clubMainSrc).toMatch(/tab\s*!==\s*["']Overview["']/);
    expect(clubMainSrc).toMatch(/setTab\(["']Overview["']\)/);
    expect(clubMainSrc).toContain("Back to club overview");
  });

  it("proves club room returns to club home, not generic /clubs", () => {
    // NEGATIVE CONTROL: Must NOT fallback to generic /clubs directory
    expect(clubRoomSrc).not.toContain('fallbackTo="/clubs"');
    
    // TARGET: Must fallback to specific club page /clubs/${clubId}
    expect(clubRoomSrc).toMatch(/fallbackTo=\{?`?\/clubs\/\$\{?clubId\}?`?\}?/);
  });

  it("proves all child routes possess BackButton returning to club home", () => {
    const childSources = [
      { name: "manage", src: clubManageSrc },
      { name: "teams.new", src: clubTeamsNewSrc },
      { name: "announcements.new", src: clubAnnounceNewSrc },
    ];

    for (const { name, src } of childSources) {
      expect(src, `Child route ${name} missing BackButton to club`).toMatch(
        /BackButton[\s\S]*?fallbackTo=\{?`?\/clubs\/\$\{?clubId\}?`?\}?/,
      );
    }
  });
});
