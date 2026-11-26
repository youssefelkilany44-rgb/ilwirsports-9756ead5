import { describe, expect, it } from "vitest";
import { buildDuaSearchIndex, normalizeDuaSearch, searchDuas, resolveDuaSelectionIndex } from "@/lib/dua-search";

const duas = [
  { id: "first", slug: "steadfastness", title: "Patience in hardship", arabic: "رَبَّنَا أَفْرِغْ عَلَيْنَا صَبْرًا", transliteration: "Rabbanā afrigh ʿalaynā ṣabran", meaning: "Patience during difficulty", category: "patience" },
  { id: "second", slug: "match-preparation", title: "Before a match", arabic: "بِسْمِ اللَّهِ", transliteration: "Bismillāh", meaning: "Beginning with the name of Allah", category: "before-match", keywords: ["competition"], lifeSituations: ["kickoff"] },
  { id: "third", slug: "strength", title: "Strength and resilience", arabic: "اللَّهُمَّ", transliteration: "Allāhumma", meaning: "Strength through patience", category: "strength" },
];
const index = buildDuaSearchIndex(duas, (dua) => dua.category === "patience" ? ["sabr", "perseverance"] : []);

describe("local dua full-text search", () => {
  it("normalizes Arabic harakat, alef and tatweel without changing displayed content", () => {
    expect(normalizeDuaSearch("رَبَّنَا أَفْرِغْ عَلَيْنَا صَبْرًا")).toBe("ربنا افرغ علينا صبرا");
    expect(normalizeDuaSearch("اللـه")).toBe("الله");
    expect(searchDuas(index, "ربنا افرغ").map((dua) => dua.id)).toEqual(["first"]);
    expect(searchDuas(index, "صبرا")[0]?.arabic).toBe(duas[0].arabic);
  });
  it("matches transliteration with or without Latin diacritics", () => {
    expect(searchDuas(index, "rabbana sabran").map((dua) => dua.id)).toEqual(["first"]);
    expect(searchDuas(index, "bismillah").map((dua) => dua.id)).toEqual(["second"]);
  });
  it("matches category context, actual keywords and situations", () => {
    expect(searchDuas(index, "perseverance").map((dua) => dua.id)).toEqual(["first"]);
    expect(searchDuas(index, "competition kickoff").map((dua) => dua.id)).toEqual(["second"]);
  });
  it("ranks title evidence ahead of a meaning-only occurrence", () => {
    expect(searchDuas(index, "patience").map((dua) => dua.id)).toEqual(["first", "third"]);
  });
  it("accepts a bounded typo and prefix but not unrelated short fuzzy terms", () => {
    expect(searchDuas(index, "patienc").map((dua) => dua.id)).toEqual(["first", "third"]);
    expect(searchDuas(index, "patienec")[0]?.id).toBe("first");
    expect(searchDuas(index, "xqz")).toEqual([]);
  });
  it("requires every distinct query term and returns an empty result truthfully", () => {
    expect(searchDuas(index, "patience hardship").map((dua) => dua.id)).toEqual(["first"]);
    expect(searchDuas(index, "patience impossible")).toEqual([]);
  });
  it("keeps original content and ordering when the query is blank", () => {
    expect(searchDuas(index, "   ")).toEqual(duas);
    expect(searchDuas(index, "strength")[0]).toBe(duas[2]);
    expect(searchDuas(index, "")[0]).toBe(duas[0]);
  });
  it("preserves a selected identity across reordering and uses a safe fallback otherwise", () => {
    expect(resolveDuaSelectionIndex([duas[2], duas[0]], "first")).toBe(1);
    expect(resolveDuaSelectionIndex([duas[1]], "first", 99)).toBe(0);
    expect(resolveDuaSelectionIndex(duas, null, 1)).toBe(1);
    expect(resolveDuaSelectionIndex(duas, null, -8)).toBe(0);
    expect(resolveDuaSelectionIndex([], "first")).toBe(-1);
  });
});
