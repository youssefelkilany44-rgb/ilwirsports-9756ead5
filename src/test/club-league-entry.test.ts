import { describe, expect, it, vi, beforeEach } from "vitest";
import {
  EnterClubInput,
  AddClubTeamInput,
  assertClubEntryRole,
  decideFirstEntry,
  enterClubFirstTeam,
  addClubTeam,
  withdrawClubTeam,
  type ClubEntryDb,
} from "@/lib/club-league-entry";

/**
 * 008 T007 + T021 + T023 — club as hub of named teams.
 *
 * Decided model (owner via coordinator, 2026-09-04): the FIRST entry
 * auto-creates exactly one team named after the club and asks NOTHING
 * (the server input has no team field at all); further teams are added
 * explicitly. Entry is captain/vice-captain only, audited, reversible
 * before season start. Proven BEHAVIOURALLY against a fake transport —
 * no database, no source-string assertions on logic.
 */

vi.mock("@/lib/admin-audit.server", () => ({
  recordAdminAudit: vi.fn(async () => undefined),
}));
vi.mock("@/lib/notify.server", () => ({
  notifyUsers: vi.fn(async () => ({ delivered: true })),
}));

import { recordAdminAudit } from "@/lib/admin-audit.server";
import { notifyUsers } from "@/lib/notify.server";

type Row = Record<string, any>;

function makeDb(seed?: { clubs?: Row[]; members?: Row[]; seasons?: Row[]; teams?: Row[] }): ClubEntryDb & {
  tables: { clubs: Row[]; members: Row[]; seasons: Row[]; teams: Row[] };
  writes: Array<{ op: string; table: string; row?: Row }>;
} {
  const tables = {
    clubs: [...(seed?.clubs ?? [])],
    members: [...(seed?.members ?? [])],
    seasons: [...(seed?.seasons ?? [])],
    teams: [...(seed?.teams ?? [])],
  };
  const writes: Array<{ op: string; table: string; row?: Row }> = [];
  const tableFor = (t: string): Row[] => {
    if (t === "clubs") return tables.clubs;
    if (t === "club_members") return tables.members;
    if (t === "league_seasons") return tables.seasons;
    if (t === "league_teams") return tables.teams;
    throw new Error(`unexpected table ${t}`);
  };
  const match = (rows: Row[], conds: Array<[string, any]>) =>
    rows.filter((r) => conds.every(([c, v]) => r[c] === v));
  const builder = (table: string, conds: Array<[string, any]> = []): any => {
    const b: any = {
      select: () => b,
      eq: (c: string, v: any) => builder(table, [...conds, [c, v]]),
      in: (c: string, vs: any[]) => ({
        ...b,
        __in: [c, vs] as const,
        maybeSingle: async () => ({ data: null as Row | null, error: null }),
      }),
      order: () => b,
      limit: () => b,
      maybeSingle: async () => {
        let rows = match(tableFor(table), conds);
        const withIn = (b as any).__in;
        if (withIn) rows = rows.filter((r) => (withIn[1] as any[]).includes(r[withIn[0]]));
        return { data: (rows[0] ?? null) as Row | null, error: null };
      },
      single: async () => {
        const rows = match(tableFor(table), conds);
        return rows[0]
          ? { data: rows[0] as Row, error: null }
          : { data: null as Row | null, error: { message: "none" } };
      },
      insert: async (row: Row) => {
        if (table === "league_teams") {
          const dup = tables.teams.some(
            (t) => t.season_id === row.season_id && t.captain_user_id === row.captain_user_id,
          );
          if (dup) {
            return {
              data: null,
              error: { code: "23505", message: 'duplicate key value violates unique constraint "league_teams_season_id_captain_user_id_key"' },
            };
          }
          const created = { id: `team_${tables.teams.length + 1}`, ...row };
          tables.teams.push(created);
          writes.push({ op: "insert", table, row: created });
          return { data: created, error: null };
        }
        writes.push({ op: "insert", table, row });
        return { data: row, error: null };
      },
      update: (patch: Row) => ({
        eq: (c: string, v: any) => {
          const rows = match(tableFor(table), [...conds, [c, v]]);
          for (const r of rows) Object.assign(r, patch);
          writes.push({ op: "update", table, row: { ...patch, matched: rows.length } });
          return Promise.resolve({ data: rows, error: null });
        },
      }),
    };
    return b;
  };
  return { tables, writes, from: (t: string) => builder(t) };
}

