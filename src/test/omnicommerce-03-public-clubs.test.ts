// @vitest-environment node
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
const h = vi.hoisted(() => ({
  actor: null as string | null,
  caller: null as unknown,
  createClient: vi.fn(),
  adminFrom: vi.fn(() => {
    throw new Error("Unexpected administrative read");
  }),
}));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    let guarded = false;
    let validate = (data: unknown) => data;
    const api = {
      middleware: (guards: unknown[]) => {
        guarded = guards.includes("auth-required");
        return api;
      },
      inputValidator: (fn: (data: unknown) => unknown) => {
        validate = fn;
        return api;
      },
      handler:
        (fn: (args: { data: unknown; context: unknown }) => unknown) =>
        async (options: { data?: unknown } = {}) => {
          if (guarded && !h.actor) throw new Response("Unauthorized", { status: 401 });
          return fn({
            data: validate(options.data),
            context: { supabase: h.caller, userId: h.actor },
          });
        },
    };
    return api;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({
  requireSupabaseAuth: "auth-required",
}));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { from: h.adminFrom } }));
vi.mock("@/lib/membership.functions", () => ({ resolveActiveMembershipTier: vi.fn() }));
vi.mock("@supabase/supabase-js", () => ({ createClient: h.createClient }));
import { listClubs, listMyClubs, listPublicClubs } from "@/lib/clubs.functions";

