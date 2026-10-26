/**
 * 024-E · security finding 1 — who may read the season-close checklist.
 *
 * getSeasonCloseReadiness used to require only a signed-in user, and the counts it
 * computed are read with the SERVICE-ROLE client. So any signed-in user who knew a
 * season UUID could read the disputed sheets' captain notes. The checklist is now
 * limited to: the league's organizer, ILWIR competition staff (COMPETITION_ROLES),
 * or league staff holding the `close` or `disputes` stage for THIS league.
 * Everyone else is refused before any season data is read.
 *
 * The caller and the service client are fakes that record every read, so the
 * refusal tests can prove "nothing was read", not just "an error was thrown".
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const kit = vi.hoisted(() => {
  type Row = Record<string, unknown>;
  type Filter = (r: Row) => boolean;

  /** A chainable query that records a read when it is awaited or ended with maybeSingle. */
  function makeQuery(rows: Row[], onRead: () => void) {
    const filters: Filter[] = [];
    const matching = () => rows.filter((r) => filters.every((f) => f(r)));
    const b: any = {
      select: () => b,
      eq: (k: string, v: unknown) => {
        filters.push((r) => r[k] === v);
        return b;
      },
      in: (k: string, vs: unknown[]) => {
        filters.push((r) => vs.includes(r[k]));
        return b;
      },
      order: () => b,
      maybeSingle: async () => {
        onRead();
        return { data: matching()[0] ?? null, error: null };
      },
      then: (resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) => {
        onRead();
        return Promise.resolve({ data: matching(), error: null }).then(resolve, reject);
      },
    };
    return b;
  }

  const adminReads: string[] = [];
  const adminWorld: { tables: Record<string, Row[]>; rpcs: Record<string, unknown> } = {
    tables: {},
    rpcs: {},
  };
  const adminClient: any = {
    from: (table: string) =>
      makeQuery(adminWorld.tables[table] ?? [], () => adminReads.push(table)),
    rpc: async (name: string) => {
      adminReads.push(`rpc:${name}`);
      return { data: adminWorld.rpcs[name] ?? [], error: null };
    },
  };
  return { makeQuery, adminReads, adminWorld, adminClient };
});

vi.mock("@tanstack/react-start", () => {
  const chain = (): any => {
    const c: any = {
      middleware: () => c,
      inputValidator: () => c,
      handler: (fn: unknown) => fn,
    };
    return c;
  };
  return { createServerFn: () => chain() };
});
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: kit.adminClient }));

import { getSeasonCloseReadiness } from "@/lib/season-close-readiness.functions";

const SEASON = "5e000000-0000-4000-8000-000000000001";
const LEAGUE = "1e000000-0000-4000-8000-000000000001";
const OTHER_LEAGUE = "1e000000-0000-4000-8000-000000000002";
const ORGANIZER = "00000000-0000-4000-8000-0000000000a1";
const ORGANIZER_USER = "00000000-0000-4000-8000-0000000000a2";
const STAFF = "00000000-0000-4000-8000-0000000000b1";
const ADMIN = "00000000-0000-4000-8000-0000000000c1";
const SUPER = "00000000-0000-4000-8000-0000000000c2";
const TOURNEY = "00000000-0000-4000-8000-0000000000c3";
const MODERATOR = "00000000-0000-4000-8000-0000000000d1";
const STRANGER = "00000000-0000-4000-8000-0000000000e1";
const PAST = "2026-01-01T00:00:00.000Z";

type World = {
  tables: Record<string, Array<Record<string, unknown>>>;
  roles: Record<string, string[]>;
  /** userId -> leagueId -> stage keys granted for that league. */
  grants: Record<string, Record<string, string[]>>;
  hasRoleError?: boolean;
  staffError?: boolean;
};

let world: World;
let callerReads: string[];

function baseWorld(): World {
  return {
    tables: {
      league_seasons: [
        {
          id: SEASON,
          league_id: LEAGUE,
          name: "Season 1",
          status: "open",
          ends_at: PAST,
          leagues: { name: "League", club_id: null, organizer_id: ORGANIZER },
        },
      ],
      leagues: [{ id: LEAGUE, organizer_id: ORGANIZER, organizer_user_id: null }],
    },
    roles: {},
    grants: {},
  };
}

function callerFor(who: string) {
  const client: any = {
    from: (table: string) =>
      kit.makeQuery(world.tables[table] ?? [], () => callerReads.push(table)),
    rpc: async (name: string, args: Record<string, unknown> = {}) => {
      callerReads.push(`rpc:${name}`);
      if (name === "has_role") {
        if (world.hasRoleError) return { data: null, error: { message: "role backend down" } };
        return { data: (world.roles[who] ?? []).includes(String(args._role)), error: null };
      }
      if (name === "is_league_staff") {
        if (world.staffError) return { data: null, error: { message: "grant backend down" } };
        const stages = world.grants[who]?.[String(args.p_league_id)] ?? [];
        return { data: stages.includes(String(args.p_stage)), error: null };
      }
      return { data: null, error: { message: `unexpected rpc ${name}` } };
    },
  };
  return client;
}