const CLUB = { id: "11111111-1111-4111-8111-111111111111", name: "Subang Smashers", listing_kind: "community" };
const SEASON_OPEN = { id: "22222222-2222-4222-8222-222222222222", league_id: "33333333-3333-4333-8333-333333333333", status: "open", entry_fee_cents: 0 };
const SEASON_PAID = { id: "44444444-4444-4444-8444-444444444444", league_id: "33333333-3333-4333-8333-333333333333", status: "open", entry_fee_cents: 3000 };

const dbWith = (over?: { role?: string; member?: boolean; season?: Row; clubName?: string }) => {
  const role = over?.role ?? "captain";
  const members = over?.member === false ? [] : [{ club_id: CLUB.id, user_id: "u_cap", role }];
  return makeDb({
    // Clone: season/club rows are mutated by withdraw/lock tests; sharing the
    // reference would poison later tests (RED found this).
    clubs: [{ ...CLUB, name: over?.clubName ?? CLUB.name }],
    members,
    seasons: [{ ...(over?.season ?? SEASON_OPEN) }],
  });
};

beforeEach(() => vi.clearAllMocks());

describe("T007 control: an ordinary member is refused from the denied side", () => {
  it("member role cannot enter", async () => {
    const db = dbWith({ role: "member" });
    await expect(assertClubEntryRole(db, CLUB.id, "u_cap")).rejects.toThrow(
      "Only the club captain or vice-captain",
    );
  });

  it("non-member cannot enter", async () => {
    const db = dbWith({ member: false });
    await expect(assertClubEntryRole(db, CLUB.id, "u_stranger")).rejects.toThrow(
      "Only the club captain or vice-captain",
    );
  });

  it("captain and vice-captain pass", async () => {
    await expect(assertClubEntryRole(dbWith({ role: "captain" }), CLUB.id, "u_cap")).resolves.toBe("captain");
    await expect(assertClubEntryRole(dbWith({ role: "vice_captain" }), CLUB.id, "u_cap")).resolves.toBe("vice_captain");
  });

  it("owner/admin are refused under the strict captain-only reading (flagged for owner review)", async () => {
    await expect(assertClubEntryRole(dbWith({ role: "owner" }), CLUB.id, "u_cap")).rejects.toThrow(
      "Only the club captain or vice-captain",
    );
  });
});

