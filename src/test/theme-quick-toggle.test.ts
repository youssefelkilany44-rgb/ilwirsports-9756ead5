/**
 * The owner asked for the Night/Day switch on the Profile tab: it lived only
 * in Settings -> Theme, two navigations deep.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = (rel: string) => readFileSync(path.resolve(__dirname, "..", "..", rel), "utf8");

describe("ThemeQuickToggle", () => {
  const SRC = root("src/components/settings/ThemeQuickToggle.tsx");

  it("shares the store and apply path with the Settings control", () => {
    // Two independent implementations would eventually disagree about what a
    // tap does; the whole point is that they cannot.
    expect(SRC).toContain("useThemePrefsStore");
    expect(SRC).toContain("applyThemeMode");
    expect(SRC).toContain("useCircularWaveThemeToggle");
  });

  it("toggles to the opposite mode rather than always setting one", () => {
    expect(SRC).toContain('mode === "night" ? "day" : "night"');
  });

  it("announces its state, not just its action", () => {
    expect(SRC).toContain('role="switch"');
    expect(SRC).toContain("aria-checked");
    expect(SRC).toContain("aria-label");
  });

  it("does not reuse the Moon icon that already means Deen here", () => {
    // The Profile header has a Moon link to /deen. A second moon meaning
    // something else would be worse than no shortcut.
    const clause = SRC.slice(0, SRC.indexOf('from "lucide-react"'));
    const importLine = clause.slice(clause.lastIndexOf("import {"));
    expect(importLine).toContain("SunMoon");
    expect(importLine.replace("SunMoon", "")).not.toContain("Moon");
  });

  it("is mounted in the Profile header", () => {
    expect(root("src/routes/_tabs.profile.tsx")).toContain("<ThemeQuickToggle />");
  });
});
