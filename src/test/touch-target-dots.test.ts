import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * RT-08/RT-09 — carousel-dot controls keep a 24px hit area (WCAG 2.2 SC 2.5.8).
 *
 * axe flagged sub-24px targets on /compete (since fixed) and /rewards. The
 * visual dot stays 6px; the BUTTON must be h-6 with an inner visual span.
 */
describe("RT-08 · dot controls meet the 24px minimum", () => {
  it("/compete season-step dots are 24px buttons with an inner visual dot", () => {
    const src = readFileSync(
      join(process.cwd(), "src/components/compete/LeagueSeasonExplainer.tsx"),
      "utf8",
    );
    expect(src).toMatch(/className="group flex h-6 items-center/);
  });

  it("/rewards insight dots are 24px buttons with an inner visual span", () => {
    const src = readFileSync(
      join(process.cwd(), "src/components/rewards/RewardsIntelligencePanel.tsx"),
      "utf8",
    );
    expect(src).toMatch(/className="flex h-6 items-center px-1\.5"/);
    expect(src).toMatch(/<span[\s\S]{0,200}?block h-1\.5 w-4 rounded-full/);
  });
});