describe("T021: first entry auto-creates exactly one team and asks NOTHING", () => {
  it("the server input has no team field — a team_name is stripped, never used", () => {
    const parsed = EnterClubInput.parse({
      season_id: SEASON_OPEN.id,
      club_id: CLUB.id,
      team_name: "Sneaky XI",
    } as any);
    expect(parsed).not.toHaveProperty("team_name");
  });

  it("first entry names the team after the club, captain is the caller, free season confirms", async () => {
    const db = dbWith();
    const res = await enterClubFirstTeam(db, { seasonId: SEASON_OPEN.id, clubId: CLUB.id, userId: "u_cap" });
    expect(res.team_name).toBe("Subang Smashers");
    expect(res.status).toBe("confirmed");
    expect(db.tables.teams).toHaveLength(1);
    expect(db.tables.teams[0]).toMatchObject({
      season_id: SEASON_OPEN.id,
      club_id: CLUB.id,
      name: "Subang Smashers",
      captain_user_id: "u_cap",
    });
    expect(vi.mocked(recordAdminAudit)).toHaveBeenCalledWith(
      expect.objectContaining({ action: "club.league_entered", actorId: "u_cap" }),
    );
  });

  it("paid season enters as pending_payment for the full fee", async () => {
    const db = dbWith({ season: SEASON_PAID });
    const res = await enterClubFirstTeam(db, { seasonId: SEASON_PAID.id, clubId: CLUB.id, userId: "u_cap" });
    expect(res.status).toBe("pending_payment");
    expect(res.amount_cents).toBe(3000);
  });

  it("long club names truncate to the 60-char team limit", () => {
    const decided = decideFirstEntry("A".repeat(80));
    expect(decided.teamName).toHaveLength(60);
  });

  it("a second first-entry call is refused and pointed at add-another-team", async () => {
    const db = dbWith();
    await enterClubFirstTeam(db, { seasonId: SEASON_OPEN.id, clubId: CLUB.id, userId: "u_cap" });
    db.tables.members.push({ club_id: CLUB.id, user_id: "u_vice", role: "vice_captain" });
    await expect(
      enterClubFirstTeam(db, { seasonId: SEASON_OPEN.id, clubId: CLUB.id, userId: "u_vice" }),
    ).rejects.toThrow(/already entered/i);
  });

  it("a caller who already fields an independent team is refused clearly (UNIQUE backstop)", async () => {
    const db = dbWith();
    db.tables.teams.push({
      id: "team_ind",
      season_id: SEASON_OPEN.id,
      club_id: null,
      name: "Lone Wolves",
      captain_user_id: "u_cap",
      status: "confirmed",
    });
    await expect(
      enterClubFirstTeam(db, { seasonId: SEASON_OPEN.id, clubId: CLUB.id, userId: "u_cap" }),
    ).rejects.toThrow(/already field a team/i);
  });

  it("closed season and non-community club are refused", async () => {
    await expect(
      enterClubFirstTeam(dbWith({ season: { ...SEASON_OPEN, status: "active" } }), {
        seasonId: SEASON_OPEN.id,
        clubId: CLUB.id,
        userId: "u_cap",
      }),
    ).rejects.toThrow("Registration closed");
    const db2 = dbWith();
    db2.tables.clubs[0].listing_kind = "directory";
    await expect(
      enterClubFirstTeam(db2, { seasonId: SEASON_OPEN.id, clubId: CLUB.id, userId: "u_cap" }),
    ).rejects.toThrow(/community club/i);
  });
});

describe("T023: add-another-team is gated to entered clubs + leaders", () => {
  it("a club that never entered cannot add a team", async () => {
    const db = dbWith({ role: "vice_captain" });
    await expect(
      addClubTeam(db, { seasonId: SEASON_OPEN.id, clubId: CLUB.id, teamName: "Smashers B", userId: "u_cap" }),
    ).rejects.toThrow(/enter first/i);
  });

  it("after a first entry, the vice-captain adds a named second team", async () => {
    const db = dbWith();
    db.tables.teams.push({
      id: "team_1",
      season_id: SEASON_OPEN.id,
      club_id: CLUB.id,
      name: "Subang Smashers",
      captain_user_id: "u_cap",
      status: "confirmed",
    });
    db.tables.members.push({ club_id: CLUB.id, user_id: "u_vice", role: "vice_captain" });
    const res = await addClubTeam(db, {
      seasonId: SEASON_OPEN.id,
      clubId: CLUB.id,
      teamName: "Smashers B",
      userId: "u_vice",
    });
    expect(res.team_name).toBe("Smashers B");
    expect(db.tables.teams).toHaveLength(2);
    expect(vi.mocked(recordAdminAudit)).toHaveBeenCalledWith(
      expect.objectContaining({ action: "club.league_team_added" }),
    );
  });

  it("an ordinary member cannot add a team even after entry", async () => {
    const db = dbWith();
    db.tables.teams.push({
      id: "team_1",
      season_id: SEASON_OPEN.id,
      club_id: CLUB.id,
      name: "Subang Smashers",
      captain_user_id: "u_cap",
      status: "confirmed",
    });
    db.tables.members.push({ club_id: CLUB.id, user_id: "u_mem", role: "member" });
    await expect(
      addClubTeam(db, { seasonId: SEASON_OPEN.id, clubId: CLUB.id, teamName: "Sneaky XI", userId: "u_mem" }),
    ).rejects.toThrow("Only the club captain or vice-captain");
  });

  it("the same captain cannot field two teams (UNIQUE backstop → friendly error)", async () => {
    const db = dbWith();
    db.tables.teams.push({
      id: "team_1",
      season_id: SEASON_OPEN.id,
      club_id: CLUB.id,
      name: "Subang Smashers",
      captain_user_id: "u_cap",
      status: "confirmed",
    });
    await expect(
      addClubTeam(db, { seasonId: SEASON_OPEN.id, clubId: CLUB.id, teamName: "Smashers B", userId: "u_cap" }),
    ).rejects.toThrow(/already field a team/i);
  });

  it("AddClubTeamInput requires a real team name", () => {
    expect(() => AddClubTeamInput.parse({ season_id: SEASON_OPEN.id, club_id: CLUB.id, team_name: "x" })).toThrow();
  });
});

