/**
 * Shared PGlite harness for the spec 024 M2 staff sheet decision (T029) and standings (T030) tests.
 *
 * What is REAL: the M1 foundation migration; the events guard (20260831060000) and sheet lock
 * (20260831070000) functions and triggers; the standings recompute (20261003108500) and its trigger
 * (20260618005400); and the M2 migration itself. Each is read from the shipped file and run as written
 * (sliced to the function and trigger block where the file also holds unrelated DDL).
 *
 * What is STUBBED: auth.uid() reads a session setting; auth.users, has_role, the league tables and
 * admin_audit_log carry only the columns the real code touches; recompute_probe counts how many times
 * the standings recompute writes league_standings (one INSERT statement per recompute).
 *
 * Local PGlite evidence only. It never touches a live database.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";

const migrationsDir = join(process.cwd(), "supabase/migrations");

function readMigration(name: string): string {
  return readFileSync(join(migrationsDir, name), "utf8");
}

/** The text from `start` through the first `end` marker after it. Throws when either is missing. */
function sliceBlock(text: string, start: string, end: string): string {
  const from = text.indexOf(start);
  if (from < 0) throw new Error(`block start not found: ${start.slice(0, 70)}`);
  const to = text.indexOf(end, from);
  if (to < 0) throw new Error(`block end not found: ${end.slice(0, 70)}`);
  return text.slice(from, to + end.length);
}

export const USERS = {
  ADMIN: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  SUPER: "a0000000-0000-4000-8000-000000000001",
  TM: "a0000000-0000-4000-8000-000000000002",
  STAFF_RESULTS: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  STAFF_DISPUTES: "b0000000-0000-4000-8000-000000000001",
  STAFF_OTHER_LEAGUE: "b0000000-0000-4000-8000-000000000002",
  STAFF_EXPIRED: "b0000000-0000-4000-8000-000000000003",
  STAFF_REVOKED: "b0000000-0000-4000-8000-000000000004",
  PLAIN: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
  PLAYER_HOME: "d0000000-0000-4000-8000-000000000001",
  PLAYER_AWAY: "d0000000-0000-4000-8000-000000000002",
  PLAYER_OUTSIDE: "d0000000-0000-4000-8000-000000000003",
} as const;

export const IDS = {
  LEAGUE_1: "11111111-1111-4111-8111-111111111111",
  LEAGUE_2: "22222222-2222-4222-8222-222222222222",
  SEASON_1: "33333333-3333-4333-8333-333333333333",
  SEASON_2: "34343434-3434-4343-8343-343434343434",
  TEAM_HOME: "51515151-5151-4515-8515-515151515151",
  TEAM_AWAY: "52525252-5252-4525-8525-525252525252",
  TEAM_OTHER: "53535353-5353-4535-8535-535353535353",
  TEAM_OTHER_2: "54545454-5454-4545-8545-545454545454",
  FX_PENDING: "61616161-6161-4616-8616-616161616161",
  FX_DISPUTED: "62626262-6262-4626-8626-626262626262",
  FX_CONFIRMED: "63636363-6363-4636-8636-636363636363",
  FX_DRAFT: "64646464-6464-4646-8646-646464646464",
  FX_SCHEDULED: "65656565-6565-4656-8656-656565656565",
  FX_VOID: "66666666-6666-4666-8666-666666666666",
  FX_LEAGUE_2: "67676767-6767-4676-8676-676767676767",
} as const;

/** Seed values the tests assert against. Fixed numbers, never recomputed by the code under test. */
export const SEED = {
  FX_PENDING: { home: 2, away: 1 },
  FX_DISPUTED: { home: 1, away: 0 },
  FX_CONFIRMED: { home: 3, away: 0 },
} as const;

