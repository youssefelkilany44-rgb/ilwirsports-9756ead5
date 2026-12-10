import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { clampMetaDescription, isQaOrTestArticle, META_DESCRIPTION_MAX } from "@/lib/article-seo-text";

describe("article meta description comes from meta_description, not the raw excerpt", () => {
  it("keeps a generated 135-165 character description untouched", () => {
    const generated = "Futsal in Kuala Lumpur is played on covered courts across Setapak, Ampang and Bukit Jalil, with evening kickoffs most nights of the week.";
    expect(generated.length).toBeGreaterThanOrEqual(135);
    expect(generated.length).toBeLessThanOrEqual(165);
    expect(clampMetaDescription(generated)).toBe(generated);
  });

  it("trims an over-long excerpt at a word boundary instead of mid-sentence", () => {
    const excerpt = "x".repeat(0) + "Futsal courts across Kuala Lumpur fill up fast on weekday evenings, so booking ahead matters. This guide walks through the venues that stay open late, what they charge, how the surface differs between rubber, turf and wood, and the etiquette players expect when they arrive without a team.";
    expect(excerpt.length).toBeGreaterThan(META_DESCRIPTION_MAX);
    const out = clampMetaDescription(excerpt);
    expect(out.length).toBeLessThanOrEqual(META_DESCRIPTION_MAX + 1);
    expect(out.endsWith("\u2026")).toBe(true);
    expect(out).not.toContain("  ");
    // No half-words: the character before the ellipsis is the end of a word.
    expect(/[a-z]\u2026$/.test(out)).toBe(true);
  });

  it("collapses whitespace and returns the title-safe empty string", () => {
    expect(clampMetaDescription("  a   b  ")).toBe("a b");
    expect(clampMetaDescription("")).toBe("");
  });

  it("the route head prefers meta_description and only falls back to the excerpt", () => {
    const src = readFileSync("src/routes/blog.$slug.tsx", "utf8");
    expect(src).toContain('(loaderData.meta_description ?? "").trim() || (loaderData.excerpt ?? "").trim()');
    expect(src).toContain("clampMetaDescription(");
  });
});

describe("related articles never recommend QA fixtures", () => {
  it("flags the three fixture stories main saw", () => {
    expect(isQaOrTestArticle("qa-team-sheet-series-test", "QA Team Sheet Series Test")).toBe(true);
    expect(isQaOrTestArticle("qa-join-check", "QA join check")).toBe(true);
    expect(isQaOrTestArticle("test-friday-night-futsal", "test-friday-night-futsal")).toBe(true);
    expect(isQaOrTestArticle("friday-night-futsal-4-test", "Friday Night Futsal 4")).toBe(true);
    expect(isQaOrTestArticle("something", "E2E run")).toBe(true);
  });

  it("leaves a genuine guide with the word test in it alone", () => {
    expect(isQaOrTestArticle("futsal-basics-kuala-lumpur", "Futsal basics in Kuala Lumpur")).toBe(false);
    expect(isQaOrTestArticle("bleep-test-guide", "How to run a bleep test")).toBe(false);
    expect(isQaOrTestArticle("padel-court-guide", "Padel court guide")).toBe(false);
  });

  it("the related query filters fixtures out and stops returning metadata", () => {
    const src = readFileSync("src/lib/admin-articles.functions.ts", "utf8");
    const start = src.indexOf("export const getRelatedArticles");
    const block = src.slice(start, start + 4000);
    expect(block).toContain(".or(excludesNonIndexableSessionArticles)");
    expect(block).toContain("isQaOrTestArticle(slug");
    expect(block).toContain("meta.qa === true || meta.qa_fixture === true");
  });
});
