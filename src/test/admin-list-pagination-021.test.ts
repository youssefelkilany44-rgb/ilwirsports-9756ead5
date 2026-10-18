// 021 T030 / FR-016 — stable paging with an exact total. The window and the label are pure. The audit list
// is source-checked for a total order (created_at then id) and an exact count, because a tie on created_at
// could otherwise shift a row across pages. Other capped lists are recorded as open in tasks.md.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pageWindow, showingLabel } from "@/lib/admin-page-window";
import { applyStablePage, toListPage } from "@/lib/admin-list-page";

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

type Row = { id: string; created_at: string; status: string };
type FakeResult = { data: Row[] | null; error: null; count: number | null };
type FakeQuery = {
  eq(column: keyof Row, value: unknown): FakeQuery;
  order(column: keyof Row, options: { ascending: boolean }): FakeQuery;
  range(from: number, to: number): FakeQuery;
  then(resolve: (value: FakeResult) => unknown): Promise<unknown>;
};

const TS = "2026-10-19T00:00:00.000Z";

function makeRows(n: number, statusOf: (i: number) => string): Row[] {
  return Array.from({ length: n }, (_, i) => ({
    id: `r${String(i).padStart(5, "0")}`,
    created_at: TS,
    status: statusOf(i),
  }));
}

