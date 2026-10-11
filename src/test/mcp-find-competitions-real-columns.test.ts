/**
 * 2026-10-12, live: the MCP tool find_competitions returned
 * {"leagues":[],"tournaments":[]} while 5 leagues and 1 tournament exist.
 * It selected `sport_id, sports(name,slug)`, but neither table has sport_id
 * (leagues has a text `sport`), PostgREST rejected the query, and the tool
 * ignored the error: a failed read reported as "nothing to join".
 */
import { describe, expect, it, vi } from "vitest";
import type { ToolContext } from "@lovable.dev/mcp-js";

const mocks = vi.hoisted(() => ({
  supabaseForUser: vi.fn(),
  errorResult: vi.fn((message: string, code = "tool_error") => ({ isError: true, structuredContent: { error: { code, message } } })),
  jsonResult: vi.fn((payload: unknown) => ({ structuredContent: payload })),
}));
vi.mock("@/lib/mcp/tools/_admin", () => mocks);
import tool from "@/lib/mcp/tools/find-competitions";

const ctx = { isAuthenticated: () => true, getUserId: () => "u", getToken: () => "t" } as unknown as ToolContext;
const REAL_COLUMNS: Record<string, string[]> = {
  leagues: ["id", "name", "slug", "sport", "city", "status"],
  tournaments: ["id", "name", "city", "status", "starts_at"],
};
const ROWS: Record<string, any[]> = {
  leagues: [{ id: "l1", name: "KL Tennis Singles Flex League", slug: "kl", sport: "tennis", city: "Kuala Lumpur", status: "active" }],
  tournaments: [{ id: "t1", name: "Cup", city: null, status: "open", starts_at: "2026-11-01T00:00:00Z" }],
};
// A fake PostgREST: unknown columns or embeds fail the whole statement, like the real one.
function fakeDb() {
  return {
    from(table: string) {
      let cols = "";
      const filters: Array<[string, string]> = [];
      const q: any = {
        select(c: string) { cols = c; return q; },
        eq: () => q, neq: () => q, in: () => q, order: () => q,
        ilike(col: string, pat: string) { filters.push([col, pat.replace(/%/g, "").toLowerCase()]); return q; },
        limit: () => q,
        then(res: (v: unknown) => unknown) {
          const asked = cols.split(",").map((s) => s.trim()).filter(Boolean);
          const bad = [...asked, ...filters.map(([c]) => c)].find((c) => c.includes("(") || !REAL_COLUMNS[table].includes(c));
          const rows = ROWS[table].filter((r) => filters.every(([c, v]) => String(r[c] ?? "").toLowerCase().includes(v)));
          return Promise.resolve(bad ? { data: null, error: { message: `column ${table}.${bad} does not exist` } } : { data: rows, error: null }).then(res);
        },
      };
      return q;
    },
  };
}
const run = async (input: unknown) => (await (tool as any).handler(input, ctx)).structuredContent as any;

describe("find_competitions reads real columns and never hides a failed read", () => {
  it("returns the live leagues and tournaments", async () => {
    mocks.supabaseForUser.mockReturnValue(fakeDb());
    const out = await run({ type: "any" });
    expect(out.leagues.map((l: any) => l.name)).toEqual(["KL Tennis Singles Flex League"]);
    expect(out.tournaments.map((t: any) => t.name)).toEqual(["Cup"]);
  });

  it("filters leagues by the text sport column", async () => {
    mocks.supabaseForUser.mockReturnValue(fakeDb());
    expect((await run({ sport: "tennis", type: "league" })).leagues).toHaveLength(1);
    expect((await run({ sport: "futsal", type: "league" })).leagues).toHaveLength(0);
  });

  it("a sport filter never silently empties tournaments (they have no sport column): it says so", async () => {
    mocks.supabaseForUser.mockReturnValue(fakeDb());
    const out = await run({ sport: "padel", type: "any" });
    expect(out.tournaments).toHaveLength(1);
    expect(String(out.notes ?? "")).toMatch(/tournaments are not tagged by sport/i);
  });

  it("city/sport filters run in the database, before the limit", async () => {
    const calls: string[] = [];
    const db = fakeDb();
    mocks.supabaseForUser.mockReturnValue({
      from(t: string) {
        const q = db.from(t);
        q.ilike = (col: string) => { calls.push(`${t}.${col}`); return q; };
        return q;
      },
    });
    await run({ sport: "tennis", city: "Kuala", type: "any" });
    expect(calls).toEqual(expect.arrayContaining(["leagues.sport", "leagues.city", "tournaments.city"]));
  });

  it("NEGATIVE CONTROL: a failed read is an error, not an empty list", async () => {
    mocks.supabaseForUser.mockReturnValue({ from: () => { const q: any = { select: () => q, eq: () => q, neq: () => q, in: () => q, order: () => q, limit: () => q, then: (r: any) => Promise.resolve({ data: null, error: { message: "boom" } }).then(r) }; return q; } });
    const out = await run({ type: "any" });
    expect(out.error?.code).toBe("read_failed");
  });
});
