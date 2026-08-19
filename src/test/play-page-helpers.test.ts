import { describe, it, expect } from "vitest";
import {
  filterAndSortPlaySponsors,
  parsePlayPageConfig,
  computeAdInsertIndex,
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

describe("parsePlayPageConfig", () => {
  it("returns safe defaults for null/undefined/empty", () => {
    expect(parsePlayPageConfig(undefined)).toEqual({
      adEnabled: false,
      adScriptId: null,
      adsterraScriptUrl: null,
      adsterraContainerId: null,
      adPosition: 1,
    });
    expect(parsePlayPageConfig(null)).toEqual({
      adEnabled: false,
      adScriptId: null,
      adsterraScriptUrl: null,
      adsterraContainerId: null,
      adPosition: 1,
    });
    expect(parsePlayPageConfig({})).toEqual({
      adEnabled: false,
      adScriptId: null,
      adsterraScriptUrl: null,
      adsterraContainerId: null,
      adPosition: 1,
    });
  });

  it("enables ad only when ad_enabled is truthy AND ad_script_id is valid", () => {
    expect(parsePlayPageConfig({ ad_enabled: true, ad_script_id: "abc123" }).adEnabled).toBe(true);
    expect(parsePlayPageConfig({ ad_enabled: "true", ad_script_id: "abc-123_xy" }).adEnabled).toBe(
      true,
    );
  });

  it("disables ad when script id missing, empty, or malformed", () => {
    expect(parsePlayPageConfig({ ad_enabled: true }).adEnabled).toBe(false);
    expect(parsePlayPageConfig({ ad_enabled: true, ad_script_id: "" }).adEnabled).toBe(false);
    expect(parsePlayPageConfig({ ad_enabled: true, ad_script_id: "   " }).adEnabled).toBe(false);
    expect(parsePlayPageConfig({ ad_enabled: true, ad_script_id: "ab" }).adEnabled).toBe(false);
    expect(parsePlayPageConfig({ ad_enabled: true, ad_script_id: "bad id!" }).adEnabled).toBe(
      false,
    );
  });

  it("disables ad when ad_enabled is false even with valid id", () => {
    expect(parsePlayPageConfig({ ad_enabled: false, ad_script_id: "abc123" }).adEnabled).toBe(
      false,
    );
  });

  it("clamps ad_position to >= 1 and floors floats; defaults garbage to 1", () => {
    expect(parsePlayPageConfig({ ad_position: 3 }).adPosition).toBe(3);
    expect(parsePlayPageConfig({ ad_position: 2.7 }).adPosition).toBe(2);
    expect(parsePlayPageConfig({ ad_position: 0 }).adPosition).toBe(1);
    expect(parsePlayPageConfig({ ad_position: -5 }).adPosition).toBe(1);
    expect(parsePlayPageConfig({ ad_position: "nope" }).adPosition).toBe(1);
  });

  it("never throws on completely malformed input", () => {
    expect(() =>
      parsePlayPageConfig({ ad_enabled: { weird: true } as unknown as boolean }),
    ).not.toThrow();
  });
});

describe("computeAdInsertIndex", () => {
  it("returns 0-based slot for valid positions", () => {
    expect(computeAdInsertIndex(4, 1)).toBe(0);
    expect(computeAdInsertIndex(4, 3)).toBe(2);
  });
  it("clamps past the end to sponsorCount (append)", () => {
    expect(computeAdInsertIndex(2, 10)).toBe(2);
  });
  it("clamps negative / zero to 0", () => {
    expect(computeAdInsertIndex(3, 0)).toBe(0);
    expect(computeAdInsertIndex(3, -1)).toBe(0);
  });
  it("works on empty sponsor list", () => {
    expect(computeAdInsertIndex(0, 5)).toBe(0);
  });
});
