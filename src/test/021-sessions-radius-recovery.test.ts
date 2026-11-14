// 021 T023 / FR-008 — the radius recovery UI.
// "Widen" steps to the next listed radius; "Show all" removes ONLY distance.
// Error, auth and loading states always take precedence over recovery copy.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { nextRadius } from "@/routes/_tabs.sessions";

const ROOT = join(__dirname, "..", "..");
const SRC = readFileSync(join(ROOT, "src/routes/_tabs.sessions.tsx"), "utf8");

describe("021 T023 radius recovery controls", () => {
  it("widen steps through the listed radii and stops at the widest", () => {
    expect(nextRadius(10)).toBe(25);
    expect(nextRadius(50)).toBe(100);
    expect(nextRadius(250)).toBe(500);
    expect(nextRadius(500)).toBe(500);
    expect(nextRadius(7)).toBe(10);
  });

  it("renders both recovery actions with 44px targets", () => {
    expect(SRC).toContain('data-testid="sessions-empty-radius"');
    expect(SRC).toContain('t("sessions.empty.radius.widen"');
    expect(SRC).toContain('t("sessions.empty.radius.showAll")');
    const block = SRC.slice(SRC.indexOf('data-testid="sessions-empty-radius"'), SRC.indexOf('data-testid="sessions-empty-radius"') + 2600);
    expect(block.match(/min-h-\[44px\]/g)?.length ?? 0).toBeGreaterThanOrEqual(2);
  });

  it("announces the state change politely", () => {
    const block = SRC.slice(SRC.indexOf('data-testid="sessions-empty-radius"') - 300, SRC.indexOf('data-testid="sessions-empty-radius"') + 200);
    expect(block).toContain('aria-live="polite"');
  });

  it("show-all removes distance only, keeping the other filters", () => {
    // The distance-free flag is a separate input; the filter object is untouched.
    // Unknown GPS also must not suppress the full browseable list.
    expect(SRC).toContain('ignore_radius: effectiveIgnoreRadius');
    expect(SRC).toContain('const effectiveIgnoreRadius = ignoreRadius || origin.source === "unknown"');
    expect(SRC).toContain("onShowAllDistances={() => setIgnoreRadius(true)}");
    expect(SRC).not.toMatch(/onShowAllDistances=\{\(\) => setFilters\(DEFAULT_FILTERS\)\}/);
  });

  it("error, auth and loading states precede the recovery copy", () => {
    const radiusAt = SRC.indexOf('data-testid="sessions-empty-radius"');
    const errorAt = SRC.indexOf('data-testid="sessions-empty-fallback"');
    const authAt = SRC.indexOf("<AuthLapseEmpty />", SRC.indexOf("if (!isLoading && list.length === 0)"));
    expect(errorAt).toBeGreaterThan(-1);
    expect(errorAt).toBeLessThan(radiusAt);
    expect(authAt).toBeGreaterThan(-1);
    expect(authAt).toBeLessThan(radiusAt);
    // The loading branch returns skeletons before any empty-state copy is chosen.
    expect(SRC.indexOf("PremiumSessionSkeleton")).toBeLessThan(radiusAt);
  });

  it("never claims a count when the summary is incomplete", () => {
    expect(SRC).toContain("!radiusRecovery.complete || beyond == null");
    expect(SRC).toContain('t("sessions.empty.radius.beyondUnknown")');
  });
});
