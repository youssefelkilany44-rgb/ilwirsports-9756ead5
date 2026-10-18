// 021 T029 / FR-015 — the exact-read helper must return every matching row, not a capped sample.
// The stub models PostgREST `.range(from, to)` inclusive semantics exactly, so a pagination bug
// (off-by-one, overlapping pages, stopping early) fails here rather than in production.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fetchAllRows } from "@/lib/admin-exact-reads.server";

const ROOT = join(__dirname, "..", "..");
const read = (file: string) => readFileSync(join(ROOT, file), "utf8");

/** Emulates a PostgREST builder: `.range(from,to)` returns an inclusive slice. */
function rangeBuilder(total: number) {
  const calls: Array<[number, number]> = [];
  return {
    calls,
    factory: () => ({
      range: async (from: number, to: number) => {
        calls.push([from, to]);
        const rows = Array.from({ length: Math.max(0, Math.min(to, total - 1) - from + 1) }, (_, k) => ({
          id: from + k,
        }));
        return { data: rows, error: null };
      },
    }),
  };
}

describe("021 T029 fetchAllRows", () => {
  it("returns every row across pages, not just the first page", async () => {
    const b = rangeBuilder(2500);
    const { rows, complete } = await fetchAllRows<{ id: number }>(b.factory, 1000);
    expect(rows).toHaveLength(2500);
    expect(complete).toBe(true);
    // Inclusive pages, no overlap and no gap.
    expect(b.calls).toEqual([
      [0, 999],
      [1000, 1999],
      [2000, 2999],
    ]);
    expect(new Set(rows.map((r) => r.id)).size).toBe(2500);
    expect(rows[2499].id).toBe(2499);
  });

  it("stops on a short page without an extra call", async () => {
    const b = rangeBuilder(1500);
    const { rows, complete } = await fetchAllRows<{ id: number }>(b.factory, 1000);
    expect(rows).toHaveLength(1500);
    expect(complete).toBe(true);
    expect(b.calls).toHaveLength(2);
  });

  it("an exactly-full last page still terminates on the empty page", async () => {
    const b = rangeBuilder(2000);
    const { rows, complete } = await fetchAllRows<{ id: number }>(b.factory, 1000);
    expect(rows).toHaveLength(2000);
    expect(complete).toBe(true);
    expect(b.calls).toHaveLength(3);
  });

  it("an empty table returns zero rows and is complete", async () => {
    const b = rangeBuilder(0);
    const { rows, complete } = await fetchAllRows(b.factory, 1000);
    expect(rows).toEqual([]);
    expect(complete).toBe(true);
  });

  it("reports incomplete rather than pretending a truncated read is exact", async () => {
    const b = rangeBuilder(5000);
    const { rows, complete } = await fetchAllRows<{ id: number }>(b.factory, 1000, 3000);
    expect(complete).toBe(false);
    expect(rows).toHaveLength(3000);
  });

  it("propagates a read error instead of returning a partial total", async () => {
    const factory = () => ({
      range: async () => ({ data: null, error: { message: "boom" } }),
    });
    await expect(fetchAllRows(factory, 1000)).rejects.toThrow("boom");
  });

  it("the three former capped sites read through the helper", () => {
    const admin = read("src/lib/admin.functions.ts");
    const truth = read("src/lib/admin-truth.functions.ts");
    const engagement = read("src/lib/admin-user-engagement.functions.ts");
    for (const [file, src] of [
      ["admin.functions.ts", admin],
      ["admin-truth.functions.ts", truth],
      ["admin-user-engagement.functions.ts", engagement],
    ] as const) {
      expect(src, file).toContain("fetchAllRows");
      expect(src, file).toContain("@/lib/admin-exact-reads.server");
    }
    // The caps that made the totals wrong are gone.
    expect(admin).not.toContain(".limit(1000)");
    expect(truth).not.toContain(".limit(20000)");
    expect(engagement).not.toContain(".limit(2000)");
  });
});

// 021 T074 — the analytics funnel was a 5000-row sample filtered in the browser.
describe("021 T074 analytics funnel is exact", () => {
  const ANALYTICS = readFileSync(join(ROOT, "src/routes/admin.analytics.tsx"), "utf8");

  it("no longer caps the onboarding event read", () => {
    expect(ANALYTICS).not.toContain(".limit(5000)");
  });

  it("pages through the shared pure helper, ordered by created_at then id", () => {
    expect(ANALYTICS).toContain('from "@/lib/exact-pages"');
    expect(ANALYTICS).toContain("fetchAllRows");
    expect(ANALYTICS).toContain('.order("created_at", { ascending: false })');
    expect(ANALYTICS).toContain('.order("id", { ascending: false })');
  });

  it("refuses to show a funnel when the read could not be completed", () => {
    expect(ANALYTICS).toContain("refusing to show a sampled funnel");
  });

  it("the helper is pure, so a browser route can import it", () => {
    const pure = readFileSync(join(ROOT, "src/lib/exact-pages.ts"), "utf8");
    expect(pure).not.toMatch(/client\.server|@\/integrations/);
  });
});