describe("reversible before season start", () => {
  const enteredDb = () => {
    const db = dbWith();
    db.tables.teams.push({
      id: "team_1",
      season_id: SEASON_OPEN.id,
      club_id: CLUB.id,
      name: "Subang Smashers",
      captain_user_id: "u_cap",
      status: "confirmed",
    });
    return db;
  };

  it("the captain withdraws while open → status withdrawn + audit", async () => {
    const res = await withdrawClubTeam(enteredDb(), { teamId: "team_1", userId: "u_cap" });
    expect(res.status).toBe("withdrawn");
    expect(vi.mocked(recordAdminAudit)).toHaveBeenCalledWith(
      expect.objectContaining({ action: "club.league_withdrawn", actorId: "u_cap" }),
    );
  });

  it("does not withdraw a confirmed paid team without a refund", async () => {
    const db = enteredDb();
    db.tables.teams[0].amount_cents = 1000;
    await expect(withdrawClubTeam(db, { teamId: "team_1", userId: "u_cap" })).rejects.toThrow(
      /refund and support process/i,
    );
    expect(db.tables.teams[0].status).toBe("confirmed");
  });

  it("does not disclose a paid team's state to an unauthorized member", async () => {
    const db = enteredDb();
    db.tables.teams[0].amount_cents = 1000;
    db.tables.members.push({ club_id: CLUB.id, user_id: "u_mem", role: "member" });
    await expect(withdrawClubTeam(db, { teamId: "team_1", userId: "u_mem" })).rejects.toThrow(
      "Only the club captain or vice-captain",
    );
  });

  it("after the season starts the entry locks", async () => {
    const db = enteredDb();
    db.tables.seasons[0].status = "active";
    await expect(withdrawClubTeam(db, { teamId: "team_1", userId: "u_cap" })).rejects.toThrow(
      /season has started/i,
    );
  });

  it("an ordinary member cannot withdraw", async () => {
    const db = enteredDb();
    db.tables.members.push({ club_id: CLUB.id, user_id: "u_mem", role: "member" });
    await expect(withdrawClubTeam(db, { teamId: "team_1", userId: "u_mem" })).rejects.toThrow(
      "Only the club captain or vice-captain",
    );
  });

  it("a withdrawing captain is told when there is nothing to withdraw", async () => {
    await expect(withdrawClubTeam(dbWith(), { teamId: "team_nope", userId: "u_cap" })).rejects.toThrow(
      "Team not found",
    );
  });

  it("entering notifies through the pipeline (best-effort, never blocking)", async () => {
    const db = dbWith();
    await enterClubFirstTeam(db, { seasonId: SEASON_OPEN.id, clubId: CLUB.id, userId: "u_cap" });
    expect(vi.mocked(notifyUsers)).toHaveBeenCalledWith(
      expect.objectContaining({ userIds: ["u_cap"] }),
    );
  });
});
