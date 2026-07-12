import { describe, expect, it } from "vitest";
import {
  filterMessagesByQuery,
  matchesQuery,
  paginateMatchesFromEnd,
  type SearchableMessage,
} from "@/lib/dm-search";

const mk = (
  id: string,
  body: string | null,
  created_at = "2026-01-01T00:00:00Z",
): SearchableMessage => ({ id, body, created_at });

describe("matchesQuery", () => {
  it("returns true for an empty query (no filter)", () => {
    expect(matchesQuery({ body: "anything" }, "")).toBe(true);
    expect(matchesQuery({ body: null }, "   ")).toBe(true);
  });

  it("is case-insensitive", () => {
    expect(matchesQuery({ body: "Hello World" }, "hello")).toBe(true);
    expect(matchesQuery({ body: "Hello World" }, "WORLD")).toBe(true);
  });

  it("treats null bodies as non-matching when a query exists", () => {
    expect(matchesQuery({ body: null }, "hi")).toBe(false);
  });

  it("supports special characters as literal substrings", () => {
    expect(matchesQuery({ body: "Meet @ 5pm?" }, "@ 5")).toBe(true);
    expect(matchesQuery({ body: "100% great!" }, "100%")).toBe(true);
    expect(matchesQuery({ body: "regex .*+?[](){}" }, ".*+?")).toBe(true);
  });

  it("supports unicode and emoji", () => {
    expect(matchesQuery({ body: "Café ☕ open" }, "café")).toBe(true);
    expect(matchesQuery({ body: "Goal! ⚽️" }, "⚽️")).toBe(true);
  });
});

describe("filterMessagesByQuery", () => {
  const corpus: SearchableMessage[] = [
    mk("1", "Salaam akhi"),
    mk("2", "When is the match?"),
    mk("3", null),
    mk("4", "MATCH starts at 7"),
    mk("5", "padel tomorrow"),
  ];

  it("returns all messages for an empty query", () => {
    expect(filterMessagesByQuery(corpus, "").map((m) => m.id)).toEqual(["1", "2", "3", "4", "5"]);
  });

  it("filters case-insensitively", () => {
    expect(filterMessagesByQuery(corpus, "match").map((m) => m.id)).toEqual(["2", "4"]);
  });

  it("returns [] when no message matches", () => {
    expect(filterMessagesByQuery(corpus, "xyz")).toEqual([]);
  });

  it("does not mutate the source array", () => {
    const before = corpus.slice();
    filterMessagesByQuery(corpus, "match");
    expect(corpus).toEqual(before);
  });

  it("scales to large conversations", () => {
    const big: SearchableMessage[] = Array.from({ length: 5000 }, (_, i) =>
      mk(String(i), i % 250 === 0 ? `needle ${i}` : `hay ${i}`),
    );
    const t0 = performance.now();
    const hits = filterMessagesByQuery(big, "needle");
    const dt = performance.now() - t0;
    expect(hits.length).toBe(20);
    expect(dt).toBeLessThan(100); // sanity bound, generous for CI
  });
});

describe("paginateMatchesFromEnd", () => {
  const matches = Array.from({ length: 123 }, (_, i) => ({ id: i }));

  it("page 1 returns the newest pageSize items", () => {
    const r = paginateMatchesFromEnd(matches, 1, 50);
    expect(r.visible).toHaveLength(50);
    expect(r.visible[0].id).toBe(73);
    expect(r.visible.at(-1)?.id).toBe(122);
    expect(r.hasMore).toBe(true);
    expect(r.remaining).toBe(73);
  });

  it("page 2 extends backwards by another pageSize", () => {
    const r = paginateMatchesFromEnd(matches, 2, 50);
    expect(r.visible).toHaveLength(100);
    expect(r.visible[0].id).toBe(23);
    expect(r.hasMore).toBe(true);
    expect(r.remaining).toBe(23);
  });

  it("final page returns all items and hasMore=false", () => {
    const r = paginateMatchesFromEnd(matches, 3, 50);
    expect(r.visible).toHaveLength(123);
    expect(r.hasMore).toBe(false);
    expect(r.remaining).toBe(0);
  });

  it("clamps page and pageSize to safe values", () => {
    expect(paginateMatchesFromEnd(matches, 0, 10).visible).toHaveLength(10);
    expect(paginateMatchesFromEnd(matches, -5, 10).visible).toHaveLength(10);
    expect(paginateMatchesFromEnd(matches, 1, 0).visible).toHaveLength(1);
  });

  it("handles empty input", () => {
    const r = paginateMatchesFromEnd([], 1, 50);
    expect(r.visible).toEqual([]);
    expect(r.hasMore).toBe(false);
    expect(r.remaining).toBe(0);
  });
});