const STUB_SCHEMA = `
  DO $$ BEGIN CREATE ROLE anon NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
  DO $$ BEGIN CREATE ROLE authenticated NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
  DO $$ BEGIN CREATE ROLE service_role NOLOGIN BYPASSRLS; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
  CREATE SCHEMA auth;
  CREATE TABLE auth.users (id uuid PRIMARY KEY, email text);
  CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
    SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
  $$;
  CREATE TYPE public.app_role AS ENUM ('admin', 'super_admin', 'tournament_manager', 'user');
  CREATE TABLE public.user_roles (user_id uuid NOT NULL, role public.app_role NOT NULL);
  CREATE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
    RETURNS boolean LANGUAGE sql STABLE AS $$
      SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role)
    $$;
  CREATE TABLE public.leagues (
    id uuid PRIMARY KEY,
    sport_config jsonb NOT NULL DEFAULT '{}'::jsonb
  );
  CREATE TABLE public.league_seasons (
    id uuid PRIMARY KEY,
    league_id uuid NOT NULL REFERENCES public.leagues(id) ON DELETE CASCADE
  );
  CREATE TYPE public.league_fixture_status AS ENUM ('scheduled', 'played', 'postponed', 'void');
  CREATE TYPE public.league_sheet_status AS ENUM ('draft', 'pending_confirm', 'confirmed', 'disputed');
  CREATE TABLE public.league_teams (
    id uuid PRIMARY KEY,
    season_id uuid NOT NULL REFERENCES public.league_seasons(id) ON DELETE CASCADE,
    name text NOT NULL,
    status text NOT NULL DEFAULT 'confirmed'
  );
  CREATE TABLE public.league_fixtures (
    id uuid PRIMARY KEY,
    season_id uuid NOT NULL REFERENCES public.league_seasons(id) ON DELETE CASCADE,
    round integer NOT NULL DEFAULT 1,
    home_team_id uuid NOT NULL REFERENCES public.league_teams(id) ON DELETE CASCADE,
    away_team_id uuid NOT NULL REFERENCES public.league_teams(id) ON DELETE CASCADE,
    status public.league_fixture_status NOT NULL DEFAULT 'scheduled',
    sheet_status public.league_sheet_status NOT NULL DEFAULT 'draft',
    home_score integer,
    away_score integer,
    sheet_dispute_note text,
    sheet_disputed_by uuid,
    sheet_disputed_at timestamptz,
    home_sheet_confirmed_at timestamptz,
    away_sheet_confirmed_at timestamptz
  );
  CREATE TABLE public.league_team_players (
    team_id uuid NOT NULL REFERENCES public.league_teams(id) ON DELETE CASCADE,
    user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    PRIMARY KEY (team_id, user_id)
  );
  CREATE TABLE public.league_fixture_squads (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    fixture_id uuid NOT NULL REFERENCES public.league_fixtures(id) ON DELETE CASCADE,
    team_id uuid NOT NULL REFERENCES public.league_teams(id) ON DELETE CASCADE,
    user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    UNIQUE (fixture_id, user_id)
  );
  CREATE TYPE public.league_match_event_kind AS ENUM ('goal', 'own_goal', 'assist', 'yellow', 'red');
  CREATE TABLE public.league_match_events (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    fixture_id uuid NOT NULL REFERENCES public.league_fixtures(id) ON DELETE CASCADE,
    team_id uuid NOT NULL REFERENCES public.league_teams(id) ON DELETE CASCADE,
    user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    kind public.league_match_event_kind NOT NULL,
    minute integer CHECK (minute IS NULL OR (minute BETWEEN 0 AND 200)),
    note text CHECK (note IS NULL OR length(note) <= 200),
    created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE TABLE public.league_standings (
    season_id uuid NOT NULL REFERENCES public.league_seasons(id) ON DELETE CASCADE,
    team_id uuid NOT NULL REFERENCES public.league_teams(id) ON DELETE CASCADE,
    played integer, won integer, drawn integer, lost integer,
    goals_for integer, goals_against integer, points integer,
    updated_at timestamptz,
    PRIMARY KEY (season_id, team_id)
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
  CREATE TABLE public.recompute_probe (id bigserial PRIMARY KEY);
  CREATE FUNCTION public.tg_probe_recompute() RETURNS trigger LANGUAGE plpgsql AS $$
  BEGIN
    INSERT INTO public.recompute_probe DEFAULT VALUES;
    RETURN NULL;
  END
  $$;
  CREATE TRIGGER league_standings_probe AFTER INSERT ON public.league_standings
    FOR EACH STATEMENT EXECUTE FUNCTION public.tg_probe_recompute();
`;

