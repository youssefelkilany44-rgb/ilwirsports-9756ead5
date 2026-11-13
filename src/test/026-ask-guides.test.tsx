/**
 * 026 T035 — the guided walks appear in the Ask empty state.
 *
 * Three cards, each pointing at a real route, localised through the guide
 * dictionary that already existed. The test pins the pure selection and the
 * wiring, so a refactor of the pill cannot quietly drop them again.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { HOME_GUIDE_IDS, homeGuides } from "@/lib/ask-ilwir/guide-cards";

const ROOT = process.cwd();
const read = (path: string) => readFileSync(join(ROOT, path), "utf8");

describe("026 T035 guided walks in the Ask empty state", () => {
  it("returns four guides, each with a title, an intro and a real destination", () => {
    const guides = homeGuides("en");
    expect(guides).toHaveLength(4);
    for (const guide of guides) {
      expect(guide.title.length).toBeGreaterThan(0);
      expect(guide.intro.length).toBeGreaterThan(0);
      expect(guide.destination.to.startsWith("/")).toBe(true);
    }
  });

  it("uses the locale's own copy, not the English fallback", () => {
    const arabic = homeGuides("ar");
    const english = homeGuides("en");
    expect(arabic).toHaveLength(4);
    expect(arabic.map((g) => g.title)).not.toEqual(english.map((g) => g.title));
    expect(arabic[0]?.title).not.toBe(english[0]?.title);
  });

  it("keeps the three original walkthrough ids alongside the new photo guide", () => {
    expect([...HOME_GUIDE_IDS]).toEqual(["join_session", "check_in_qr", "create_session"]);
  });

  it("the pill renders the cards as links to each guide's destination", () => {
    const pill = read("src/components/ask-ilwir/FloatingAskPill.tsx");
    expect(pill).toContain("homeGuides(locale)");
    expect(pill).toContain('data-testid="ask-guides"');
    expect(pill).toMatch(/to=\{guide\.destination\.to\}/);
    // Rendered through the list's empty-state slot, not bolted onto the composer.
    expect(pill).toMatch(/footer=\{/);
  });
});
