// 021 T014 / FR-004, FR-005, FR-043 — honest public counts and geography.
// A count is only a count when it was read; a missing one is unknown, not zero.
// The page must not name cities or claim verification it cannot evidence.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { countStateFor } from "@/components/home/GlobalProofTiles";

const ROOT = join(__dirname, "..", "..");

describe("021 T014 honest count states", () => {
  it("distinguishes loading, unknown, zero and ok", () => {
    expect(countStateFor(undefined)).toBe("loading");
    expect(countStateFor(null)).toBe("unknown");
    expect(countStateFor(Number.NaN)).toBe("unknown");
    expect(countStateFor(0)).toBe("zero");
    expect(countStateFor(12)).toBe("ok");
  });

  it("a missing value can never be mistaken for a confirmed zero", () => {
    expect(countStateFor(null)).not.toBe(countStateFor(0));
  });

  it("the tile renders the state it computed, and a missing count shows no 0", () => {
    const src = readFileSync(join(ROOT, "src/components/home/GlobalProofTiles.tsx"), "utf8");
    expect(src).toContain("const countState = countStateFor(s.raw);");
    expect(src).toContain("data-count-state={countState}");
    // The fallback display is an em dash, not a numeric zero.
    expect(src).toContain('const displayValue = hasValue ? String(s.raw) : "—";');
  });

  it("the home intro no longer names a city or claims verified venues", () => {
    const src = readFileSync(join(ROOT, "src/components/home/HomeIntro.tsx"), "utf8");
    expect(src).not.toContain("Kuala Lumpur");
    expect(src).not.toMatch(/verified venues/i);
    expect(src).toContain("near you");
  });

  it("the play page no longer claims a city or an undefined player total", () => {
    const src = readFileSync(join(ROOT, "src/routes/play.tsx"), "utf8");
    expect(src).not.toContain('"Kuala Lumpur"');
    expect(src).not.toContain("playerCount");
  });
});