const SEED_SQL = `
  INSERT INTO auth.users (id, email) VALUES
    ('${USERS.ADMIN}', 'admin@example.test'),
    ('${USERS.SUPER}', 'super@example.test'),
    ('${USERS.TM}', 'tm@example.test'),
    ('${USERS.STAFF_RESULTS}', 'results@example.test'),
    ('${USERS.STAFF_DISPUTES}', 'disputes@example.test'),
    ('${USERS.STAFF_OTHER_LEAGUE}', 'other@example.test'),
    ('${USERS.STAFF_EXPIRED}', 'expired@example.test'),
    ('${USERS.STAFF_REVOKED}', 'revoked@example.test'),
    ('${USERS.PLAIN}', 'plain@example.test'),
    ('${USERS.PLAYER_HOME}', 'home-player@example.test'),
    ('${USERS.PLAYER_AWAY}', 'away-player@example.test'),
    ('${USERS.PLAYER_OUTSIDE}', 'outside-player@example.test');
  INSERT INTO public.user_roles (user_id, role) VALUES
    ('${USERS.ADMIN}', 'admin'), ('${USERS.SUPER}', 'super_admin'), ('${USERS.TM}', 'tournament_manager');

  INSERT INTO public.leagues (id, sport_config) VALUES
    ('${IDS.LEAGUE_1}', '{"win_pts":3,"draw_pts":1,"loss_pts":0}'),
    ('${IDS.LEAGUE_2}', '{"win_pts":3,"draw_pts":1,"loss_pts":0}');
  INSERT INTO public.league_seasons (id, league_id) VALUES
    ('${IDS.SEASON_1}', '${IDS.LEAGUE_1}'), ('${IDS.SEASON_2}', '${IDS.LEAGUE_2}');
  INSERT INTO public.league_teams (id, season_id, name) VALUES
    ('${IDS.TEAM_HOME}', '${IDS.SEASON_1}', 'Home'),
    ('${IDS.TEAM_AWAY}', '${IDS.SEASON_1}', 'Away'),
    ('${IDS.TEAM_OTHER}', '${IDS.SEASON_2}', 'Other'),
    ('${IDS.TEAM_OTHER_2}', '${IDS.SEASON_2}', 'Other two');
  INSERT INTO public.league_team_players (team_id, user_id) VALUES
    ('${IDS.TEAM_HOME}', '${USERS.PLAYER_HOME}'), ('${IDS.TEAM_AWAY}', '${USERS.PLAYER_AWAY}');
`;

// The grants table comes from the real M1 migration, so this insert runs after M1.
const GRANTS_SEED_SQL = `
  INSERT INTO public.league_staff_grants (league_id, user_id, stages, granted_by, expires_at, revoked_at) VALUES
    ('${IDS.LEAGUE_1}', '${USERS.STAFF_RESULTS}', ARRAY['results'], '${USERS.ADMIN}', NULL, NULL),
    ('${IDS.LEAGUE_1}', '${USERS.STAFF_DISPUTES}', ARRAY['disputes'], '${USERS.ADMIN}', NULL, NULL),
    ('${IDS.LEAGUE_2}', '${USERS.STAFF_OTHER_LEAGUE}', ARRAY['results'], '${USERS.ADMIN}', NULL, NULL),
    ('${IDS.LEAGUE_1}', '${USERS.STAFF_EXPIRED}', ARRAY['results'], '${USERS.ADMIN}', now() - interval '1 day', NULL),
    ('${IDS.LEAGUE_1}', '${USERS.STAFF_REVOKED}', ARRAY['results'], '${USERS.ADMIN}', NULL, now() - interval '1 day');
`;

