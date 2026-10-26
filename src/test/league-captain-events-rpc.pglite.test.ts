/**
 * 024-E · security finding 3 — captain match events through SECURITY DEFINER RPCs, executed in PGlite.
 *
 * What is REAL: the migrations 20260831050000 (roster and squad lock), 20260831060000 (match events and
 * RLS), 20260831070000 (sheet lock trigger and sheet confirmation) and the new 20261026140150
 * (captain RPCs), executed as written.
 * What is STUBBED: auth.uid() reads a session setting; has_role reads a small user_roles table; auth.users,
 * leagues, league_seasons, league_teams and league_fixtures are minimal tables with only the columns the
 * migrations touch; admin_audit_log has the columns the M4 migration writes.
 * No live database is touched. A PGlite result is not target-database evidence.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";

const read = (name: string) =>
  readFileSync(join(process.cwd(), "supabase/migrations", name), "utf8");
const ROSTER = read("20260831050000_league_team_roster_and_squad_lock.sql");
const EVENTS = read("20260831060000_league_match_events.sql");
const SHEET = read("20260831070000_league_sheet_confirmation_and_mvp.sql");
const CAPTAIN = read("20261026140150_league_captain_match_events.sql");

const ORGANIZER = "00000000-0000-4000-8000-0000000000a1";
const ADMIN = "00000000-0000-4000-8000-0000000000c1";
const CAP_HOME = "00000000-0000-4000-8000-0000000000d1";
const CAP_AWAY = "00000000-0000-4000-8000-0000000000d2";
const P_HOME = "00000000-0000-4000-8000-0000000000e1";
const P_AWAY = "00000000-0000-4000-8000-0000000000e2";
const P_BENCH = "00000000-0000-4000-8000-0000000000e3";
const P_OUT = "00000000-0000-4000-8000-0000000000e4";
const STRANGER = "00000000-0000-4000-8000-0000000000f1";
const LEAGUE = "11111111-1111-4111-8111-111111111111";
const SEASON = "22222222-2222-4222-8222-222222222222";
const TEAM_HOME = "33333333-3333-4333-8333-333333333333";
const TEAM_AWAY = "44444444-4444-4444-8444-444444444444";
const TEAM_OTHER = "55555555-5555-4555-8555-555555555555";
const FIXTURE = "66666666-6666-4666-8666-666666666666";
const FIXTURE_SCHEDULED = "77777777-7777-4777-8777-777777777777";
const GHOST_EVENT = "88888888-8888-4888-8888-888888888888";

const RPC_ADD = "public.captain_add_league_match_event(uuid,uuid,uuid,text,integer,text)";
const RPC_REMOVE = "public.captain_remove_league_match_event(uuid)";

const BASE_SCHEMA = `
  DO $$ BEGIN CREATE ROLE anon NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
  DO $$ BEGIN CREATE ROLE authenticated NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
  DO $$ BEGIN CREATE ROLE service_role NOLOGIN BYPASSRLS; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
  CREATE SCHEMA auth;
  CREATE TABLE auth.users (id uuid PRIMARY KEY, email text);
  CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
    SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
  $$;
  CREATE TYPE public.app_role AS ENUM ('admin', 'user');
  CREATE TABLE public.user_roles (user_id uuid NOT NULL, role public.app_role NOT NULL);
  CREATE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
    RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
      SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role)
    $$;
  CREATE TABLE public.leagues (
    id uuid PRIMARY KEY,
    organizer_id uuid,
    organizer_user_id uuid
  );
  CREATE TABLE public.league_seasons (
    id uuid PRIMARY KEY,
    league_id uuid NOT NULL REFERENCES public.leagues(id) ON DELETE CASCADE
  );
  CREATE TABLE public.league_teams (
    id uuid PRIMARY KEY,
    season_id uuid NOT NULL REFERENCES public.league_seasons(id) ON DELETE CASCADE,
    captain_user_id uuid
  );
  CREATE TYPE public.league_fixture_status AS ENUM ('scheduled','played','postponed','void');
  CREATE TABLE public.league_fixtures (
    id uuid PRIMARY KEY,
    season_id uuid NOT NULL REFERENCES public.league_seasons(id) ON DELETE CASCADE,
    round integer NOT NULL DEFAULT 1,
    home_team_id uuid NOT NULL REFERENCES public.league_teams(id) ON DELETE CASCADE,
    away_team_id uuid NOT NULL REFERENCES public.league_teams(id) ON DELETE CASCADE,
    scheduled_at timestamptz,
    home_score integer,
    away_score integer,
    status public.league_fixture_status NOT NULL DEFAULT 'scheduled'
  );
  CREATE TABLE public.admin_audit_log (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_id uuid NOT NULL,
    actor_email text,
    action text NOT NULL,
    resource_type text NOT NULL,
    resource_id text,
    metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now()
  );
`;

let db: PGlite;
let currentUser: string | null = null;

/** Runs the following statements as the signed-in user, or as the owner when uid is null. */
async function asUser(uid: string | null): Promise<void> {
  currentUser = uid;
  const sub = uid ? `'${uid}'` : "''";
  await db.exec(
    `RESET ROLE; SELECT set_config('request.jwt.claim.sub', ${sub}, false);` +
      (uid ? " SET ROLE authenticated;" : ""),
  );
}

