import { readFileSync } from "node:fs";
import ts from "typescript";
import { describe, expect, it, vi } from "vitest";

// Execute the actual post-create block without running unrelated creation hooks.
const source = readFileSync("src/lib/sessions.functions.ts", "utf8");
const start = source.indexOf("    // Best-effort linking after the atomic create;");
const end = source.indexOf("    // Spec 018 FR-018-08", start);
if (start < 0 || end < start) throw new Error("Venue linking block missing");
const block = ts.transpileModule(source.slice(start, end), {
  compilerOptions: { target: ts.ScriptTarget.ES2022 },
}).outputText;
const run = new Function("supabase", "data", "row", `return (async () => {${block}})();`) as
  (client: unknown, data: Record<string, unknown>, row: { id: string }) => Promise<void>;

function fixture(venues: { id: string }[], failure?: "lookup" | "update" | "throw") {
  const filters: unknown[][] = [];
  const update = vi.fn(() => ({ eq: vi.fn(async () => {
    if (failure === "throw") throw new Error("Network unavailable");
    return { error: failure === "update" ? { message: "Update denied" } : null };
  }) }));
  const query = {
    select: vi.fn(() => query),
    eq: vi.fn((...args: unknown[]) => { filters.push(args); return query; }),
    gte: vi.fn((...args: unknown[]) => { filters.push(["gte", ...args]); return query; }),
    lte: vi.fn((...args: unknown[]) => { filters.push(["lte", ...args]); return query; }),
    limit: vi.fn(async () => ({ data: venues.slice(0, 2), error: failure === "lookup" ? { message: "Lookup denied" } : null })),
  };
  const from = vi.fn((table: string) => table === "venues" ? query : { update });
  return { client: { from }, from, query, update, filters };
}

const coordinates = { lat: 3, lng: 101 };
const session = { id: "created-session" };

describe("creation-time best-effort venue linking", () => {
  it("links exactly one active venue inside the inclusive 0.001 degree box", async () => {
    const f = fixture([{ id: "only-venue" }]);
    await run(f.client, { ...coordinates, venue_id: null }, session);
    expect(f.filters).toEqual([
      ["is_active", true], ["gte", "lat", 2.999], ["lte", "lat", 3.001],
      ["gte", "lng", 100.999], ["lte", "lng", 101.001],
    ]);
    expect(f.query.limit).toHaveBeenCalledWith(2);
    expect(f.update).toHaveBeenCalledWith({ venue_id: "only-venue" });
    expect(f.update.mock.results[0]?.value.eq).toHaveBeenCalledWith("id", session.id);
  });

  it("also links when the host venue id is missing", async () => {
    const f = fixture([{ id: "only-venue" }]);
    await run(f.client, coordinates, session);
    expect(f.update).toHaveBeenCalledWith({ venue_id: "only-venue" });
  });

  it.each([[], [{ id: "one" }, { id: "two" }], [{ id: "one" }, { id: "two" }, { id: "three" }]])(
    "does not update for zero or multiple candidates: %j", async (...candidates) => {
      const f = fixture(candidates as { id: string }[]);
      await run(f.client, coordinates, session);
      expect(f.update).not.toHaveBeenCalled();
    },
  );

  it.each([{ ...coordinates, venue_id: "host-venue" }, { lat: null, lng: 101 }, { lat: 3 }, { lat: "3", lng: 101 }])(
    "skips lookup when a host venue exists or coordinates are not numbers: %j", async (data) => {
      const f = fixture([{ id: "only-venue" }]);
      await run(f.client, data, session);
      expect(f.from).not.toHaveBeenCalled();
    },
  );

  it.each(["lookup", "update", "throw"] as const)("never rejects creation after a %s failure", async (failure) => {
    const warning = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const f = fixture([{ id: "only-venue" }], failure);
      await expect(run(f.client, coordinates, session)).resolves.toBeUndefined();
      expect(warning).toHaveBeenCalledOnce();
      if (failure === "lookup") expect(f.update).not.toHaveBeenCalled();
    } finally {
      warning.mockRestore();
    }
  });
});