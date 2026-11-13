import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { homeGuides, photoGuide } from "@/lib/ask-ilwir/guide-cards";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

describe("Spec036 R71 — owner annotations 1 and 6", () => {
  it("provides a direct, localized guide to actual photo-edit controls", () => {
    for (const locale of ["en", "ms", "ar"] as const) {
      const g = photoGuide(locale);
      expect(g.destination.to).toBe("/settings/account/edit");
      expect(g.steps).toHaveLength(3);
      expect(g.title.length).toBeGreaterThan(0);
      expect(g.intro.length).toBeGreaterThan(20);
      expect(homeGuides(locale)).toHaveLength(4);
    }
    expect(photoGuide("en").intro).toMatch(/Camera or Gallery/);
    expect(photoGuide("en").intro).toMatch(/saves automatically/);
    expect(photoGuide("en").steps.join(" ")).toMatch(/crop.*Confirm/is);
  });

  it("guide matches the real profile photo UI and actual automatic upload", () => {
    const editor = read("../routes/settings.account.edit.tsx");
    expect(editor).toContain("> Camera");
    expect(editor).toContain("> Gallery");
    expect(editor).toContain("AvatarCropModal");
    expect(editor).toContain(".upload(path, blob,");
    expect(editor).toContain("toast.success(\"Avatar updated\")");
  });

  it("club mobile navigation shows wrapped tabs without clipping and keeps focus on selection", () => {
    const club = read("../routes/clubs.$clubId.tsx");
    expect(club).toContain('aria-label="Club sections"');
    expect(club).toContain("flex flex-wrap gap-2");
    expect(club).not.toContain("Swipe tabs to view more club sections");
    expect(club).toContain("min-h-11 shrink-0 whitespace-nowrap");
    expect(club).toContain('scrollIntoView?.({ block: "nearest", inline: "center" })');
    expect(club).toContain('role="tablist"');
    expect(club).toContain('aria-selected={tab === t}');
    expect(club).toContain('role="tabpanel"');
  });

  it("preserves the sticky composer and scrollable Ask message region", () => {
    const pill = read("../components/ask-ilwir/FloatingAskPill.tsx");
    const list = read("../components/ask-ilwir/AskMessageList.tsx");
    expect(pill).toContain("homeGuides(locale)");
    expect(pill).toContain('data-testid="ask-guides"');
    expect(list).toContain("overflow-y-auto");
    expect(list).toContain("min-h-0");
  });
});
