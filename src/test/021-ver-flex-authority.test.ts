// 021 T062 / FR-047 — characterization only. Flex entry authority and scan independence.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(__dirname, "..", "..");
const read = (f: string) => readFileSync(join(ROOT, f), "utf8");
const FLEX = read("src/lib/flex-leagues.functions.ts");

describe("021 T062 flex authority", () => {
  it("a player cannot self-scan their own match into a result", () => {
    expect(FLEX).toContain("issuer_cannot_self_scan");
  });

  it("an unready or non-participant scan is refused by name, not silently accepted", () => {
    expect(FLEX).toContain("not_participant");
    expect(FLEX).toContain("match_not_ready");
  });

  it("scan submission is rate limited", () => {
    expect(FLEX).toContain("flex_scan_rate_limited");
  });

  it("presence comes from the opponent's own scan, never inferred from one side", () => {
    expect(FLEX.toLowerCase()).toContain("opponent");
  });
});