/** Resolves to the error message, or null when the statement succeeded. */
async function errorOf(sql: string, params: unknown[] = []): Promise<string | null> {
  return (await errorInfoOf(sql, params))?.message ?? null;
}

/** Message and SQLSTATE of the refusal, or null. The RPC raises 22023; the sheet-lock trigger raises P0001. */
async function errorInfoOf(
  sql: string,
  params: unknown[] = [],
): Promise<{ message: string; code: string } | null> {
  try {
    await db.query(sql, params);
    return null;
  } catch (e) {
    return { message: (e as Error).message, code: String((e as { code?: unknown }).code ?? "") };
  }
}

/** Reads as the owner, then restores the caller so the next statement runs as before. */
async function ownerRows<T = Record<string, unknown>>(
  sql: string,
  params: unknown[] = [],
): Promise<T[]> {
  const caller = currentUser;
  await asUser(null);
  const res = await db.query<T>(sql, params);
  await asUser(caller);
  return res.rows;
}

async function eventCount(): Promise<number> {
  const rows = await ownerRows<{ n: number }>(
    "SELECT count(*)::int AS n FROM public.league_match_events",
  );
  return rows[0].n;
}

async function setSheet(status: string): Promise<void> {
  await asUser(null);
  await db.exec(
    `UPDATE public.league_fixtures SET sheet_status = '${status}' WHERE id = '${FIXTURE}'`,
  );
}

/**
 * Calls captain_add_league_match_event as `uid`. It refuses to run when the session is someone else,
 * so a test cannot pass by accident as the wrong user. Resolves to the error message or null.
 */
