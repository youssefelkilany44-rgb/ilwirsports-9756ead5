import { describe, it, expect } from "vitest";
import {
  filterAndSortPlaySponsors,
} from "@/lib/play-page-helpers";

const s = (id: string, play_page_order: number, extra: Record<string, unknown> = {}) => ({
  id,
  name: `Sponsor ${id}`,
  play_page_order,
  active: true,
  show_on_play_page: true,
  ...extra,
});

describe("filterAndSortPlaySponsors", () => {
  it("returns [] on null/undefined/non-array input", () => {
    expect(filterAndSortPlaySponsors(null)).toEqual([]);
    expect(filterAndSortPlaySponsors(undefined)).toEqual([]);
    // @ts-expect-error – guard test
    expect(filterAndSortPlaySponsors("nope")).toEqual([]);
  });

  it("excludes sponsors where show_on_play_page === false", () => {
    const out = filterAndSortPlaySponsors([
      s("a", 1),
      s("b", 2, { show_on_play_page: false }),
      s("c", 3),
    ]);
    expect(out.map((x) => x.id)).toEqual(["a", "c"]);
  });

  it("excludes inactive sponsors", () => {
    const out = filterAndSortPlaySponsors([s("a", 1, { active: false }), s("b", 2)]);
    expect(out.map((x) => x.id)).toEqual(["b"]);
  });

  it("orders by play_page_order ascending", () => {
    const out = filterAndSortPlaySponsors([s("c", 30), s("a", 10), s("b", 20)]);
    expect(out.map((x) => x.id)).toEqual(["a", "b", "c"]);
  });

  it("breaks ties on id for stable ordering", () => {
    const out = filterAndSortPlaySponsors([s("z", 5), s("a", 5), s("m", 5)]);
    expect(out.map((x) => x.id)).toEqual(["a", "m", "z"]);
  });

  it("treats NaN/missing order as last (999)", () => {
    const out = filterAndSortPlaySponsors([s("a", Number.NaN as unknown as number), s("b", 1)]);
    expect(out.map((x) => x.id)).toEqual(["b", "a"]);
  });
});
