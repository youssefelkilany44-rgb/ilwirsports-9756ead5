import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { withSplitHalvesWhatsAppDetails } from "@/lib/sessions/split-halves-whatsapp-share";
import type { SplitHalvesConfig } from "@/lib/sessions/split-halves";

const config: SplitHalvesConfig = {
  enabled: true, halves_count: 3, segment_minutes_note: 25, currency: "MYR",
  tiers: [
    { halves: 3, price_cents: 1800 },
    { halves: 1, price_cents: 700 },
    { halves: 2, price_cents: 1300 },
  ],
};

describe("Spec036 A102 screenshot #2 — WhatsApp share mode", () => {
  it("keeps the entire previous share untouched when disabled", () => {
    const text = "TEAM A · ST Player 1\nJoin https://ilwirsports.app/...";
    expect(withSplitHalvesWhatsAppDetails(text, null)).toBe(text);
  });

  it("appends exact 1H/2H/FULL package prices but never invents H1/H2 placement", () => {
    const share = withSplitHalvesWhatsAppDetails("Existing authorized lineup", config);
    expect(share).toContain("Existing authorized lineup");
    expect(share).toContain("1H RM7.00 · 2H RM13.00 · FULL RM18.00");
    expect(share).toContain("host confirms rotation, exact playing periods and positions");
    expect(share).not.toMatch(/Player \d+.*H[123]/);
  });

  it("does not add invented participant names or positions", () => {
    const share = withSplitHalvesWhatsAppDetails("Privacy-safe team overview", config);
    expect(share).not.toContain("John");
    expect(share).not.toContain("Goalkeeper");
  });

  it("the session copy changes only when split mode config exists", () => {
    const file = readFileSync(resolve(process.cwd(), "src/routes/sessions.$sessionId.tsx"), "utf8");
    expect(file).toContain("withSplitHalvesWhatsAppDetails(standardLineupText, splitConfig, rosterPackages)");
    expect(file).toContain('splitConfig ? "Share match segments and the current lineup" : "Let your WhatsApp group see who joined"');
    expect(file).toContain("Share the current lineup and invite your teammates to fill open spots.");
  });
});