function addAs(
  uid: string,
  team: string,
  player: string,
  kind: string,
  minute: number | null,
  note: string | null,
  fixture = FIXTURE,
): Promise<string | null> {
  if ((currentUser ?? "") !== uid)
    throw new Error(`test bug: session is ${currentUser}, not ${uid}`);
  return errorOf(
    "SELECT public.captain_add_league_match_event($1::uuid, $2::uuid, $3::uuid, $4::text, $5::integer, $6::text)",
    [fixture, team, player, kind, minute, note],
  );
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(BASE_SCHEMA);
  await db.exec(ROSTER);
  await db.exec(EVENTS);
  await db.exec(SHEET);
  await db.exec(CAPTAIN);
  await db.exec(`
    INSERT INTO auth.users (id, email) VALUES
      ('${ORGANIZER}', 'organizer@example.test'), ('${ADMIN}', 'admin@example.test'),
      ('${CAP_HOME}', 'home@example.test'), ('${CAP_AWAY}', 'away@example.test'),
      ('${P_HOME}', 'p1@example.test'), ('${P_AWAY}', 'p2@example.test'),
      ('${P_BENCH}', 'p3@example.test'), ('${P_OUT}', 'p4@example.test'),
      ('${STRANGER}', 'stranger@example.test');
    INSERT INTO public.user_roles (user_id, role) VALUES ('${ADMIN}', 'admin');
    INSERT INTO public.leagues (id, organizer_id) VALUES ('${LEAGUE}', '${ORGANIZER}');
    INSERT INTO public.league_seasons (id, league_id) VALUES ('${SEASON}', '${LEAGUE}');
    INSERT INTO public.league_teams (id, season_id, captain_user_id) VALUES
      ('${TEAM_HOME}', '${SEASON}', '${CAP_HOME}'),
      ('${TEAM_AWAY}', '${SEASON}', '${CAP_AWAY}'),
      ('${TEAM_OTHER}', '${SEASON}', NULL);
    INSERT INTO public.league_fixtures (id, season_id, round, home_team_id, away_team_id, status) VALUES
      ('${FIXTURE}', '${SEASON}', 1, '${TEAM_HOME}', '${TEAM_AWAY}', 'played'),
      ('${FIXTURE_SCHEDULED}', '${SEASON}', 2, '${TEAM_HOME}', '${TEAM_AWAY}', 'scheduled');
    INSERT INTO public.league_team_players (team_id, user_id) VALUES
      ('${TEAM_HOME}', '${P_HOME}'), ('${TEAM_HOME}', '${P_BENCH}'), ('${TEAM_AWAY}', '${P_AWAY}');
    INSERT INTO public.league_fixture_squads (fixture_id, team_id, user_id) VALUES
      ('${FIXTURE}', '${TEAM_HOME}', '${P_HOME}'), ('${FIXTURE}', '${TEAM_AWAY}', '${P_AWAY}');
  `);
});

// Every test starts on a draft sheet, so one failing test cannot leave a later one on a submitted sheet.
beforeEach(async () => {
  await setSheet("draft");
});

afterAll(async () => {
  await db?.close();
});

describe("a captain records their own team's events through the RPC", () => {
  it("the home captain records a goal for a named player on a draft sheet, and the audit row says who", async () => {
    await asUser(null);
    await db.exec(`DELETE FROM public.league_match_events`);
    await asUser(CAP_HOME);
    await expect(addAs(CAP_HOME, TEAM_HOME, P_HOME, "goal", 44, "header")).resolves.toBeNull();
    const rows = await ownerRows<{
      kind: string;
      minute: number;
      note: string;
      created_by: string;
      team_id: string;
    }>("SELECT kind, minute, note, created_by, team_id FROM public.league_match_events");
    expect(rows).toEqual([
      { kind: "goal", minute: 44, note: "header", created_by: CAP_HOME, team_id: TEAM_HOME },
    ]);
    const audit = await ownerRows<{ actor_id: string; action: string }>(
      "SELECT actor_id, action FROM public.admin_audit_log WHERE action = 'league_match_event.captain_add'",
    );
    expect(audit).toEqual([{ actor_id: CAP_HOME, action: "league_match_event.captain_add" }]);
  });

  it("the away captain records for the away team", async () => {
    await asUser(CAP_AWAY);
    await expect(addAs(CAP_AWAY, TEAM_AWAY, P_AWAY, "assist", null, null)).resolves.toBeNull();
  });

  it("records on a disputed sheet, which the organizer must still resolve", async () => {
    await setSheet("disputed");
    await asUser(CAP_HOME);
    await expect(addAs(CAP_HOME, TEAM_HOME, P_HOME, "yellow", 12, null)).resolves.toBeNull();
    await setSheet("draft");
  });

  it("accepts an absent minute and a blank note, stored as NULL", async () => {
    await asUser(CAP_HOME);
    await expect(addAs(CAP_HOME, TEAM_HOME, P_HOME, "red", null, "   ")).resolves.toBeNull();
    const rows = await ownerRows<{ minute: number | null; note: string | null }>(
      "SELECT minute, note FROM public.league_match_events WHERE kind = 'red'",
    );
    expect(rows).toEqual([{ minute: null, note: null }]);
  });
});

