/**
 * 024 / US2 / T022 — the server guard on captain-entered match events.
 *
 * Captains may enter goals, own goals, assists, yellow and red cards for their
 * OWN team, for players named in THIS fixture's squad, while the fixture is
 * played and the sheet is not yet submitted. The organizer and admins keep the
 * path they had. Everyone else is refused before any write happens.
 *
 * The client is a mock: these tests prove what the server asks for and refuses,
 * not what Postgres does. Target-database proof belongs to session-core style
 * evidence, not to this file.
 */
import { describe, expect, it, vi } from "vitest";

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

import {
  addMatchEventAs,
  removeMatchEventAs,
  SCORE_SHEET_FORBIDDEN_MESSAGE,
} from "@/lib/league-match-events.functions";

const FIXTURE = "f0000000-0000-0000-0000-000000000001";
const HOME = "a0000000-0000-0000-0000-000000000001";
const AWAY = "b0000000-0000-0000-0000-000000000002";
const HOME_CAP = "cap-home";
const AWAY_CAP = "cap-away";
const ORGANIZER = "organizer-1";
const HOME_PLAYER = "c0000000-0000-0000-0000-00000000000a";
const OTHER_PLAYER = "c0000000-0000-0000-0000-00000000000b";
const EVENT = "e0000000-0000-0000-0000-000000000001";

type Opts = {
  status?: string;
  sheetStatus?: string;
  squad?: string[];
  isAdmin?: boolean;
  insertError?: { message: string } | null;
  /** Error the captain RPCs return (024-E): a missing function, or a sentence the database raised. */
  rpcError?: { code?: string; message: string } | null;
  eventTeamId?: string | null;
  deleteCount?: number;
};

function fakeClient(o: Opts = {}) {
  const calls: Array<{ table: string; op: string; args: unknown[] }> = [];
  const fixture = {
    id: FIXTURE,
    home_team_id: HOME,
    away_team_id: AWAY,
    home_score: null,
    away_score: null,
    scheduled_at: "2026-10-20T10:00:00.000Z",
    status: o.status ?? "played",
    sheet_status: o.sheetStatus ?? "draft",
    home_sheet_confirmed_at: null,
    away_sheet_confirmed_at: null,
    sheet_dispute_note: null,
    home: { captain_user_id: HOME_CAP },
    away: { captain_user_id: AWAY_CAP },
    league_seasons: { leagues: { organizer_id: ORGANIZER, organizer_user_id: null } },
  };
  const client: any = {
    calls,
    rpc: async (name: string, args: unknown) => {
      calls.push({ table: "rpc", op: name, args: [args] });
      if (name.startsWith("captain_") && o.rpcError) return { data: null, error: o.rpcError };
      return { data: name === "has_role" ? o.isAdmin === true : null, error: null };
    },
    from: (table: string) => {
      let last = "";
      const b: any = {};
      for (const op of ["select", "eq", "in", "order", "insert", "delete"]) {
        b[op] = (...args: unknown[]) => {
          // Only writes decide what an awaited builder returns; a chained
          // .eq() after .delete() must not hide the delete.
          if (op === "insert" || op === "delete") last = op;
          calls.push({ table, op, args });
          return b;
        };
      }
      b.maybeSingle = async () => {
        calls.push({ table, op: "maybeSingle", args: [] });
        if (table === "league_fixtures") return { data: fixture, error: null };
        if (table === "league_match_events")
          return { data: o.eventTeamId ? { team_id: o.eventTeamId } : null, error: null };
        return { data: null, error: null };
      };
      b.then = (resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) => {
        let result: unknown;
        if (table === "league_fixture_squads") {
          result = {
            data: (o.squad ?? [HOME_PLAYER]).map((user_id) => ({ user_id })),
            error: null,
          };
        } else if (last === "insert") {
          result = { error: o.insertError ?? null };
        } else if (last === "delete") {
          result = { error: null, count: o.deleteCount ?? 1 };
        } else {
          result = { data: [], error: null };
        }
        return Promise.resolve(result).then(resolve, reject);
      };
      return b;
    },
  };
  return client;
}

const inserts = (c: any) =>
  c.calls.filter((x: any) => x.table === "league_match_events" && x.op === "insert");
const deletes = (c: any) =>
  c.calls.filter((x: any) => x.table === "league_match_events" && x.op === "delete");
