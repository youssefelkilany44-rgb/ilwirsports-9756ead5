// 021 T030 / FR-016 — stable paging with an exact total. The window and the label are pure. The audit list
// is source-checked for a total order (created_at then id) and an exact count, because a tie on created_at
// could otherwise shift a row across pages. Other capped lists are recorded as open in tasks.md.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pageWindow, showingLabel } from "@/lib/admin-page-window";

const ROOT = join(__dirname, "..", "..");
const AUDIT = readFileSync(join(ROOT, "src/lib/admin-audit-list.functions.ts"), "utf8");

describe("021 T030 page window and label", () => {
  it("maps an offset and limit to an inclusive range", () => {
    expect(pageWindow({ offset: 0, limit: 50 })).toEqual({ from: 0, to: 49 });
    expect(pageWindow({ offset: 100, limit: 50 })).toEqual({ from: 100, to: 149 });
  });

  it("labels a full first page and a partial last page against the exact total", () => {
    expect(showingLabel({ offset: 0, rowCount: 50, total: 127 })).toBe("Showing 1–50 of 127");
    expect(showingLabel({ offset: 100, rowCount: 27, total: 127 })).toBe("Showing 101–127 of 127");
  });

  it("says so when the list is empty, and when a page is past the end", () => {
    expect(showingLabel({ offset: 0, rowCount: 0, total: 0 })).toBe("No results");
    expect(showingLabel({ offset: 500, rowCount: 0, total: 127 })).toBe("No rows on this page of 127");
  });
});

describe("021 T030 audit list is a total order with an exact count", () => {
  it("orders by created_at then id, so equal timestamps cannot shift a row across pages", () => {
    const createdAt = AUDIT.indexOf('.order("created_at", { ascending: false })');
    const id = AUDIT.indexOf('.order("id", { ascending: false })');
    const range = AUDIT.indexOf(".range(data.offset");
    expect(createdAt).toBeGreaterThan(-1);
    expect(id).toBeGreaterThan(createdAt);
    expect(range).toBeGreaterThan(id);
  });

  it("reads the exact total for the same query that returns the rows", () => {
    expect(AUDIT).toContain('{ count: "exact" }');
    expect(AUDIT).toContain("total: count ?? rows?.length ?? 0");
  });
});
