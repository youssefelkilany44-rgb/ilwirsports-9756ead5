// @vitest-environment happy-dom
import { describe, expect, it, vi, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  ADHKAR_CATALOG,
  APPROVED_FALLBACK_QURAN_CARDS,
  buildAdhkarStorageKey,
  getAdhkarForPeriod,
} from "@/lib/adhkar-catalog";
import {
  haptic,
  hapticBarakah,
  hapticSuccess,
  milestoneHaptic,
  setHapticEnabled,
} from "@/lib/haptics";

const ROOT = resolve(process.cwd());

describe("R152 — Deen Suite (DEEN-05, DEEN-09, DEEN-10, DEEN-11, DEEN-12) & Article Brain", () => {
  beforeEach(() => {
    setHapticEnabled(true);
  });

  it("DEEN-09: provides authentic morning & evening adhkar with verified sources and account-scoped storage keys", () => {
    const morning = getAdhkarForPeriod("morning");
    const evening = getAdhkarForPeriod("evening");
    expect(morning.length).toBeGreaterThanOrEqual(6);
    expect(evening.length).toBeGreaterThanOrEqual(6);
    expect(morning.some((a) => a.id === "morning-asbahna")).toBe(true);
    expect(evening.some((a) => a.id === "evening-amsayna")).toBe(true);
    for (const entry of ADHKAR_CATALOG) {
      expect(entry.source.length).toBeGreaterThan(8);
      expect(entry.arabic.length).toBeGreaterThan(5);
      expect(entry.targetCount).toBeGreaterThanOrEqual(1);
    }
    expect(APPROVED_FALLBACK_QURAN_CARDS.length).toBeGreaterThanOrEqual(2);
    expect(buildAdhkarStorageKey("user-a", "2026-11-30", "morning")).not.toBe(
      buildAdhkarStorageKey("user-b", "2026-11-30", "morning"),
    );
  });

  it("DEEN-10: disabled haptics preference is NEVER bypassed by force or milestone helpers", () => {
    const vibrateMock = vi.fn(() => true);
    Object.defineProperty(navigator, "vibrate", {
      value: vibrateMock,
      configurable: true,
    });
    setHapticEnabled(false);
    haptic(20);
    haptic(20, { force: true });
    hapticSuccess();
    hapticBarakah();
    milestoneHaptic();
    expect(vibrateMock).not.toHaveBeenCalled();

    setHapticEnabled(true);
    milestoneHaptic();
    expect(vibrateMock).toHaveBeenCalledTimes(1);
  });

  it("DEEN-05 & DEEN-09: wires AdhkarSection, Recharts DeenConsistencyStats, and 30d monthly feed into Deen tab", () => {
    const deenRoute = readFileSync(resolve(ROOT, "src/routes/_tabs.deen.tsx"), "utf8");
    const deenFn = readFileSync(resolve(ROOT, "src/lib/deen.functions.ts"), "utf8");
    const statsComp = readFileSync(
      resolve(ROOT, "src/components/deen/DeenConsistencyStats.tsx"),
      "utf8",
    );

    expect(deenRoute).toContain("AdhkarSection");
    expect(deenRoute).toContain("DeenConsistencyStats");
    expect(deenRoute).toContain("APPROVED_FALLBACK_QURAN_CARDS");
    expect(deenFn).toContain("monthly");
    expect(deenFn).toContain("hasLog");
    expect(statsComp).toContain("recharts");
    expect(statsComp).toContain("never a measure of spiritual worth");
  });

  it("Article Brain: store_get_article_skills degrades gracefully when receipts table is unavailable", () => {
    const toolSrc = readFileSync(
      resolve(ROOT, "src/lib/mcp/tools/store-get-article-skills.ts"),
      "utf8",
    );
    expect(toolSrc).toContain('receipt_state: z.enum(["readable", "unavailable"])');
    expect(toolSrc).toContain('receipt_state: "unavailable"');
    expect(toolSrc).not.toContain('"article_skills_unavailable"');
  });
});