const rpcCalls = (c: any, name: string) =>
  c.calls.filter((x: any) => x.table === "rpc" && x.op === name);
const entry = (over: Record<string, unknown> = {}) => ({
  fixture_id: FIXTURE,
  team_id: HOME,
  user_id: HOME_PLAYER,
  kind: "goal",
  minute: 44,
  note: null,
  ...over,
});

describe("a captain enters their own team's events", () => {
  // 024-E: a captain's write goes through captain_add_league_match_event (SECURITY DEFINER), because the
  // organizer-only RLS policy refuses a direct insert. These pins used to assert the direct insert.
  it("records a squad goal for the captain's own team through the captain RPC, never a direct insert", async () => {
    const c = fakeClient();
    await expect(addMatchEventAs(c, HOME_CAP, entry())).resolves.toEqual({ ok: true });
    const [call] = rpcCalls(c, "captain_add_league_match_event");
    expect(call.args[0]).toEqual({
      p_fixture_id: FIXTURE,
      p_team_id: HOME,
      p_player_id: HOME_PLAYER,
      p_kind: "goal",
      p_minute: 44,
      p_note: null,
    });
    expect(inserts(c)).toHaveLength(0);
  });

  it("the away captain may write for the away team, through the RPC", async () => {
    const c = fakeClient({ squad: [OTHER_PLAYER] });
    await addMatchEventAs(c, AWAY_CAP, entry({ team_id: AWAY, user_id: OTHER_PLAYER }));
    expect(rpcCalls(c, "captain_add_league_match_event")).toHaveLength(1);
    expect(inserts(c)).toHaveLength(0);
  });

  it("refuses a captain writing for the other team, before any write", async () => {
    const c = fakeClient();
    await expect(addMatchEventAs(c, HOME_CAP, entry({ team_id: AWAY }))).rejects.toThrow(
      SCORE_SHEET_FORBIDDEN_MESSAGE,
    );
    expect(inserts(c)).toHaveLength(0);
  });

  it("refuses a player who is not named in this fixture's squad, before any write", async () => {
    const c = fakeClient();
    await expect(addMatchEventAs(c, HOME_CAP, entry({ user_id: OTHER_PLAYER }))).rejects.toThrow(
      "Player is not in this match squad",
    );
    expect(inserts(c)).toHaveLength(0);
  });

  it("refuses a minute of 201 with a sentence that names the minute", async () => {
    const c = fakeClient();
    await expect(addMatchEventAs(c, HOME_CAP, entry({ minute: 201 }))).rejects.toThrow(/minute/i);
    expect(inserts(c)).toHaveLength(0);
  });

  it("refuses a fixture that has not been played yet", async () => {
    const c = fakeClient({ status: "scheduled" });
    await expect(addMatchEventAs(c, HOME_CAP, entry())).rejects.toThrow(
      "Events can be entered once the match has been played.",
    );
    expect(inserts(c)).toHaveLength(0);
  });

  it("refuses once the sheet has been submitted to the captains", async () => {
    for (const sheetStatus of ["pending_confirm", "confirmed"]) {
      const c = fakeClient({ sheetStatus });
      await expect(addMatchEventAs(c, HOME_CAP, entry()), sheetStatus).rejects.toThrow(
        "This score sheet has been submitted. Reopen it before changing anything.",
      );
      expect(inserts(c), sheetStatus).toHaveLength(0);
    }
  });

  it("says plainly when the captain RPC is missing (migration not applied), instead of reporting success", async () => {
    const c = fakeClient({
      rpcError: { code: "PGRST202", message: "Could not find the function in the schema cache" },
    });
    await expect(addMatchEventAs(c, HOME_CAP, entry())).rejects.toThrow(
      "Captain entries cannot be saved yet. Ask the organizer to record them.",
    );
  });

  it("says plainly when the RPC is missing for a Postgres reason (undefined function)", async () => {
    const c = fakeClient({ rpcError: { code: "42883", message: "function does not exist" } });
    await expect(addMatchEventAs(c, HOME_CAP, entry())).rejects.toThrow(
      "Captain entries cannot be saved yet. Ask the organizer to record them.",
    );
  });

  it("shows the database's own sentence for a refusal, and does not blame the migration", async () => {
    const c = fakeClient({
      rpcError: {
        code: "P0001",
        message: "This score sheet has been submitted. Reopen it before changing anything.",
      },
    });
    const err = await addMatchEventAs(c, HOME_CAP, entry()).catch((e: Error) => e);
    expect((err as Error).message).toBe(
      "This score sheet has been submitted. Reopen it before changing anything.",
    );
  });

  it("maps the named-player trigger sentence through the RPC to the squad sentence", async () => {
    const c = fakeClient({
      rpcError: { code: "P0001", message: "That player was not named for this match" },
    });
    await expect(addMatchEventAs(c, HOME_CAP, entry())).rejects.toThrow(
      "That player was not named in this team's squad for this match.",
    );
  });
});

