import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { sanitizeLikeValue, likeContains } from "@/lib/postgrest-like";

describe("sanitizeLikeValue — PostgREST .or() filter-injection guard", () => {
  it("strips the OR/group delimiters that break out of a filter value", () => {
    // The classic injection: a comma + a new column condition.
    const out = sanitizeLikeValue("x,id.eq.00000000-0000-0000-0000-000000000000");
    expect(out).not.toContain(",");
    expect(out).not.toContain("(");
    expect(out).not.toContain(")");
    // building the .or() string must yield exactly one extra clause boundary
    // (the one WE add), never one the searcher injected.
    const clause = `display_name.ilike.${likeContains("x,id.eq.abc")}`;
    expect(clause.split(",")).toHaveLength(1);
  });

  it("neutralizes parentheses used for in-list / grouping injection", () => {
    const out = sanitizeLikeValue("a(id.in.(1,2,3))b");
    expect(out).not.toMatch(/[(),]/);
  });

  it("escapes LIKE wildcards so they match literally", () => {
    expect(sanitizeLikeValue("50%_off")).toBe("50\\%\\_off");
    expect(sanitizeLikeValue("back\\slash")).toBe("back\\\\slash");
  });

  it("keeps legitimate name characters (dot, colon, @-handle, spaces)", () => {
    expect(sanitizeLikeValue("St. John")).toBe("St. John");
    expect(sanitizeLikeValue("a:b")).toBe("a:b");
    // collapses runs of whitespace produced by stripping delimiters
    expect(sanitizeLikeValue("a , b")).toBe("a b");
  });

  it("likeContains wraps the sanitized value as %contains%", () => {
    expect(likeContains("ali")).toBe("%ali%");
    expect(likeContains("ali,x")).toBe("%ali x%");
  });
});

describe("call sites route free-text search through the sanitizer", () => {
  it("chats universal search uses likeContains, not raw interpolation", () => {
    const src = readFileSync("src/lib/chats-search.functions.ts", "utf8");
    expect(src).toContain("likeContains(raw)");
    expect(src).not.toMatch(/raw\.replace\(\/\[%_\]/);
  });

  it("admin member search uses sanitizeLikeValue", () => {
    const src = readFileSync("src/lib/admin.functions.ts", "utf8");
    expect(src).toContain("sanitizeLikeValue(data.search)");
  });
});
