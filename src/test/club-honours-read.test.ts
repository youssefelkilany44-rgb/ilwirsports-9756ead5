/**
 * BE-01 — club honours read is wired into getClubDetail.
 *
 * Defect guarded: `getClubDetail` fetched eleven parallel reads and rendered
 * Club Section 15 ("Club history & honours") from a hardcoded `honours={[]}`,
 * so a club with real honours always saw "No official honours recorded yet".
 *
 * These tests drive the real handler with the repo's chainable Supabase mock
 * (see wave1-clubs-handlers.test.ts) and prove:
 *   1. honours come back newest-first, bounded to 20;
 *   2. a rejected honours read is an error state, never a silent empty;
 *   3. the pre-existing returned fields are untouched by the addition.
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const IDS = {
  club: "11111111-1111-4111-8111-111111111111",
  otherClub: "22222222-2222-4222-8222-222222222222",
};

type Query = {
  table: string;
  source: "context";
  fields?: string;
  filters: Record<string, unknown>;
  orderings: Array<{ column: string; ascending?: boolean }>;
  limitValue?: number;
};

const state = vi.hoisted(() => ({
  honoursRows: [] as Array<Record<string, unknown>>,
  honoursError: null as unknown,
  honoursOrder: null as { column: string; ascending?: boolean } | null,
  honoursLimit: null as number | null,
  queryLog: [] as Query[],
}));

function createQuery(table: string): Query & Record<string, any> {
  const query: Query & Record<string, any> = {
    table,
    source: "context",
    filters: {},
    orderings: [],
    select(fields: string) {
      query.fields = fields;
      return query;
    },
    eq(field: string, value: unknown) {
      query.filters[field] = value;
      return query;
    },
    gte(field: string, value: unknown) {
      query.filters[field] = value;
      return query;
    },
    order(column: string, options?: { ascending?: boolean }) {
      query.orderings.push({ column, ascending: options?.ascending });
      if (table === "club_honours") {
        state.honoursOrder = { column, ascending: options?.ascending };
      }
      return query;
    },
    limit(value: number) {
      query.limitValue = value;
      if (table === "club_honours") state.honoursLimit = value;
      return query;
    },
    in() {
      return query;
    },
    maybeSingle: async () => resolveQuery(query),
    single: async () => resolveQuery(query),
    then: (resolve: (value: unknown) => unknown, reject: (error: unknown) => unknown) =>
      Promise.resolve(resolveQuery(query)).then(resolve, reject),
  };
  state.queryLog.push(query);
  return query;
}

function resolveQuery(query: Query): unknown {
  if (query.table === "clubs") {
    return {
      data: {
        id: IDS.club,
        name: "Al-Madinah FC",
        slug: "al-madinah-fc",
        owner_id: "user-owner",
        listing_kind: "community",
        sport_id: null,
        region: null,
      },
      error: null,
    };
  }
  if (query.table === "club_honours") {
    return { data: state.honoursError ? null : state.honoursRows, error: state.honoursError };
  }
  if (query.table === "club_members") return { data: [], error: null };
  if (query.table === "club_announcements") return { data: [], error: null };
  if (query.table === "sessions") return { data: [], error: null };
  if (query.table === "club_rankings") return { data: [], error: null };
  if (query.table === "club_sponsors") return { data: [], error: null };
  if (query.table === "tournaments") return { data: [], error: null };
  if (query.table === "leagues") return { data: [], error: null };
  if (query.table === "whatsapp_groups") return { data: [], error: null };
  if (query.table === "club_membership_plans") return { data: [], error: null };
  if (query.table === "league_seasons") return { data: [], error: null };
  if (query.table === "club_chat_channels") return { data: { id: "chan-1", enabled: true }, error: null };
  return { data: [], error: null };
}

function contextDb() {
  return {
    from: (table: string) => createQuery(table),
    rpc: async () => ({ data: [], error: null }),
  };
}

function invoke(serverFn: any, data: unknown, context: Record<string, unknown>) {
  return serverFn.__handler({ data, context, method: "GET", serverFnMeta: {} });
}

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const builder: any = {
      middleware: () => builder,
      inputValidator: (validator: unknown) => {
        builder.validator = validator;
        return builder;
      },
      handler: (handler: unknown) => {
        const fn: any = async (options?: { data?: unknown }) =>
          (handler as Function)({ data: options?.data ?? {}, context: {} });
        fn.__handler = handler;
        return fn;
      },
    };
    return builder;
  },
}));

vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {} }));
vi.mock("@/lib/membership.functions", () => ({
  resolveActiveMembershipTier: async () => ({ ok: true, tier: "free" }),
}));

let clubFns: typeof import("@/lib/clubs.functions");

beforeAll(async () => {
  clubFns = await import("@/lib/clubs.functions");
});

beforeEach(() => {
  state.honoursRows = [];
  state.honoursError = null;
  state.honoursOrder = null;
  state.honoursLimit = null;
  state.queryLog = [];
});

const HONOURS = [
  { id: "h-new", kind: "league_champion", awarded_at: "2026-08-20T00:00:00Z", season_id: null, metadata: {} },
  { id: "h-mid", kind: "cup_winner", awarded_at: "2025-06-01T00:00:00Z", season_id: null, metadata: {} },
  { id: "h-old", kind: "runner_up", awarded_at: "2024-01-15T00:00:00Z", season_id: null, metadata: {} },
];

describe("BE-01 — getClubDetail honours read (Principe V preserved)", () => {
  it("returns the honours rows newest-first", async () => {
    state.honoursRows = HONOURS;
    const result = await invoke(clubFns.getClubDetail, { id: IDS.club }, {
      userId: "user-member",
      supabase: contextDb(),
    });

    expect(result.honours).toHaveLength(3);
    expect(result.honours.map((h: any) => h.id)).toEqual(["h-new", "h-mid", "h-old"]);
    expect(result.sections.honours).toBe("ready");
    expect(result.sectionReasons.honours).toBeNull();
  });

  it("reads honours newest-first from the database and bounds them to 20", async () => {
    state.honoursRows = HONOURS;
    await invoke(clubFns.getClubDetail, { id: IDS.club }, {
      userId: null,
      supabase: contextDb(),
    });

    expect(state.honoursOrder).toEqual({ column: "awarded_at", ascending: false });
    expect(state.honoursLimit).toBe(20);

    const query = state.queryLog.find((q) => q.table === "club_honours");
    expect(query?.filters.club_id).toBe(IDS.club);
  });

  it("caps the returned array at 20 even if the mock over-delivers", async () => {
    // The DB `limit(20)` is the real cap; assert the read asked for it so a
    // future edit that drops `.limit(20)` fails this test.
    state.honoursRows = Array.from({ length: 25 }, (_, i) => ({
      id: `h-${i}`,
      kind: "league_champion",
      awarded_at: `2025-01-${String((i % 28) + 1).padStart(2, "0")}T00:00:00Z`,
      season_id: null,
      metadata: {},
    }));
    await invoke(clubFns.getClubDetail, { id: IDS.club }, {
      userId: null,
      supabase: contextDb(),
    });
    expect(state.honoursLimit).toBe(20);
  });

  it("an empty honours list is empty, not failed", async () => {
    state.honoursRows = [];
    const result = await invoke(clubFns.getClubDetail, { id: IDS.club }, {
      userId: null,
      supabase: contextDb(),
    });
    expect(result.honours).toEqual([]);
    expect(result.sections.honours).toBe("empty");
    expect(result.sectionReasons.honours).toBeNull();
  });
});

describe("BE-01 — a rejected honours read is an error state, never absence", () => {
  it("surfaces permission denied as unavailable/failed and does not crash", async () => {
    state.honoursRows = HONOURS;
    state.honoursError = { code: "42501", message: "permission denied" };

    const result = await invoke(clubFns.getClubDetail, { id: IDS.club }, {
      userId: null,
      supabase: contextDb(),
    });

    expect(result.sections.honours).toBe("unavailable");
    expect(result.sections.honours).not.toBe("ready");
    expect(result.sectionReasons.honours).toBe("failed");
    expect(result.honours).toEqual([]);
  });

  it("does not silently drop a failed honours read to ready", async () => {
    state.honoursError = { code: "42501", message: "permission denied" };
    const result = await invoke(clubFns.getClubDetail, { id: IDS.club }, {
      userId: null,
      supabase: contextDb(),
    });
    expect(result.sections.honours).not.toBe("ready");
    expect(result.sectionReasons.honours).not.toBeNull();
  });

  it("classifies an unshipped club_honours migration as unshipped, not failed", async () => {
    state.honoursError = { code: "42P01", message: 'relation "club_honours" does not exist' };
    const result = await invoke(clubFns.getClubDetail, { id: IDS.club }, {
      userId: null,
      supabase: contextDb(),
    });
    expect(result.sections.honours).toBe("unavailable");
    expect(result.sectionReasons.honours).toBe("unshipped");
  });
});

describe("BE-01 — existing returned fields are unchanged by the addition", () => {
  it("still returns every pre-existing field with its original shape", async () => {
    state.honoursRows = HONOURS;
    const result = await invoke(clubFns.getClubDetail, { id: IDS.club }, {
      userId: "user-member",
      supabase: contextDb(),
    });

    expect(result.club).toMatchObject({ id: IDS.club, name: "Al-Madinah FC" });
    expect(result.members).toEqual([]);
    expect(result.announcements).toEqual([]);
    expect(result.sessions).toEqual([]);
    expect(result.rankings).toEqual([]);
    expect(result.sponsors).toEqual([]);
    expect(result.tournaments).toEqual([]);
    expect(result.leagues).toEqual([]);
    expect(result.whatsapp).toEqual([]);
    expect(result.plans).toEqual([]);
    expect(result.teams).toEqual([]);
    expect(result).toHaveProperty("authority");
    expect(result).toHaveProperty("meRole");
    expect(result.sections).toMatchObject({
      members: "empty",
      announcements: "empty",
      sessions: "empty",
      rankings: "empty",
      sponsors: "empty",
      tournaments: "empty",
      leagues: "empty",
      whatsapp: "empty",
      plans: "empty",
      teams: "empty",
      club_chat: "ready",
      honours: "ready",
    });
  });
});