describe("the RPC refuses what the captain may not do, and writes nothing", () => {
  it("refuses once the sheet is pending confirmation or confirmed", async () => {
    await asUser(CAP_HOME);
    for (const status of ["pending_confirm", "confirmed"]) {
      await setSheet(status);
      await asUser(CAP_HOME);
      const before = await eventCount();
      await expect(addAs(CAP_HOME, TEAM_HOME, P_HOME, "goal", 1, null), status).resolves.toContain(
        "This score sheet has been submitted. Reopen it before changing anything.",
      );
      expect(await eventCount(), status).toBe(before);
    }
    await setSheet("draft");
  });

  it("the RPC refuses a submitted sheet with its own error, before the sheet lock trigger runs", async () => {
    // The trigger refuses the same write with the same sentence, but it raises P0001. The RPC's own check raises
    // 22023. Asserting the code proves the RPC's check is present, not only the trigger underneath it.
    await setSheet("confirmed");
    await asUser(CAP_HOME);
    const info = await errorInfoOf(
      "SELECT public.captain_add_league_match_event($1::uuid, $2::uuid, $3::uuid, $4::text, $5::integer, $6::text)",
      [FIXTURE, TEAM_HOME, P_HOME, "goal", 1, null],
    );
    expect(info).toEqual({
      message: "This score sheet has been submitted. Reopen it before changing anything.",
      code: "22023",
    });
    await setSheet("draft");
  });

  it("refuses a fixture that has not been played", async () => {
    await asUser(CAP_HOME);
    await expect(
      addAs(CAP_HOME, TEAM_HOME, P_HOME, "goal", 1, null, FIXTURE_SCHEDULED),
    ).resolves.toContain("Events can be entered once the match has been played.");
  });

  it("refuses a team that is not playing in the fixture", async () => {
    await asUser(CAP_HOME);
    await expect(addAs(CAP_HOME, TEAM_OTHER, P_HOME, "goal", 1, null)).resolves.toContain(
      "That team is not playing in this fixture",
    );
  });

  it("refuses the other team's captain, a stranger, and the organizer or admin, who keep their own path", async () => {
    await asUser(CAP_AWAY);
    await expect(addAs(CAP_AWAY, TEAM_HOME, P_HOME, "goal", 1, null)).resolves.toContain(
      "Only this team's captain can enter these events",
    );
    await asUser(STRANGER);
    await expect(addAs(STRANGER, TEAM_HOME, P_HOME, "goal", 1, null)).resolves.toContain(
      "Only this team's captain can enter these events",
    );
    await asUser(ORGANIZER);
    await expect(addAs(ORGANIZER, TEAM_HOME, P_HOME, "goal", 1, null)).resolves.toContain(
      "Only this team's captain can enter these events",
    );
    await asUser(ADMIN);
    await expect(addAs(ADMIN, TEAM_HOME, P_HOME, "goal", 1, null)).resolves.toContain(
      "Only this team's captain can enter these events",
    );
  });

  it("refuses a player who is on the roster but not named in this fixture's squad", async () => {
    await asUser(CAP_HOME);
    await expect(addAs(CAP_HOME, TEAM_HOME, P_BENCH, "goal", 1, null)).resolves.toContain(
      "Player is not in this match squad",
    );
    await expect(addAs(CAP_HOME, TEAM_HOME, P_OUT, "goal", 1, null)).resolves.toContain(
      "Player is not in this match squad",
    );
  });

  it("refuses an unknown kind, a minute outside 0..200, and a note over 200 characters", async () => {
    await asUser(CAP_HOME);
    await expect(addAs(CAP_HOME, TEAM_HOME, P_HOME, "penalty", 1, null)).resolves.toContain(
      "Choose goal, own goal, assist, yellow or red.",
    );
    await expect(addAs(CAP_HOME, TEAM_HOME, P_HOME, "goal", 201, null)).resolves.toContain(
      "Minute must be a whole number from 0 to 200.",
    );
    await expect(addAs(CAP_HOME, TEAM_HOME, P_HOME, "goal", -1, null)).resolves.toContain(
      "Minute must be a whole number from 0 to 200.",
    );
    await expect(addAs(CAP_HOME, TEAM_HOME, P_HOME, "goal", 1, "x".repeat(201))).resolves.toContain(
      "Note must be 200 characters or fewer.",
    );
  });

  it("refuses an anonymous caller", async () => {
    await asUser(null);
    await expect(addAs("", TEAM_HOME, P_HOME, "goal", 1, null)).resolves.not.toBeNull();
  });
});