type Row = Record<string, unknown>;
type Query = {
  client: string;
  table: string;
  columns: string;
  filters: [string, string, unknown][];
  limit?: number;
};
const calls: Query[] = [];
let failures: Array<{ code: string; message: string } | null> = [];
const clubId = "03000000-0000-4000-8000-000000000001";
const sportId = "03000000-0000-4000-8000-000000000002";
let rows: Record<string, Record<string, Row[]>>;
function client(name: string) {
  return {
    from(table: string) {
      const call: Query = { client: name, table, columns: "", filters: [] };
      calls.push(call);
      const query = {
        select(columns: string) {
          call.columns = columns;
          return query;
        },
        eq(key: string, value: unknown) {
          call.filters.push(["eq", key, value]);
          return query;
        },
        neq(key: string, value: unknown) {
          call.filters.push(["neq", key, value]);
          return query;
        },
        ilike(key: string, value: string) {
          call.filters.push(["ilike", key, value]);
          return query;
        },
        in(key: string, value: unknown[]) {
          call.filters.push(["in", key, value]);
          return query;
        },
        gte(key: string, value: string) {
          call.filters.push(["gte", key, value]);
          return query;
        },
        or(value: string) {
          call.filters.push(["or", "", value]);
          return query;
        },
        order() {
          return query;
        },
        limit(value: number) {
          call.limit = value;
          return query;
        },
        then(
          resolve: (result: {
            data: Row[] | null;
            error: { code: string; message: string } | null;
          }) => unknown,
        ) {
          const error = table === "clubs" ? (failures.shift() ?? null) : null;
          let data = (rows[name][table] ?? []).filter((row) =>
            call.filters.every(([op, key, value]) => {
              if (op === "eq") return row[key] === value;
              if (op === "neq") return row[key] !== value;
              if (op === "in") return (value as unknown[]).includes(row[key]);
              if (op === "gte") return String(row[key]) >= String(value);
              if (op === "ilike")
                return String(row[key])
                  .toLowerCase()
                  .includes(String(value).replaceAll("%", "").toLowerCase());
              if (op === "or") return row.listing_kind === "directory" || row.listing_kind === null;
              return true;
            }),
          );
          if (call.limit !== undefined) data = data.slice(0, call.limit);
          const columns = call.columns
            .replace(/sport:sports\([^)]*\)/g, "sport")
            .split(",")
            .map((value) => value.trim());
          const projected = data.map((row) =>
            Object.fromEntries(columns.filter((key) => key in row).map((key) => [key, row[key]])),
          );
          return Promise.resolve({ data: error ? null : projected, error }).then(resolve);
        },
      };
      return query;
    },
  };
}
beforeEach(() => {
  calls.length = 0;
  failures = [];
  h.actor = null;
  h.adminFrom.mockClear();
  const publicClub = {
    id: clubId,
    name: "Fixture public chapter",
    listing_kind: "community",
    is_public: true,
    suspended: false,
    sport_id: sportId,
    region: "Selangor",
    city: "Shah Alam",
    member_count: 2,
    owner_id: "must-not-project",
    suspended_reason: "must-not-project",
  };
  rows = {
    anonymous: {
      clubs: [
        publicClub,
        { ...publicClub, id: "private", name: "Private chapter", is_public: false },
        { ...publicClub, id: "suspended", name: "Suspended chapter", suspended: true },
        { ...publicClub, id: "directory", listing_kind: "directory" },
        { ...publicClub, id: "legacy", listing_kind: null },
      ],
      club_rankings: [],
      sessions: [
        {
          id: "member-session",
          club_id: clubId,
          title: "Must stay private",
          start_at: "2098-01-01",
          status: "scheduled",
          visibility: "members",
        },
        {
          id: "private-session",
          club_id: clubId,
          title: "Must stay private",
          start_at: "2098-01-01",
          status: "scheduled",
          visibility: "private",
        },
        {
          id: "public-session",
          club_id: clubId,
          title: "Public fixture",
          start_at: "2099-01-01",
          status: "scheduled",
          visibility: "public",
        },
      ],
    },
    caller: {
      clubs: [publicClub],
      club_rankings: [],
      sessions: [
        {
          id: "member-session",
          club_id: clubId,
          title: "Caller-visible fixture",
          start_at: "2099-01-01",
          status: "scheduled",
          visibility: "members",
        },
      ],
    },
  };
  h.caller = client("caller");
  h.createClient.mockReset().mockReturnValue(client("anonymous"));
  vi.stubEnv("SUPABASE_URL", "https://fixture.supabase.test");
  vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "fixture-publishable-key");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "fixture-admin-key-must-not-be-used");
});
afterEach(() => vi.unstubAllEnvs());
describe("guest club discovery authority", () => {
  it("uses publishable-key anonymous RLS for every read, with bounded public columns", async () => {
    const result = await listPublicClubs({ data: {} });
    expect(h.createClient).toHaveBeenCalledWith(
      "https://fixture.supabase.test",
      "fixture-publishable-key",
      {
        auth: {
          storage: undefined,
          persistSession: false,
          autoRefreshToken: false,
          detectSessionInUrl: false,
        },
      },
    );
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ id: clubId, next_session: { title: "Public fixture" } });
    expect(result[0]).not.toHaveProperty("owner_id");
    expect(result[0]).not.toHaveProperty("suspended_reason");
    expect(calls.every((call) => call.client === "anonymous")).toBe(true);
    expect(calls.map((call) => call.table)).not.toContain("club_members");
    expect(calls[0].limit).toBe(60);
    expect(calls[0].filters).toEqual(
      expect.arrayContaining([
        ["eq", "is_public", true],
        ["eq", "suspended", false],
      ]),
    );
    expect(h.adminFrom).not.toHaveBeenCalled();
  });
  it("keeps directory/null legacy rows separate and applies existing public filters", async () => {
    const result = await listPublicClubs({
      data: {
        kind: "directory",
        search: "Fixture",
        sport_id: sportId,
        city: "Shah Alam",
        region: "Selangor",
      },
    });
    expect(result.map((row) => row.id)).toEqual(["directory", "legacy"]);
    expect(calls[0].limit).toBe(200);
    expect(calls[0].filters).toContainEqual([
      "or",
      "",
      "listing_kind.eq.directory,listing_kind.is.null",
    ]);
    expect(calls[0].filters).toContainEqual(["eq", "sport_id", sportId]);
    expect(calls[0].filters).toContainEqual(["ilike", "city", "Shah Alam"]);
  });
  it("retains authentication on both caller-scoped endpoints before database access", async () => {
    await expect(listClubs({ data: {} })).rejects.toMatchObject({ status: 401 });
    await expect(listMyClubs()).rejects.toMatchObject({ status: 401 });
    expect(calls).toHaveLength(0);
    expect(h.createClient).not.toHaveBeenCalled();
  });
  it("never reuses signed-in session decorations for the anonymous entry point", async () => {
    h.actor = "03000000-0000-4000-8000-000000000003";
    const mine = await listClubs({ data: {} });
    expect(mine[0].next_session?.title).toBe("Caller-visible fixture");
    const publicRows = await listPublicClubs({ data: {} });
    expect(publicRows[0].next_session?.title).toBe("Public fixture");
    expect(h.adminFrom).not.toHaveBeenCalled();
  });
  it("does not substitute an administrative credential when public configuration is missing", async () => {
    vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "");
    await expect(listPublicClubs({ data: {} })).rejects.toThrow(
      "Clubs could not be loaded. Try again.",
    );
    expect(h.createClient).not.toHaveBeenCalled();
    expect(h.adminFrom).not.toHaveBeenCalled();
    expect(calls).toHaveLength(0);
  });
  it("retains the old-schema public fallback without selecting its missing columns", async () => {
    failures = [{ code: "42703", message: "missing listing_kind" }];
    const result = await listPublicClubs({ data: {} });
    expect(result).toHaveLength(3);
    const fallback = calls.filter((call) => call.table === "clubs")[1];
    expect(fallback.columns).not.toContain("listing_kind");
    expect(fallback.columns).not.toContain("join_policy");
    expect(fallback.filters).toEqual([
      ["eq", "is_public", true],
      ["eq", "suspended", false],
    ]);
    expect(fallback.limit).toBe(60);
  });
  it("reports permission/upstream failures without false-empty success or raw diagnostics", async () => {
    for (const errors of [
      [{ code: "42501", message: "secret moderation diagnostics" }],
      [
        { code: "42703", message: "missing listing_kind" },
        { code: "42501", message: "secret fallback diagnostics" },
      ],
    ]) {
      failures = errors;
      await expect(listPublicClubs({ data: {} })).rejects.toThrow(
        "Clubs could not be loaded. Try again.",
      );
    }
  });
  it("rejects unbounded or invalid filters before creating a public client", async () => {
    await expect(listPublicClubs({ data: { search: "x".repeat(81) } })).rejects.toThrow();
    await expect(listPublicClubs({ data: { sport_id: "not-a-uuid" } })).rejects.toThrow();
    expect(h.createClient).not.toHaveBeenCalled();
    expect(calls).toHaveLength(0);
  });
});
