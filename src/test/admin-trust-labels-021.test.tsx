// 021 T032 / FR-005 — the admin "Today" label names the business timezone, not a user-city claim.
// The label must come from the one BUSINESS_TIME_ZONE constant so it cannot drift from the
// day-boundary logic. The source-level checks stay plain string checks (no multi-line regex).
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { BUSINESS_TIME_ZONE } from "@/lib/business-day";

const ROOT = join(__dirname, "..", "..");
const read = (file: string) => readFileSync(join(ROOT, file), "utf8");

describe("021 T032 neutral business-timezone label", () => {
  it("the business timezone constant is the Malaysia business zone the day boundary uses", () => {
    expect(BUSINESS_TIME_ZONE).toBe("Asia/Kuala_Lumpur");
  });

  it("StoreTodayStrip no longer hardcodes a city name in the Today label", () => {
    const src = read("src/components/admin/StoreTodayStrip.tsx");
    expect(src).not.toContain("· Kuala Lumpur");
    expect(src).not.toContain(">Kuala Lumpur<");
  });

  it("StoreTodayStrip labels the day with the business timezone abbreviation from the shared constant", () => {
    const src = read("src/components/admin/StoreTodayStrip.tsx");
    expect(src).toContain('import { BUSINESS_TIME_ZONE_LABEL } from "@/lib/business-day";');
    expect(src).toContain("{today.date} · {BUSINESS_TIME_ZONE_LABEL}");
  });

  it("the shared constant exports a neutral MYT abbreviation, not a city", () => {
    const src = read("src/lib/business-day.ts");
    expect(src).toContain('export const BUSINESS_TIME_ZONE_LABEL = "MYT";');
  });
});
