import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  hourInTz as hourFromPrayerReference,
  localDateInTz as dateFromPrayerReference,
  weekdayInTz as weekdayFromPrayerReference,
} from "@/lib/prayer-reference";
import { hourInTz, localDateInTz, weekdayInTz } from "@/lib/time-zone";

const ROOT = process.cwd();
const CLIENT_FACING_SERVER_FUNCTIONS = [
  "src/lib/achievements.functions.ts",
  "src/lib/athlete-stats.functions.ts",
  "src/lib/deen.functions.ts",
  "src/lib/profile.functions.ts",
];

describe("timezone helper client boundary", () => {
  it("preserves prayer-reference's public clock helpers", () => {
    const instant = new Date("2026-09-22T16:30:00.000Z");
    const timezone = "Asia/Kuala_Lumpur";

    expect(localDateInTz(instant, timezone)).toBe(dateFromPrayerReference(instant, timezone));
    expect(hourInTz(instant, timezone)).toBe(hourFromPrayerReference(instant, timezone));
    expect(weekdayInTz(instant, timezone)).toBe(weekdayFromPrayerReference(instant, timezone));
  });

  it("keeps client-facing server-function modules off the JAKIM geometry boundary", () => {
    for (const path of CLIENT_FACING_SERVER_FUNCTIONS) {
      const source = readFileSync(resolve(ROOT, path), "utf8");
      expect(source, path).not.toContain('from "@/lib/prayer-reference"');
    }

    const reference = readFileSync(resolve(ROOT, "src/lib/prayer-reference.ts"), "utf8");
    expect(reference).toContain('from "./prayer-jakim-states.data"');
    expect(reference).toContain('from "./time-zone"');
  });
});