describe("the RLS policy and the sheet lock still stand underneath the RPC", () => {
  it("negative control: a captain's direct INSERT is still refused by the organizer-only policy", async () => {
    await asUser(CAP_HOME);
    const err = await errorOf(
      "INSERT INTO public.league_match_events (fixture_id, team_id, user_id, kind, created_by) VALUES ($1, $2, $3, 'goal', $4)",
      [FIXTURE, TEAM_HOME, P_HOME, CAP_HOME],
    );
    expect(err).toMatch(/row-level security/i);
  });

  it("the sheet lock trigger still refuses a write to a pending_confirm sheet, even for the owner", async () => {
    await setSheet("pending_confirm");
    await asUser(null);
    const err = await errorOf(
      "INSERT INTO public.league_match_events (fixture_id, team_id, user_id, kind) VALUES ($1, $2, $3, 'goal')",
      [FIXTURE, TEAM_HOME, P_HOME],
    );
    expect(err).toMatch(/has been submitted/i);
    await setSheet("draft");
  });

  it("the sheet lock trigger allows a draft or disputed sheet, which the RPC relies on", async () => {
    await asUser(null);
    await setSheet("disputed");
    const err = await errorOf(
      "INSERT INTO public.league_match_events (fixture_id, team_id, user_id, kind) VALUES ($1, $2, $3, 'goal')",
      [FIXTURE, TEAM_HOME, P_HOME],
    );
    expect(err).toBeNull();
    await db.exec(
      `DELETE FROM public.league_match_events WHERE fixture_id = '${FIXTURE}' AND kind = 'goal' AND created_by IS NULL`,
    );
    await setSheet("draft");
  });
});

describe("a captain removes only their own team's event, through the RPC", () => {
  let homeEvent = "";

  beforeAll(async () => {
    await asUser(CAP_HOME);
    await addAs(CAP_HOME, TEAM_HOME, P_HOME, "own_goal", 70, "deflection");
    const rows = await ownerRows<{ id: string }>(
      "SELECT id FROM public.league_match_events WHERE kind = 'own_goal' AND note = 'deflection'",
    );
    homeEvent = rows[0].id;
  });

  it("refuses the other team's captain before any delete", async () => {
    await asUser(CAP_AWAY);
    const before = await eventCount();
    await expect(
      errorOf("SELECT public.captain_remove_league_match_event($1::uuid)", [homeEvent]),
    ).resolves.toContain("Only this team's captain can remove these events");
    expect(await eventCount()).toBe(before);
  });

  it("refuses a stranger and an unknown event", async () => {
    await asUser(STRANGER);
    await expect(
      errorOf("SELECT public.captain_remove_league_match_event($1::uuid)", [homeEvent]),
    ).resolves.toContain("Only this team's captain can remove these events");
    await asUser(CAP_HOME);
    await expect(
      errorOf("SELECT public.captain_remove_league_match_event($1::uuid)", [GHOST_EVENT]),
    ).resolves.toContain("Event not found");
  });

  it("refuses removal once the sheet is pending confirmation", async () => {
    await setSheet("pending_confirm");
    await asUser(CAP_HOME);
    await expect(
      errorOf("SELECT public.captain_remove_league_match_event($1::uuid)", [homeEvent]),
    ).resolves.toContain(
      "This score sheet has been submitted. Reopen it before changing anything.",
    );
    await setSheet("draft");
  });

  it("the home captain removes their own event on a draft sheet, and the audit row is written", async () => {
    await asUser(CAP_HOME);
    await expect(
      errorOf("SELECT public.captain_remove_league_match_event($1::uuid)", [homeEvent]),
    ).resolves.toBeNull();
    const left = await ownerRows<{ id: string }>(
      "SELECT id FROM public.league_match_events WHERE id = $1",
      [homeEvent],
    );
    expect(left).toEqual([]);
    const audit = await ownerRows<{ actor_id: string }>(
      "SELECT actor_id FROM public.admin_audit_log WHERE action = 'league_match_event.captain_remove' AND resource_id = $1",
      [homeEvent],
    );
    expect(audit).toEqual([{ actor_id: CAP_HOME }]);
  });
});

