import { beforeEach, describe, expect, it, vi } from "vitest";
const h = vi.hoisted(() => ({
  fees: [] as { fee_cents: number; currency: string | null }[],
  queries: [] as { table: string; select: string; filters: unknown[][]; start: number; end: number }[],
  fail: false,
  sport: true,
}));
vi.mock("@tanstack/react-start", () => ({ createServerFn: () => {
  const chain = { inputValidator: () => chain, handler: (fn: unknown) => fn };
  return chain;
} }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {
  from: (table: string) => {
    const record = { table, select: "", filters: [] as unknown[][], start: 0, end: 9 };
    h.queries.push(record);
    const result = () => {
      if (table === "sports") return { data: h.sport ? { id: "sport-1", name: "Futsal" } : null, error: null };
      if (table === "sessions" && record.select === "fee_cents,currency") {
        return { data: h.fail ? null : h.fees.slice(record.start, Math.min(record.end + 1, record.start + 7)), count: h.fees.length, error: h.fail ? { message: "private database detail" } : null };
      }
      return { data: [], error: null };
    };
    const q: any = { select: (columns: string) => { record.select = columns; return q; },
      eq: (...args: unknown[]) => { record.filters.push(args); return q; },
      ilike: (...args: unknown[]) => { record.filters.push(args); return q; },
      gte: (...args: unknown[]) => { record.filters.push(args); return q; },
      order: () => q, limit: () => q, not: () => q, in: () => q,
      range: (start: number, end: number) => { record.start = start; record.end = end; return q; },
      maybeSingle: async () => result(), then: (resolve: (value: unknown) => unknown) => Promise.resolve(result()).then(resolve),
    };
    return q;
  },
} }));
import { getCitySeoData } from "@/lib/seo-public.functions";
const run = () => (getCitySeoData as any)({ data: { sportSlug: "futsal", citySlug: "kuala-lumpur" } });
beforeEach(() => {
  h.fail = false; h.sport = true; h.queries = [];
  h.fees = Array.from({ length: 12 }, (_, index) => ({ fee_cents: index * 100, currency: "MYR" }));
  h.fees.push({ fee_cents: 500, currency: "SGD" }, { fee_cents: 2200, currency: "SGD" });
});

describe("T103 city summary uses the whole matching result, separated by currency", () => {
  it("counts beyond the ten displayed rows and includes extrema from later pages", async () => {
    const result = await run();
    expect(result.summary).toEqual({ count: 14, priceRanges: [
      { currency: "MYR", count: 12, minFeeCents: 0, maxFeeCents: 1100 },
      { currency: "SGD", count: 2, minFeeCents: 500, maxFeeCents: 2200 },
    ] });
    const queries = h.queries.filter((q) => q.select === "fee_cents,currency");
    expect(queries.length).toBeGreaterThan(1);
    for (const q of queries) expect(q.filters).toEqual(expect.arrayContaining([
      ["visibility", "public"], ["status", "scheduled"], ["sport_id", "sport-1"], ["city", "Kuala Lumpur"],
    ]));
  });
  it("unknown sports never substitute all sports in the city", async () => {
    h.sport = false;
    expect((await run()).summary).toEqual({ count: 0, priceRanges: [] });
    expect(h.queries.some((q) => q.table === "sessions")).toBe(false);
  });
  it("a failed summary read degrades without publishing a partial range or raw error", async () => {
    h.fail = true;
    const result = await run();
    expect(result.summary).toEqual({ count: 0, priceRanges: [] });
    expect(JSON.stringify(result)).not.toContain("private database detail");
  });
  it("empty matching data has no invented price range", async () => {
    h.fees = [];
    expect((await run()).summary).toEqual({ count: 0, priceRanges: [] });
  });
  it("keeps the session count but omits a price with no source currency", async () => {
    h.fees = [{ fee_cents: 1500, currency: null }];
    expect((await run()).summary).toEqual({ count: 1, priceRanges: [] });
  });
});
