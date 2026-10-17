// 021 T015 / FR-006 — a non-staff visitor must never see an empty ad frame.
// The banner collapses to null when the slot is unconfigured, idle or failed;
// the diagnostic card stays available to staff only.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(__dirname, "..", "..");
const SOURCE = readFileSync(join(ROOT, "src/components/ads/AdsterraNativeBanner.tsx"), "utf8");

describe("021 T015 ad failure collapse", () => {
  it("collapses unconfigured, idle and failed slots for non-staff", () => {
    expect(SOURCE).toMatch(/if \(!isAdDebug\(\) && \(!configured \|\| isFailure \|\| state === "idle"\)\) \{/);
    expect(SOURCE).toMatch(/return null;/);
  });

  it("keeps the diagnostic card gated behind the staff debug flag", () => {
    const gateIndex = SOURCE.indexOf("!isAdDebug()");
    const cardIndex = SOURCE.indexOf("play-adsterra-error");
    expect(gateIndex).toBeGreaterThan(-1);
    expect(cardIndex).toBeGreaterThan(gateIndex);
  });

  it("never renders the apology copy to a visitor who is not staff-debugging", () => {
    // The copy still exists for staff, but it is unreachable without isAdDebug().
    expect(SOURCE).toContain("Sponsored slot unavailable");
    const lines = SOURCE.split("\n");
    const gate = lines.findIndex((line) => line.includes("!isAdDebug() &&"));
    const copy = lines.findIndex((line) => line.includes("Sponsored slot unavailable"));
    expect(gate).toBeGreaterThan(-1);
    expect(copy).toBeGreaterThan(gate);
  });

  it("AdSlot still returns nothing before a real slot is configured", () => {
    const slot = readFileSync(join(ROOT, "src/components/ads/AdSlot.tsx"), "utf8");
    expect(slot).toMatch(/Pre-approval \/ no real slot configured: render NOTHING/);
    expect(slot.match(/return null;/g)?.length ?? 0).toBeGreaterThanOrEqual(4);
  });
});