describe("grants and definer hardening", () => {
  it("is SECURITY DEFINER with a pinned search_path, for both functions", async () => {
    const rows = await ownerRows<{
      proname: string;
      prosecdef: boolean;
      proconfig: string[] | null;
    }>(
      `SELECT proname, prosecdef, proconfig FROM pg_proc
        WHERE proname IN ('captain_add_league_match_event', 'captain_remove_league_match_event')
        ORDER BY proname`,
    );
    expect(rows).toHaveLength(2);
    for (const r of rows) {
      expect(r.prosecdef, r.proname).toBe(true);
      expect(r.proconfig ?? [], r.proname).toContain("search_path=pg_catalog, public");
    }
  });

  it("grants EXECUTE to authenticated, and to no anon and no PUBLIC", async () => {
    await asUser(null);
    const auth = await ownerRows<{ ok: boolean }>(
      `SELECT has_function_privilege('authenticated', '${RPC_ADD}', 'EXECUTE') AS ok
       UNION ALL SELECT has_function_privilege('authenticated', '${RPC_REMOVE}', 'EXECUTE')`,
    );
    expect(auth.map((r) => r.ok)).toEqual([true, true]);
    const anon = await ownerRows<{ ok: boolean }>(
      `SELECT has_function_privilege('anon', '${RPC_ADD}', 'EXECUTE') AS ok
       UNION ALL SELECT has_function_privilege('anon', '${RPC_REMOVE}', 'EXECUTE')`,
    );
    expect(anon.map((r) => r.ok)).toEqual([false, false]);
    // grantee 0 in aclexplode is PUBLIC.
    const pub = await ownerRows<{ n: number }>(
      `SELECT count(*)::int AS n FROM pg_proc p, aclexplode(p.proacl) a
        WHERE p.proname IN ('captain_add_league_match_event', 'captain_remove_league_match_event')
          AND a.grantee = 0`,
    );
    expect(pub[0].n).toBe(0);
  });
});

describe("the migration file", () => {
  it("sets a lock timeout before anything else, and never TRUNCATEs or edits policies", () => {
    expect(CAPTAIN).toMatch(/SET lock_timeout = '8s'/);
    expect(CAPTAIN.indexOf("SET lock_timeout")).toBeLessThan(
      CAPTAIN.indexOf("CREATE OR REPLACE FUNCTION"),
    );
    expect(CAPTAIN).not.toMatch(/\bTRUNCATE\b/i);
    expect(CAPTAIN).not.toMatch(
      /CREATE POLICY|DROP POLICY|ALTER POLICY|ENABLE ROW LEVEL SECURITY/i,
    );
  });

  it("revokes from PUBLIC, anon and authenticated, then grants to authenticated only", () => {
    // \s+ because the statements wrap across lines.
    expect(CAPTAIN).toMatch(
      /REVOKE ALL ON FUNCTION public\.captain_add_league_match_event\(uuid, uuid, uuid, text, integer, text\)\s+FROM PUBLIC, anon, authenticated/,
    );
    expect(CAPTAIN).toMatch(
      /REVOKE ALL ON FUNCTION public\.captain_remove_league_match_event\(uuid\)\s+FROM PUBLIC, anon, authenticated/,
    );
    expect(CAPTAIN).toMatch(
      /GRANT EXECUTE ON FUNCTION public\.captain_add_league_match_event\(uuid, uuid, uuid, text, integer, text\)\s+TO authenticated/,
    );
    expect(CAPTAIN).toMatch(
      /GRANT EXECUTE ON FUNCTION public\.captain_remove_league_match_event\(uuid\)\s+TO authenticated/,
    );
  });
});
