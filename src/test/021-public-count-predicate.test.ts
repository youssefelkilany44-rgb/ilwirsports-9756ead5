// 021 T004 — the open-session predicate must be single-sourced.
// Home and /play currently count unfiltered rows (RED). After T013 both call
// getOpenSessionSnapshot, which applies visibility + status + start_at >= asOf.
import { describe, expect, it } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(__dirname, "..", "..");
const HOME = readFileSync(join(ROOT, "src/lib/home.functions.ts"), "utf8");
const PLAY = readFileSync(join(ROOT, "src/lib/play-page.functions.ts"), "utf8");

describe("021 T004 open-session predicate", () => {
  it("home and play both delegate to the shared snapshot", () => {
    expect(existsSync(join(ROOT, "src/lib/public-discovery-stats.server.ts"))).toBe(true);
    expect(HOME).toMatch(/getOpenSessionSnapshot\(/);
    expect(PLAY).toMatch(/getOpenSessionSnapshot\(/);
  });

  it("no public count query over sessions is left unfiltered", () => {
    // An unfiltered head count is `.from("sessions").select(..., {count:"exact", head:true})`
    // with no `.eq("visibility"` / `.in("status"` before the count is taken.
    const unfiltered = /from\("sessions"\)\s*\.select\([^)]*count:\s*"exact"[^)]*\)\s*(?!\.(eq|in|gte)\b)/;
    expect(HOME).not.toMatch(unfiltered);
    expect(PLAY).not.toMatch(unfiltered);
  });
});
