import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fixture = vi.hoisted(() => ({
  sessions: [] as Array<{ id: string; visibility: string; status: string; start_at: string }>,
  reads: [] as Array<{ table: string; filters: Array<[string, string, unknown]>; head: boolean }>,
}));

// Execute the real handlers without the framework's build-time RPC extraction.
// Database transport is fixture-backed; query filters run against the rows.
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const builder = {
      middleware: () => builder,
      inputValidator: () => builder,
      handler: (fn: (...args: any[]) => unknown) => fn,
    };
    return builder;
  },
}));
vi.mock("@tanstack/react-start/server", () => ({
  getRequest: () => new Request("https://ilwir.test/"),
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/lib/admin-audit.server", () => ({ recordAdminAudit: vi.fn() }));

function database() {
  return {
    auth: { getClaims: vi.fn() },
    from(table: string) {
      const read = { table, filters: [] as Array<[string, string, unknown]>, head: false };
      fixture.reads.push(read);
      let maximumRows = Infinity;
      const query: any = {
        select: (_columns: string, options?: { head?: boolean }) => { read.head = options?.head === true; return query; },
        eq: (column: string, value: unknown) => { read.filters.push(["eq", column, value]); return query; },
        in: (column: string, value: unknown[]) => { read.filters.push(["in", column, value]); return query; },
        gte: (column: string, value: unknown) => { read.filters.push(["gte", column, value]); return query; },
        neq: (column: string, value: unknown) => { read.filters.push(["neq", column, value]); return query; },
        lte: (column: string, value: unknown) => { read.filters.push(["lte", column, value]); return query; },
        order: () => query,
        limit: (count: number) => { maximumRows = count; return query; },
        abortSignal: () => query,
        not: (column: string, operator: string, value: unknown) => {
          read.filters.push([`not-${operator}`, column, value]); return query;
        },
        maybeSingle: async () => ({ data: null, error: null }),
        then(resolve: (result: unknown) => unknown, reject: (reason: unknown) => unknown) {
          const rows = table === "sessions" ? fixture.sessions.filter((row) => read.filters.every(([operator, column, value]) => {
            const current = row[column as keyof typeof row];
            if (operator === "eq") return current === value;
            if (operator === "neq") return current !== value;
            if (operator === "in") return (value as unknown[]).includes(current);
            if (operator === "gte") return current >= String(value);
            if (operator === "lte") return current <= String(value);
            if (operator === "not-eq") return current !== value;
            if (operator === "not-is") return current !== value;
            if (operator === "not-in") return !(value as unknown[]).includes(current);
            throw new Error(`Unsupported fixture filter: ${operator}`);
          })) : [];
          return Promise.resolve({ data: read.head ? null : rows.slice(0, maximumRows), count: rows.length, error: null }).then(resolve, reject);
        },
      };
      return query;
    },
  };
}
vi.mock("@supabase/supabase-js", () => ({ createClient: () => database() }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: database() }));

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-10-18T00:00:00.000Z"));
  // Synthetic public fixture configuration only; no environment file is read.
  vi.stubEnv("SUPABASE_URL", "https://fixture.invalid");
  vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "fixture-public");
  fixture.reads = [];
  fixture.sessions = [
    { id: "scheduled", visibility: "public", status: "scheduled", start_at: "2026-10-18T01:00:00.000Z" },
    { id: "live", visibility: "public", status: "live", start_at: "2026-10-18T02:00:00.000Z" },
    { id: "boundary", visibility: "public", status: "scheduled", start_at: "2026-10-18T00:00:00.000Z" },
    { id: "private", visibility: "private", status: "scheduled", start_at: "2026-10-18T01:00:00.000Z" },
    { id: "cancelled", visibility: "public", status: "cancelled", start_at: "2026-10-18T01:00:00.000Z" },
    { id: "completed", visibility: "public", status: "completed", start_at: "2026-10-18T01:00:00.000Z" },
    { id: "past", visibility: "public", status: "live", start_at: "2026-10-17T23:59:59.999Z" },
  ];
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });

describe("021 T004 real public stats handlers against filtered transport", () => {
  it("Home excludes private, cancelled, completed and past sessions at the same asOf", async () => {
    const { getHomeFeed } = await import("@/lib/home.functions");
    const feed = await getHomeFeed({});
    expect(feed.stats.sessions).toBe(3);
  });

  it("Play applies the same open-session predicate", async () => {
    const { getPlayPageStats } = await import("@/lib/play-page.functions");
    const stats = await getPlayPageStats();
    expect(stats?.sessionCount).toBe(3);
  });

  it("the public response contains no undefined-cohort player claim", async () => {
    const { getPlayPageStats } = await import("@/lib/play-page.functions");
    const stats = await getPlayPageStats();
    expect(stats).not.toHaveProperty("playerCount");
  });
});