/** Fixtures and squads, inserted as the owner. Events are inserted before the sheet is confirmed. */
const FIXTURE_SEED_SQL = `
  INSERT INTO public.league_fixtures (id, season_id, round, home_team_id, away_team_id, status, sheet_status, home_score, away_score) VALUES
    ('${IDS.FX_PENDING}', '${IDS.SEASON_1}', 1, '${IDS.TEAM_HOME}', '${IDS.TEAM_AWAY}', 'played', 'pending_confirm', ${SEED.FX_PENDING.home}, ${SEED.FX_PENDING.away}),
    ('${IDS.FX_DISPUTED}', '${IDS.SEASON_1}', 2, '${IDS.TEAM_HOME}', '${IDS.TEAM_AWAY}', 'played', 'disputed', ${SEED.FX_DISPUTED.home}, ${SEED.FX_DISPUTED.away}),
    ('${IDS.FX_CONFIRMED}', '${IDS.SEASON_1}', 3, '${IDS.TEAM_HOME}', '${IDS.TEAM_AWAY}', 'played', 'draft', ${SEED.FX_CONFIRMED.home}, ${SEED.FX_CONFIRMED.away}),
    ('${IDS.FX_DRAFT}', '${IDS.SEASON_1}', 4, '${IDS.TEAM_HOME}', '${IDS.TEAM_AWAY}', 'played', 'draft', 0, 0),
    ('${IDS.FX_SCHEDULED}', '${IDS.SEASON_1}', 5, '${IDS.TEAM_HOME}', '${IDS.TEAM_AWAY}', 'scheduled', 'draft', NULL, NULL),
    ('${IDS.FX_VOID}', '${IDS.SEASON_1}', 6, '${IDS.TEAM_HOME}', '${IDS.TEAM_AWAY}', 'void', 'draft', NULL, NULL),
    ('${IDS.FX_LEAGUE_2}', '${IDS.SEASON_2}', 1, '${IDS.TEAM_OTHER}', '${IDS.TEAM_OTHER_2}', 'played', 'pending_confirm', 1, 0);

  INSERT INTO public.league_fixture_squads (fixture_id, team_id, user_id) VALUES
    ('${IDS.FX_PENDING}', '${IDS.TEAM_HOME}', '${USERS.PLAYER_HOME}'),
    ('${IDS.FX_PENDING}', '${IDS.TEAM_AWAY}', '${USERS.PLAYER_AWAY}'),
    ('${IDS.FX_DISPUTED}', '${IDS.TEAM_HOME}', '${USERS.PLAYER_HOME}'),
    ('${IDS.FX_DISPUTED}', '${IDS.TEAM_AWAY}', '${USERS.PLAYER_AWAY}'),
    ('${IDS.FX_CONFIRMED}', '${IDS.TEAM_HOME}', '${USERS.PLAYER_HOME}'),
    ('${IDS.FX_CONFIRMED}', '${IDS.TEAM_AWAY}', '${USERS.PLAYER_AWAY}');

  INSERT INTO public.league_match_events (fixture_id, team_id, user_id, kind, minute, note, created_by) VALUES
    ('${IDS.FX_CONFIRMED}', '${IDS.TEAM_HOME}', '${USERS.PLAYER_HOME}', 'goal', 10, 'Opener', '${USERS.ADMIN}');

  UPDATE public.league_fixtures SET sheet_status = 'confirmed' WHERE id = '${IDS.FX_CONFIRMED}';
`;