describe("everyone else is refused before any write", () => {
  it("a stranger is refused", async () => {
    const c = fakeClient();
    await expect(addMatchEventAs(c, "stranger", entry())).rejects.toThrow(
      SCORE_SHEET_FORBIDDEN_MESSAGE,
    );
    expect(inserts(c)).toHaveLength(0);
  });

  it("the other team's captain is refused on this team's events", async () => {
    const c = fakeClient();
    await expect(addMatchEventAs(c, AWAY_CAP, entry())).rejects.toThrow(
      SCORE_SHEET_FORBIDDEN_MESSAGE,
    );
    expect(inserts(c)).toHaveLength(0);
  });

  it("the organizer keeps the existing path, unchanged by the captain rules", async () => {
    const c = fakeClient({ status: "scheduled", sheetStatus: "draft" });
    await addMatchEventAs(c, ORGANIZER, entry());
    expect(inserts(c)).toHaveLength(1);
  });

  it("an admin keeps the existing path", async () => {
    const c = fakeClient({ isAdmin: true });
    await addMatchEventAs(c, "admin-user", entry());
    expect(inserts(c)).toHaveLength(1);
  });
});

describe("a captain removes only their own team's event", () => {
  // 024-E: the captain's removal goes through captain_remove_league_match_event, not a direct delete.
  it("removes an event for their own team through the captain RPC", async () => {
    const c = fakeClient({ eventTeamId: HOME });
    await expect(
      removeMatchEventAs(c, HOME_CAP, { fixture_id: FIXTURE, event_id: EVENT }),
    ).resolves.toEqual({ ok: true });
    expect(rpcCalls(c, "captain_remove_league_match_event")).toEqual([
      expect.objectContaining({ args: [{ p_event_id: EVENT }] }),
    ]);
    expect(deletes(c)).toHaveLength(0);
  });

  it("the organizer's removal keeps the direct delete path", async () => {
    const c = fakeClient({ eventTeamId: HOME });
    await expect(
      removeMatchEventAs(c, ORGANIZER, { fixture_id: FIXTURE, event_id: EVENT }),
    ).resolves.toEqual({ ok: true });
    expect(deletes(c)).toHaveLength(1);
    expect(rpcCalls(c, "captain_remove_league_match_event")).toHaveLength(0);
  });

  it("refuses to remove the other team's event, before any delete", async () => {
    const c = fakeClient({ eventTeamId: AWAY });
    await expect(
      removeMatchEventAs(c, HOME_CAP, { fixture_id: FIXTURE, event_id: EVENT }),
    ).rejects.toThrow(SCORE_SHEET_FORBIDDEN_MESSAGE);
    expect(deletes(c)).toHaveLength(0);
  });

  it("refuses a captain removing an event once the sheet is submitted", async () => {
    const c = fakeClient({ eventTeamId: HOME, sheetStatus: "pending_confirm" });
    await expect(
      removeMatchEventAs(c, HOME_CAP, { fixture_id: FIXTURE, event_id: EVENT }),
    ).rejects.toThrow("This score sheet has been submitted. Reopen it before changing anything.");
    expect(deletes(c)).toHaveLength(0);
  });

  it("a stranger cannot remove anything", async () => {
    const c = fakeClient({ eventTeamId: HOME });
    await expect(
      removeMatchEventAs(c, "stranger", { fixture_id: FIXTURE, event_id: EVENT }),
    ).rejects.toThrow(SCORE_SHEET_FORBIDDEN_MESSAGE);
    expect(deletes(c)).toHaveLength(0);
  });
});
