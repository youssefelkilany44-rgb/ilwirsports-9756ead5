import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { Constants, type Database } from "@/integrations/supabase/types";

const typesSource = readFileSync(
  resolve(process.cwd(), "src/integrations/supabase/types.ts"),
  "utf8",
);
const reviewAttendanceReason: Database["public"]["Enums"]["xp_reason"] = "review_attendance";

describe("review-attendance generated enum synchronization", () => {
  it("includes the live-verified label in the generated union and constants", () => {
    const enumUnion =
      /xp_reason:\s*([\s\S]*?)\n\s*}\n\s*CompositeTypes/.exec(typesSource)?.[1] ?? "";
    const constantsArray = /xp_reason:\s*\[([\s\S]*?)\]/.exec(typesSource)?.[1] ?? "";

    expect(reviewAttendanceReason).toBe("review_attendance");
    expect(Constants.public.Enums.xp_reason).toContain("review_attendance");
    expect(enumUnion).toMatch(/\|\s*"review_attendance"/);
    expect(constantsArray).toContain('"review_attendance"');
  });
});