export interface M2Db {
  db: PGlite;
  /** Runs as the owner (RLS and grants bypassed) and returns the rows. */
  owner<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
  /** Sets the caller: a user id, or null for anon. */
  asUser(uid: string | null): Promise<void>;
  /** Calls league_staff_decide_sheet as the current caller. */
  decide(
    fixtureId: string,
    action: string,
    reason: string,
    events: unknown,
  ): Promise<{ ok: true; value: Record<string, unknown> } | { ok: false; message: string; code: string | null }>;
  /** Number of standings recomputes so far (one probe row per recompute). */
  recomputeCount(): Promise<number>;
  close(): Promise<void>;
}

export async function createM2Db(): Promise<M2Db> {
  const db = new PGlite();
  await db.exec(STUB_SCHEMA);

  const m1 = readMigration("20261026140000_league_phase_a_foundation.sql");
  await db.exec(m1);

  // Real events guard and sheet lock, sliced from the migrations that own them.
  const guard = readMigration("20260831060000_league_match_events.sql");
  await db.exec(
    sliceBlock(
      guard,
      "CREATE OR REPLACE FUNCTION public.tg_league_match_events_guard()",
      "FOR EACH ROW EXECUTE FUNCTION public.tg_league_match_events_guard();",
    ),
  );
  const sheet = readMigration("20260831070000_league_sheet_confirmation_and_mvp.sql");
  await db.exec(
    sliceBlock(
      sheet,
      "CREATE OR REPLACE FUNCTION public.tg_league_match_events_sheet_lock()",
      "FOR EACH ROW EXECUTE FUNCTION public.tg_league_match_events_sheet_lock();",
    ),
  );

  // Real standings recompute (the gate that counts only confirmed sheets) and its fixture trigger.
  await db.exec(readMigration("20261003108500_team_sheet_standings_gate.sql"));
  const recomputeTrigger = readMigration("20260618005400_e6ddaa28-8ef6-4bbd-95d6-b9220581006e.sql");
  await db.exec(
    sliceBlock(
      recomputeTrigger,
      "-- Trigger: any fixture change",
      "FOR EACH ROW EXECUTE FUNCTION public.trg_league_fixture_recompute();",
    ),
  );

  await db.exec(SEED_SQL);
  await db.exec(GRANTS_SEED_SQL);
  await db.exec(readMigration("20261026140100_league_staff_sheet_decision.sql"));
  await db.exec(FIXTURE_SEED_SQL);
  // Seed writes already recomputed standings; count from zero for the tests.
  await db.exec("TRUNCATE public.recompute_probe RESTART IDENTITY;");

  const ownerQuery = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => {
    await db.exec("RESET ROLE;");
    const res = await db.query<T>(sql, params);
    return res.rows;
  };

  return {
    db,
    owner: ownerQuery,
    asUser: async (uid) => {
      const sub = uid ? `'${uid}'` : "''";
      await db.exec(`RESET ROLE; SELECT set_config('request.jwt.claim.sub', ${sub}, false);`);
      await db.exec(uid === null ? "SET ROLE anon;" : "SET ROLE authenticated;");
    },
    decide: async (fixtureId, action, reason, events) => {
      try {
        const res = await db.query<{ result: Record<string, unknown> }>(
          "SELECT public.league_staff_decide_sheet($1::uuid, $2::text, $3::text, $4::jsonb) AS result",
          [fixtureId, action, reason, events === undefined ? null : JSON.stringify(events)],
        );
        return { ok: true, value: res.rows[0].result };
      } catch (e) {
        const err = e as Error & { code?: string };
        return { ok: false, message: err.message, code: err.code ?? null };
      }
    },
    recomputeCount: async () => {
      const rows = await ownerQuery<{ n: string }>("SELECT count(*)::text AS n FROM public.recompute_probe");
      return Number(rows[0].n);
    },
    close: async () => {
      await db.close();
    },
  };
}