// Mulberry32: a seeded generator, so a failing run can be replayed exactly.
function seeded(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let x = Math.imul(t ^ (t >>> 15), 1 | t);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

// A PostgREST-shaped query over an in-memory table: eq, order and range are applied in the order given, and
// awaiting it returns { data, error, count } for the filtered set. The database gives no order among equal sort
// keys, so each request shuffles the rows first; a total order (created_at, then id) is the only thing that makes
// the pages line up.
function fakeTable(rows: Row[], seed: number): FakeQuery {
  const random = seeded(seed);
  const filters: Array<(r: Row) => boolean> = [];
  const sorts: Array<{ column: keyof Row; ascending: boolean }> = [];
  let window: { from: number; to: number } | null = null;
  const query: FakeQuery = {
    eq(column, value) {
      filters.push((r) => r[column] === value);
      return query;
    },
    order(column, options) {
      sorts.push({ column, ascending: options.ascending });
      return query;
    },
    range(from, to) {
      window = { from, to };
      return query;
    },
    then(resolve) {
      const matched = rows.filter((r) => filters.every((f) => f(r)));
      const shuffled = matched
        .map((r) => ({ r, k: random() }))
        .sort((a, b) => a.k - b.k)
        .map((x) => x.r);
      const sorted = shuffled.sort((a, b) => {
        for (const s of sorts) {
          if (a[s.column] === b[s.column]) continue;
          const cmp = a[s.column] < b[s.column] ? -1 : 1;
          return s.ascending ? cmp : -cmp;
        }
        return 0;
      });
      const data = window ? sorted.slice(window.from, window.to + 1) : sorted;
      return Promise.resolve({ data, error: null, count: matched.length }).then(resolve);
    },
  };
  return query;
}

async function readAllPages(
  rows: Row[],
  options: { stable: boolean; limit: number; seed: number; filter?: string },
) {
  const ids: string[] = [];
  const totals: number[] = [];
  for (let offset = 0; offset <= rows.length; offset += options.limit) {
    let q = fakeTable(rows, options.seed + offset);
    if (options.filter) q = q.eq("status", options.filter);
    const query = options.stable
      ? applyStablePage(q, { column: "created_at", offset, limit: options.limit })
      : q.order("created_at", { ascending: false }).range(offset, offset + options.limit - 1);
    const page = toListPage(await query, { offset, limit: options.limit });
    totals.push(page.total);
    if (page.rows.length === 0) break;
    ids.push(...page.rows.map((r) => r.id));
  }
  return { ids, totals };
}

describe("021 T030 one paging contract for every admin list", () => {
  it("reaches every row exactly once when every timestamp is identical, past 1000 rows", async () => {
    const table = makeRows(1234, () => "paid");
    const { ids, totals } = await readAllPages(table, { stable: true, limit: 50, seed: 7 });
    expect(ids).toHaveLength(1234);
    expect(new Set(ids).size).toBe(1234);
    expect(totals.every((t) => t === 1234)).toBe(true);
  });

  it("reports the exact filtered total on every page, beyond the first", async () => {
    const table = makeRows(1500, (i) => (i % 5 === 0 ? "shipped" : "paid"));
    const { ids, totals } = await readAllPages(table, { stable: true, limit: 100, seed: 11, filter: "shipped" });
    expect(ids).toHaveLength(300);
    expect(new Set(ids).size).toBe(300);
    expect(totals.every((t) => t === 300)).toBe(true);
  });

  it("a changed filter pages its own rows only, with nothing carried over from the other filter", async () => {
    const table = makeRows(120, (i) => (i < 60 ? "paid" : "shipped"));
    const paid = await readAllPages(table, { stable: true, limit: 25, seed: 3, filter: "paid" });
    const shipped = await readAllPages(table, { stable: true, limit: 25, seed: 3, filter: "shipped" });
    expect(new Set([...paid.ids, ...shipped.ids]).size).toBe(120);
    expect(paid.ids.every((id) => Number(id.slice(1)) < 60)).toBe(true);
    expect(shipped.ids.every((id) => Number(id.slice(1)) >= 60)).toBe(true);
  });

  it("negative control: ordering by created_at alone repeats or drops tied rows across pages", async () => {
    const table = makeRows(1234, () => "paid");
    const { ids } = await readAllPages(table, { stable: false, limit: 50, seed: 7 });
    expect(new Set(ids).size).toBeLessThan(1234);
  });

  it("gives the last page its remainder, and the label states the exact total", async () => {
    const table = makeRows(127, () => "paid");
    const page = toListPage(
      await applyStablePage(fakeTable(table, 1), { column: "created_at", offset: 100, limit: 50 }),
      { offset: 100, limit: 50 },
    );
    expect(page.rows).toHaveLength(27);
    expect(page.total).toBe(127);
    expect(page).toMatchObject({ offset: 100, limit: 50 });
    expect(showingLabel({ offset: page.offset, rowCount: page.rows.length, total: page.total })).toBe(
      "Showing 101–127 of 127",
    );
  });

  it("a failed or uncounted read is an error, never the page length presented as the total", () => {
    expect(() => toListPage({ data: [{ id: "a" }], error: null, count: null }, { offset: 0, limit: 50 })).toThrow(
      /count/i,
    );
    expect(() =>
      toListPage({ data: null, error: { message: "relation is locked" }, count: null }, { offset: 0, limit: 50 }),
    ).toThrow("relation is locked");
  });

  it("applies the sort column, then id, then the window, in that order", () => {
    type Recorder = {
      order(column: string, options: { ascending: boolean }): Recorder;
      range(from: number, to: number): Recorder;
    };
    const calls: string[] = [];
    const recorder: Recorder = {
      order(column, options) {
        calls.push(`order:${column}:${options.ascending}`);
        return recorder;
      },
      range(from, to) {
        calls.push(`range:${from}-${to}`);
        return recorder;
      },
    };
    applyStablePage(recorder, { column: "created_at", offset: 50, limit: 25 });
    expect(calls).toEqual(["order:created_at:false", "order:id:false", "range:50-74"]);
  });
});

// 021 T030 — every admin list surface the task names pages in a total order with an exact total,
// and the UI can state "Showing X–Y of Z". A capped list with no total is the defect this closes.
describe("021 T030 every named admin list is paged with an exact total", () => {
  const readSrc = (f: string) => readFileSync(join(ROOT, f), "utf8");

  it("the admin invites list pages instead of returning a 200-row cap", () => {
    const src = readSrc("src/lib/admin.functions.ts");
    const start = src.indexOf("export const listAdminInvites");
    const body = src.slice(start, start + 1200);
    expect(body).toContain('count: "exact"');
    expect(body).toContain("applyStablePage");
    expect(body).toContain("toListPage");
    expect(body).not.toContain(".limit(200)");
  });

  it("admin.roles renders the exact total for the invites page", () => {
    const src = readSrc("src/routes/admin.roles.tsx");
    expect(src).toContain("showingLabel(");
    expect(src).toContain("invites.data.total");
    expect(src).toContain("invites.data?.rows");
  });

  it("admin.orders, admin.users and admin.articles each carry an exact total into the UI", () => {
    expect(readSrc("src/routes/admin.orders.tsx")).toContain("total={total}");
    expect(readSrc("src/routes/admin.users.tsx")).toContain("of ${total}");
    expect(readSrc("src/lib/admin-articles.functions.ts")).toContain("status_counts");
  });
});