function ctxFor(who: string) {
  return { supabase: callerFor(who), userId: who };
}

function readSeason(who: string, seasonId = SEASON) {
  return getSeasonCloseReadiness({ data: { season_id: seasonId }, context: ctxFor(who) } as any);
}

beforeEach(() => {
  world = baseWorld();
  callerReads = [];
  kit.adminReads.length = 0;
  kit.adminWorld.tables = {
    league_seasons: [{ id: SEASON, ends_at: PAST }],
    league_fixtures: [],
    flex_matches: [],
  };
  kit.adminWorld.rpcs = {};
});

describe("who may read the season-close checklist", () => {
  it("lets the league's organizer read it", async () => {
    await expect(readSeason(ORGANIZER)).resolves.toMatchObject({
      hasMatches: false,
      isReady: false,
    });
    expect(kit.adminReads).toContain("league_seasons");
  });

  it("lets the organizer who is recorded in organizer_user_id read it", async () => {
    world.tables.leagues = [
      { id: LEAGUE, organizer_id: ORGANIZER, organizer_user_id: ORGANIZER_USER },
    ];
    await expect(readSeason(ORGANIZER_USER)).resolves.toMatchObject({ hasMatches: false });
  });

  it("lets ILWIR admin read it", async () => {
    world.roles[ADMIN] = ["admin"];
    await expect(readSeason(ADMIN)).resolves.toMatchObject({ hasMatches: false });
  });

  it("lets super_admin and tournament_manager (competition staff) read it", async () => {
    world.roles[SUPER] = ["super_admin"];
    world.roles[TOURNEY] = ["tournament_manager"];
    await expect(readSeason(SUPER)).resolves.toMatchObject({ hasMatches: false });
    await expect(readSeason(TOURNEY)).resolves.toMatchObject({ hasMatches: false });
  });

  it("lets league staff holding the close stage for this league read it", async () => {
    world.grants[STAFF] = { [LEAGUE]: ["close"] };
    await expect(readSeason(STAFF)).resolves.toMatchObject({ hasMatches: false });
  });

  it("lets league staff holding the disputes stage for this league read it", async () => {
    world.grants[STAFF] = { [LEAGUE]: ["disputes"] };
    await expect(readSeason(STAFF)).resolves.toMatchObject({ hasMatches: false });
  });
});

describe("everyone else is refused before any season data is read", () => {
  it("refuses a signed-in user who only knows the season UUID", async () => {
    await expect(readSeason(STRANGER)).rejects.toThrow("Forbidden");
    expect(kit.adminReads).toEqual([]);
  });

  it("refuses league staff whose grant holds only other stages", async () => {
    for (const stage of ["setup", "teams", "fixtures", "results", "media"]) {
      world.grants[STAFF] = { [LEAGUE]: [stage] };
      await expect(readSeason(STAFF), stage).rejects.toThrow("Forbidden");
    }
    expect(kit.adminReads).toEqual([]);
  });

  it("refuses league staff whose close or disputes grant is for a different league", async () => {
    world.grants[STAFF] = { [OTHER_LEAGUE]: ["close", "disputes"] };
    await expect(readSeason(STAFF)).rejects.toThrow("Forbidden");
    expect(kit.adminReads).toEqual([]);
  });

  it("refuses a moderator, who is staff but not competition staff", async () => {
    world.roles[MODERATOR] = ["moderator", "store_manager"];
    await expect(readSeason(MODERATOR)).rejects.toThrow("Forbidden");
    expect(kit.adminReads).toEqual([]);
  });

  it("refuses an unknown season with the same sentence, so the UUID is no oracle", async () => {
    await expect(readSeason(ADMIN, "5e000000-0000-4000-8000-0000000000ff")).rejects.toThrow(
      "Forbidden",
    );
    expect(kit.adminReads).toEqual([]);
  });

  it("fails closed when the role check itself errors, and reads nothing", async () => {
    world.hasRoleError = true;
    await expect(readSeason(STRANGER)).rejects.toThrow();
    expect(kit.adminReads).toEqual([]);
  });

  it("fails closed when the grant check errors, and reads nothing", async () => {
    world.staffError = true;
    await expect(readSeason(STAFF)).rejects.toThrow();
    expect(kit.adminReads).toEqual([]);
  });
});
