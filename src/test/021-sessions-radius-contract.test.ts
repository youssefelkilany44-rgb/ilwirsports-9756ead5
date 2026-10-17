// 021 T022 / FR-008 — the radius recovery contract.
// An exact "N more beyond this radius" is only honest when the page was not
// truncated; otherwise the count is null and the UI must say "may be further away".
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { summariseRadiusRecovery } from "@/lib/sessions.functions";

const ROOT = join(__dirname, "..", "..");
const rows = (distances: Array<number | null>) => distances.map((distance_km) => ({ distance_km }));

describe("021 T022 radius recovery summary", () => {
  it("counts only outside rows whose distance is known", () => {
    expect(summariseRadiusRecovery(rows([3, 12, 51, 80]), 50, false)).toEqual({ beyondCount: 2, complete: true });
    expect(summariseRadiusRecovery(rows([1, 2, 3]), 50, false)).toEqual({ beyondCount: 0, complete: true });
  });

  it("treats an unknown distance as neither inside nor outside", () => {
    // Unknown coordinates are admitted by the list, but they are not evidence
    // that a session is beyond the radius.
    expect(summariseRadiusRecovery(rows([null, 70, null]), 50, false)).toEqual({ beyondCount: 1, complete: true });
  });

  it("never reports a count for a truncated page", () => {
    expect(summariseRadiusRecovery(rows([60, 70, 80]), 50, true)).toEqual({ beyondCount: null, complete: false });
  });

  it("the boundary is inclusive: exactly at the radius is inside", () => {
    expect(summariseRadiusRecovery(rows([50, 50.0001]), 50, false).beyondCount).toBe(1);
  });

  it("the handler exposes a distance-free mode and returns the summary", () => {
    const src = readFileSync(join(ROOT, "src/lib/sessions.functions.ts"), "utf8");
    expect(src).toContain("ignore_radius: z.boolean().default(false)");
    expect(src).toContain("!data.ignore_radius");
    expect(src).toContain("radiusRecovery");
    // Distance-free removes ONLY the distance filter.
    expect(src).toMatch(/distanceApplied\s*\n?\s*\?/);
  });

  it("lifecycle, join and privacy projections are untouched by this contract", () => {
    const src = readFileSync(join(ROOT, "src/lib/sessions.functions.ts"), "utf8");
    for (const untouched of ["join_session", "leave_session", "qr_token"]) {
      expect(src, untouched).not.toMatch(new RegExp(`radiusRecovery[\\s\\S]{0,200}${untouched}`));
    }
  });
});
