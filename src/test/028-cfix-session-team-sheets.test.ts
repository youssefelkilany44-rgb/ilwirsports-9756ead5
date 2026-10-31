import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/admin-audit.server", () => ({ writeAdminAudit: vi.fn() }));
vi.mock("@/lib/notify.server", () => ({ notifyUsers: vi.fn() }));

import { loadSessionTeamSheets } from "@/lib/lineup/lineup.server";

type Row = Record<string, unknown>;
type Tables = Record<string, Row[]>;
const SESSION = "session-1";
const HOST = "host-1";
const ACTIVE = "player-active";
const ATTENDED = "player-attended";
const LEFT = "player-left";

function makeDb(tables: Tables, failingTable?: string) {
  return {
    from(table: string) {
      const filters: Array<(row: Row) => boolean> = [];
      let single = false;
      let orderColumn: string | undefined;
      let ascending = true;
      let take = Infinity;
      const query = {
        select: () => query,
        eq: (column: string, value: unknown) => {
          filters.push((row) => row[column] === value);
          return query;
        },
        not: (column: string, operator: string, value: unknown) => {
          if (operator !== "is") throw new Error("unexpected operator");
          filters.push((row) => row[column] !== value);
          return query;
        },
        in: (column: string, values: unknown[]) => {
          filters.push((row) => values.includes(row[column]));
          return query;
        },
        order: (column: string, options: { ascending: boolean }) => {
          orderColumn = column;
          ascending = options.ascending;
          return query;
        },
        limit: (count: number) => {
          take = count;
          return query;
        },
        maybeSingle: () => {
          single = true;
          return query;
        },
        then: (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) => {
          if (table === failingTable) {
            return Promise.resolve({ data: null, error: { message: "database unavailable" } }).then(
              resolve,
              reject,
            );
          }
          let rows = (tables[table] ?? []).filter((row) => filters.every((filter) => filter(row)));
          if (orderColumn) {
            const key = orderColumn;
            rows = [...rows].sort((a, b) => {
              const left = a[key] as string | number;
              const right = b[key] as string | number;
              return (left < right ? -1 : left > right ? 1 : 0) * (ascending ? 1 : -1);
            });
          }
          rows = rows.slice(0, take);
          return Promise.resolve({ data: single ? (rows[0] ?? null) : rows, error: null }).then(
            resolve,
            reject,
          );
        },
      };
      return query;
    },
    rpc: async () => ({ data: false, error: null }),
  };
}

function fixtureTables(): Tables {
  return {
    sessions: [{ id: SESSION, host_id: HOST, visibility: "public", access: "open" }],
    session_fixtures: [
      { id: "old", session_id: SESSION, version: 1, published_at: "2026-01-01" },
      { id: "draft", session_id: SESSION, version: 3, published_at: null },
      { id: "current", session_id: SESSION, version: 2, published_at: "2026-01-02" },
    ],
    session_teams: [
      {
        id: "old-0",
        fixture_id: "old",
        session_id: SESSION,
        team_index: 0,
        team_name: "Old Green",
      },
      {
        id: "draft-0",
        fixture_id: "draft",
        session_id: SESSION,
        team_index: 0,
        team_name: "Unpublished",
      },
      {
        id: "current-0",
        fixture_id: "current",
        session_id: SESSION,
        team_index: 0,
        team_name: "Current Green",
        captain_user_id: LEFT,
      },
      {
        id: "current-1",
        fixture_id: "current",
        session_id: SESSION,
        team_index: 1,
        team_name: "Current Gold",
        captain_user_id: ATTENDED,
      },
    ],
    session_team_members: [
      { fixture_id: "old", session_id: SESSION, team_id: "old-0", user_id: LEFT },
      {
        fixture_id: "current",
        session_id: SESSION,
        team_id: "current-0",
        user_id: ACTIVE,
        is_bench: false,
      },
      {
        fixture_id: "current",
        session_id: SESSION,
        team_id: "current-0",
        user_id: LEFT,
        is_bench: false,
      },
      {
        fixture_id: "current",
        session_id: SESSION,
        team_id: "current-1",
        user_id: ATTENDED,
        is_bench: false,
      },
    ],
    session_lineup_spots: [],
    session_lineup_settings: [],
    session_participants: [
      { session_id: SESSION, user_id: ACTIVE, status: "joined" },
      { session_id: SESSION, user_id: ATTENDED, status: "attended" },
      { session_id: SESSION, user_id: LEFT, status: "left" },
    ],
    profiles: [
      { id: ACTIVE, display_name: "Active Player" },
      { id: ATTENDED, display_name: "Attended Player" },
      { id: LEFT, display_name: "Departed Player" },
    ],
  };
}

describe("028 team-sheet authoritative reads", () => {
  it("uses the latest published fixture and excludes departed members and captains", async () => {
    const teams = await loadSessionTeamSheets(makeDb(fixtureTables()), SESSION, { viewerId: HOST });
    expect(teams.map((team) => team.name)).toEqual(["Current Green", "Current Gold"]);
    expect(teams[0].players.map((player) => player.displayName)).toEqual(["Active Player"]);
    expect(teams[0].captainUserId).toBeNull();
    expect(teams[1].players).toEqual([
      expect.objectContaining({ displayName: "Attended Player", isCaptain: true }),
    ]);
  });

  it("uses active lineup spots when no published fixture exists", async () => {
    const tables = fixtureTables();
    tables.session_fixtures = [
      { id: "draft", session_id: SESSION, version: 3, published_at: null },
    ];
    tables.session_lineup_spots = [
      { session_id: SESSION, user_id: ACTIVE, team_index: 0, slot_key: "GK" },
      { session_id: SESSION, user_id: LEFT, team_index: 0, slot_key: "ST" },
    ];
    const teams = await loadSessionTeamSheets(makeDb(tables), SESSION, { viewerId: HOST });
    expect(teams).toHaveLength(1);
    expect(teams[0].players.map((player) => player.displayName)).toEqual(["Active Player"]);
    expect(teams[0].name).not.toBe("Unpublished");
  });

  it("returns a real empty result when there are no published teams or lineup spots", async () => {
    const tables = fixtureTables();
    tables.session_fixtures = [];
    expect(await loadSessionTeamSheets(makeDb(tables), SESSION)).toEqual([]);
  });

  it.each([
    "session_fixtures",
    "session_teams",
    "session_team_members",
    "session_participants",
    "profiles",
  ])(
    "surfaces a %s read failure instead of returning a factual roster or empty state",
    async (table) => {
      await expect(
        loadSessionTeamSheets(makeDb(fixtureTables(), table), SESSION, { viewerId: HOST }),
      ).rejects.toThrow();
    },
  );

  it.each(["session_lineup_spots", "session_lineup_settings"])(
    "surfaces a %s read failure in the lineup fallback",
    async (table) => {
      const tables = fixtureTables();
      tables.session_fixtures = [];
      await expect(
        loadSessionTeamSheets(makeDb(tables, table), SESSION, { viewerId: HOST }),
      ).rejects.toThrow();
    },
  );

  it("does not return a private roster to an anonymous or unrelated viewer", async () => {
    const tables = fixtureTables();
    tables.sessions[0].visibility = "private";
    await expect(loadSessionTeamSheets(makeDb(tables), SESSION)).resolves.toEqual([]);
    await expect(
      loadSessionTeamSheets(makeDb(tables), SESSION, { viewerId: "outsider", allowPrivate: true }),
    ).resolves.toEqual([]);
  });
});
