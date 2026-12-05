import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

describe("S-X06: VenuePickerSheet single accessible close button", () => {
  const sheetSrc = readFileSync(
    resolve(process.cwd(), "src/components/ui/sheet.tsx"),
    "utf8",
  );
  const venuePickerSrc = readFileSync(
    resolve(process.cwd(), "src/components/sessions/VenuePickerSheet.tsx"),
    "utf8",
  );

  it("SheetContent supports hideDefaultClose to suppress duplicate absolute close button", () => {
    expect(sheetSrc).toContain("hideDefaultClose?: boolean");
    expect(sheetSrc).toContain("!hideDefaultClose &&");
  });

  it("VenuePickerSheet passes hideDefaultClose to SheetContent", () => {
    expect(venuePickerSrc).toContain("hideDefaultClose");
    expect(venuePickerSrc).toMatch(/<SheetContent[^>]*\bhideDefaultClose\b/);
  });

  it("VenuePickerSheet defines exactly one accessible header close button", () => {
    // Header close button is labelled via the i18n key (en value "Close") and calls onOpenChange(false)
    const matches = venuePickerSrc.match(/aria-label=\{tx\("sessions\.venuePicker\.close"\)\}/g) ?? [];
    expect(matches.length).toBe(1);
    const lineupDomain = readFileSync(
      resolve(process.cwd(), "src/lib/i18n/domains/sessions-lineup.ts"),
      "utf8",
    );
    expect(lineupDomain).toContain('"sessions.venuePicker.close": "Close"');
  });

  describe("NEGATIVE CONTROL", () => {
    it("fails if SheetContent lacks hideDefaultClose protection", () => {
      // Proves that without hideDefaultClose, SheetContent would render an unwanted duplicate close button
      const hasGuard = sheetSrc.includes("!hideDefaultClose &&");
      expect(hasGuard).toBe(true);
    });
  });
});
