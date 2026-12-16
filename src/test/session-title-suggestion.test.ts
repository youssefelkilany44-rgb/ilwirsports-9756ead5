import { describe, expect, it } from "vitest";
import { shouldAdoptSportSeed } from "@/lib/session-rules";

// The seed-matching rule the wizard uses: a seed with any weekday in its slot.
const isDerived = (title: string, seed: string) => {
  const re = new RegExp(
    "^" +
      seed
        .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
        .replace(/Friday|Saturday|Sunday|Monday|Tuesday|Wednesday|Thursday/g, "(?:Friday|Saturday|Sunday|Monday|Tuesday|Wednesday|Thursday)") +
      "$",
  );
  return re.test(title);
};

describe("a sport change never overwrites a title someone typed", () => {
  const seeds = ["Friday Night Futsal", "Brotherhood Futsal"];

  it("fills a blank field", () => {
    expect(shouldAdoptSportSeed("", seeds, isDerived)).toBe(true);
    expect(shouldAdoptSportSeed("   ", seeds, isDerived)).toBe(true);
  });

  it("keeps its own seed aligned", () => {
    expect(shouldAdoptSportSeed("Saturday Night Futsal", seeds, isDerived)).toBe(true);
  });

  it("leaves a typed title alone", () => {
    // The exact case the host hit twice: typed words, then a sport change.
    expect(shouldAdoptSportSeed("QA linkage walk session", seeds, isDerived)).toBe(false);
    expect(shouldAdoptSportSeed("Sunday league with the lads", ["Friday Night Futsal"], isDerived)).toBe(false);
  });
});
