/**
 * Direct SQL / RLS regression for the fixture-stage RPC. The optional P203_SQL
 * path lets the same tests reproduce the carry-over migration before the fix.
 * PGlite is a disposable, single-connection fixture, not live or concurrency proof.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { rosterRule } from "@/lib/roster-rules";

const migrationPath =
  process.env.P203_SQL ?? "supabase/migrations/20261102142902_league_staff_fixture_rpc.sql";
const migration = readFileSync(resolve(process.cwd(), migrationPath), "utf8");
const currentMigration = readFileSync(
  "supabase/migrations/20261102142902_league_staff_fixture_rpc.sql",
  "utf8",
);
const foundation = readFileSync(
  "supabase/migrations/20261026140000_league_phase_a_foundation.sql",
  "utf8",
);
const roleSecurity = readFileSync(
  "supabase/migrations/20261022092000_rpc_exposure_d10.sql",
  "utf8",
);

function functionDefinition(sql: string, name: string): string {
  const start = sql.indexOf(`CREATE OR REPLACE FUNCTION public.${name}(`);
  if (start < 0) throw new Error(`Missing function ${name}`);
  const end = sql.indexOf("$$;", start);
  if (end < 0) throw new Error(`Missing function terminator for ${name}`);
  return sql.slice(start, end + 3);
}

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [
  organizer,
  fixturesStaff,
  wrongStage,
  otherLeagueStaff,
  expiredStaff,
  revokedStaff,
  tournamentManager,
  scopedTournamentManager,
  admin,
  superAdmin,
  stranger,
] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 12, 13].map(id);
const [league, otherLeague, season, otherSeason, home, away, foreignTeam, pendingTeam] = [
  10, 11, 20, 21, 30, 31, 32, 33,
].map(id);
const emptyLeague = id(14);
const oldFixture = id(40);
const unauthorizedActors = [
  ["stranger", stranger],
  ["tournament manager without a grant", tournamentManager],
  ["tournament manager with another league's grant", otherLeagueStaff],
  ["wrong stage", wrongStage],
  ["expired grant", expiredStaff],
  ["revoked grant", revokedStaff],
] as const;

const schema = `
  CREATE ROLE anon NOLOGIN;
  CREATE ROLE authenticated NOLOGIN;
  CREATE SCHEMA auth;
  CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
    SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
  $$;
  CREATE TYPE public.app_role AS ENUM ('admin', 'super_admin', 'tournament_manager');
  CREATE TYPE public.league_status AS ENUM ('draft', 'open', 'active', 'completed', 'archived');
  CREATE TYPE public.league_season_status AS ENUM ('draft', 'open', 'active', 'completed', 'archived');
  CREATE TYPE public.league_fixture_status AS ENUM ('scheduled', 'played', 'postponed', 'void');
  CREATE TABLE public.user_roles (user_id uuid NOT NULL, role public.app_role NOT NULL);
  CREATE TABLE public.leagues (
    id uuid PRIMARY KEY, name text NOT NULL, organizer_id uuid NOT NULL, sport text,
    status public.league_status NOT NULL DEFAULT 'draft', review_status text NOT NULL DEFAULT 'approved',
    is_hidden boolean NOT NULL DEFAULT false
  );
  CREATE TABLE public.league_seasons (
    id uuid PRIMARY KEY, league_id uuid NOT NULL REFERENCES public.leagues(id), name text NOT NULL,
    status public.league_season_status NOT NULL DEFAULT 'open', is_hidden boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE TABLE public.league_teams (
    id uuid PRIMARY KEY, season_id uuid NOT NULL REFERENCES public.league_seasons(id),
    captain_user_id uuid NOT NULL, status text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE TABLE public.league_team_players (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), team_id uuid NOT NULL REFERENCES public.league_teams(id));
  CREATE TABLE public.league_staff_grants (
    league_id uuid NOT NULL, user_id uuid NOT NULL, stages text[] NOT NULL,
    revoked_at timestamptz, expires_at timestamptz
  );
  CREATE TABLE public.league_fixtures (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), season_id uuid NOT NULL REFERENCES public.league_seasons(id),
    round integer NOT NULL, home_team_id uuid NOT NULL REFERENCES public.league_teams(id),
    away_team_id uuid NOT NULL REFERENCES public.league_teams(id), status public.league_fixture_status NOT NULL,
    home_score integer, away_score integer
  );
  CREATE TABLE public.league_fixture_squads (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), fixture_id uuid NOT NULL REFERENCES public.league_fixtures(id) ON DELETE CASCADE, value text NOT NULL
  );
  CREATE TABLE public.league_fixture_media (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), fixture_id uuid NOT NULL REFERENCES public.league_fixtures(id) ON DELETE CASCADE, value text NOT NULL
  );
  CREATE TABLE public.league_match_events (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), fixture_id uuid NOT NULL REFERENCES public.league_fixtures(id) ON DELETE CASCADE, value text NOT NULL
  );
  CREATE TABLE public.league_mvp_votes (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), fixture_id uuid NOT NULL REFERENCES public.league_fixtures(id) ON DELETE CASCADE, value text NOT NULL
  );
  CREATE TABLE public.league_standings (
    season_id uuid NOT NULL, team_id uuid NOT NULL, points integer NOT NULL
  );
  CREATE TABLE public.admin_audit_log (
    actor_id uuid NOT NULL, action text NOT NULL, resource_type text NOT NULL,
    resource_id text, metadata jsonb NOT NULL
  );
  ALTER TABLE public.league_teams ENABLE ROW LEVEL SECURITY;
  CREATE POLICY captain_reads_own ON public.league_teams FOR SELECT TO authenticated
    USING (captain_user_id = auth.uid());
  ALTER TABLE public.leagues ENABLE ROW LEVEL SECURITY;
  CREATE POLICY leagues_public_read ON public.leagues FOR SELECT TO authenticated
    USING (review_status = 'approved' AND status NOT IN ('draft', 'archived') AND is_hidden = false);
  ALTER TABLE public.league_seasons ENABLE ROW LEVEL SECURITY;
  CREATE POLICY seasons_public_read ON public.league_seasons FOR SELECT TO authenticated
    USING (
      status NOT IN ('draft', 'archived') AND is_hidden = false AND EXISTS (
        SELECT 1 FROM public.leagues l WHERE l.id = league_id
          AND l.review_status = 'approved' AND l.status NOT IN ('draft', 'archived') AND l.is_hidden = false
      )
    );
  GRANT USAGE ON SCHEMA auth, public TO authenticated;
  GRANT SELECT ON public.league_teams TO authenticated;
  GRANT SELECT ON public.leagues, public.league_seasons TO authenticated;
`;

let db: PGlite;

async function asUser<T>(user: string, action: () => Promise<T>): Promise<T> {
  await db.query("SELECT set_config('request.jwt.claim.sub', $1, false)", [user]);
  await db.exec("SET ROLE authenticated");
  try {
    return await action();
  } finally {
    await db.exec("RESET ROLE");
  }
}

async function fixtureVersion(user: string) {
  const response = await asUser(user, () =>
    db.query<{ version: string }>(
      "SELECT public.league_staff_fixture_inputs($1)->>'fixture_version' AS version",
      [season],
    ),
  );
  return response.rows[0].version;
}

async function writeFixture(
  user: string,
  homeTeam: string,
  awayTeam: string,
  replacePlayed = false,
  expectedVersion?: string,
) {
  const version = expectedVersion ?? (await fixtureVersion(user));
  return asUser(user, () =>
    db.query<{ result: { ok: boolean; count: number; replaced_results: number } }>(
      "SELECT public.league_staff_write_fixtures($1, $2::jsonb, $3, $4) AS result",
      [
        season,
        JSON.stringify([
          { round: 1, home_team_id: homeTeam, away_team_id: awayTeam },
          { round: 2, home_team_id: awayTeam, away_team_id: homeTeam },
        ]),
        replacePlayed,
        version,
      ],
    ),
  );
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(schema);
  await db.exec(functionDefinition(roleSecurity, "has_role"));
  await db.exec(functionDefinition(foundation, "is_league_staff"));
  await db.exec(functionDefinition(currentMigration, "league_staff_fixture_seasons"));
  if (process.env.P203_SQL) {
    await db.exec(
      "REVOKE ALL ON FUNCTION public.league_staff_fixture_seasons(uuid) FROM PUBLIC, anon, authenticated; GRANT EXECUTE ON FUNCTION public.league_staff_fixture_seasons(uuid) TO authenticated;",
    );
    await db.exec(functionDefinition(migration, "league_staff_write_fixtures"));
    await db.exec(
      "REVOKE ALL ON FUNCTION public.league_staff_write_fixtures(uuid, jsonb, boolean) FROM PUBLIC; GRANT EXECUTE ON FUNCTION public.league_staff_write_fixtures(uuid, jsonb, boolean) TO authenticated;",
    );
  } else {
    await db.exec(migration);
  }
  await db.query(
    "INSERT INTO public.leagues (id,name,organizer_id,sport,status,review_status,is_hidden) VALUES ($1,'Fixture League',$3,'padel','open','approved',false),($2,'Other League',$3,'padel','open','approved',false)",
    [
      league,
      otherLeague,
      organizer,
    ],
  );
  await db.query(
    "INSERT INTO public.league_seasons (id,league_id,name,status) VALUES ($1,$3,'Season 1','open'),($2,$4,'Season 2','open')",
    [
      season,
      otherSeason,
      league,
      otherLeague,
    ],
  );
  await db.query(
    `INSERT INTO public.league_teams (id,season_id,captain_user_id,status) VALUES
    ($1,$5,$7,'confirmed'),($2,$5,$7,'confirmed'),($3,$6,$7,'confirmed'),($4,$5,$7,'pending_payment')`,
    [home, away, foreignTeam, pendingTeam, season, otherSeason, organizer],
  );
  await db.query(
    `INSERT INTO public.league_staff_grants VALUES
    ($1,$3,ARRAY['fixtures'],NULL,NULL),($1,$4,ARRAY['teams'],NULL,NULL),
    ($2,$5,ARRAY['fixtures'],NULL,NULL),($1,$6,ARRAY['fixtures'],NULL,now()-interval '1 day'),
    ($1,$7,ARRAY['fixtures'],now(),NULL),($1,$8,ARRAY['fixtures'],NULL,NULL)`,
    [league, otherLeague, fixturesStaff, wrongStage, otherLeagueStaff, expiredStaff, revokedStaff, scopedTournamentManager],
  );
  await db.query(
    `INSERT INTO public.user_roles VALUES
     ($1,'tournament_manager'),($2,'tournament_manager'),($3,'tournament_manager'),
     ($4,'admin'),($5,'super_admin')`,
    [tournamentManager, otherLeagueStaff, scopedTournamentManager, admin, superAdmin],
  );
});

beforeEach(async () => {
  await db.exec(
    "RESET ROLE; DELETE FROM public.admin_audit_log; DELETE FROM public.league_fixtures; DELETE FROM public.league_team_players; DELETE FROM public.league_standings;",
  );
  await db.query("UPDATE public.leagues SET status='open', is_hidden=false WHERE id=$1", [league]);
  await db.query("UPDATE public.league_seasons SET status='open', is_hidden=false WHERE id=$1", [season]);
  await db.query("UPDATE public.leagues SET sport='padel' WHERE id=$1", [league]);
  await db.query("INSERT INTO public.league_team_players (team_id) VALUES ($1),($1),($2),($2)", [
    home,
    away,
  ]);
  await db.query(
    "INSERT INTO public.league_fixtures(id,season_id,round,home_team_id,away_team_id,status) VALUES ($1,$2,1,$3,$4,'scheduled')",
    [oldFixture, season, home, away],
  );
  await db.query("INSERT INTO public.league_standings (season_id,team_id,points) VALUES ($1,$2,3)", [
    season,
    home,
  ]);
});

afterAll(async () => {
  await db?.close();
});

describe("fixture-stage writes under the caller's identity", () => {
  it("lets a fixtures grantee list only minimal fields for a draft season in a hidden league", async () => {
    await db.query("UPDATE public.leagues SET status='draft', is_hidden=true WHERE id=$1", [league]);
    await db.query("UPDATE public.league_seasons SET status='draft', is_hidden=true WHERE id=$1", [season]);

    const directRead = await asUser(fixturesStaff, () =>
      db.query("SELECT id FROM public.league_seasons WHERE league_id=$1", [league]),
    );
    expect(directRead.rows).toEqual([]);

    const expected = await db.query<{ seasons: unknown }>(
      "SELECT coalesce(jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'status',s.status,'created_at',s.created_at) ORDER BY s.created_at,s.id),'[]'::jsonb) AS seasons FROM public.league_seasons s WHERE s.league_id=$1",
      [league],
    );
    const result = await asUser(fixturesStaff, () =>
      db.query<{ seasons: unknown }>(
        "SELECT public.league_staff_fixture_seasons($1) AS seasons",
        [league],
      ),
    );
    expect(result.rows[0].seasons).toEqual(expected.rows[0].seasons);
    expect(result.rows[0].seasons).toEqual([
      expect.objectContaining({ id: season, name: "Season 1", status: "draft" }),
    ]);
    expect(Object.keys((result.rows[0].seasons as Array<Record<string, unknown>>)[0]).sort()).toEqual([
      "created_at",
      "id",
      "name",
      "status",
    ]);
  });

  it.each([
    ["organizer", organizer],
    ["fixtures-stage grantee", fixturesStaff],
    ["ILWIR admin", admin],
    ["ILWIR super admin", superAdmin],
  ])("allows %s to list league seasons", async (_label, user) => {
    const result = await asUser(user, () =>
      db.query<{ seasons: Array<{ id: string }> }>(
        "SELECT public.league_staff_fixture_seasons($1) AS seasons",
        [league],
      ),
    );
    expect(result.rows[0].seasons.map((entry) => entry.id)).toEqual([season]);
  });

  it("returns an empty array for an authorized league with no seasons", async () => {
    await db.query(
      "INSERT INTO public.leagues (id,name,organizer_id,sport,status,review_status,is_hidden) VALUES ($1,'Empty League',$2,'padel','draft','approved',true)",
      [emptyLeague, organizer],
    );
    await db.query(
      "INSERT INTO public.league_staff_grants (league_id,user_id,stages) VALUES ($1,$2,ARRAY['fixtures'])",
      [emptyLeague, fixturesStaff],
    );
    const result = await asUser(fixturesStaff, () =>
      db.query<{ seasons: unknown }>(
        "SELECT public.league_staff_fixture_seasons($1) AS seasons",
        [emptyLeague],
      ),
    );
    expect(result.rows[0].seasons).toEqual([]);
  });

  it("does not let a fixtures grantee read a different league's seasons", async () => {
    await expect(
      asUser(fixturesStaff, () =>
        db.query("SELECT public.league_staff_fixture_seasons($1)", [otherLeague]),
      ),
    ).rejects.toThrow("You do not hold the fixtures stage for this league");
  });

  it.each(unauthorizedActors)("denies %s access to another league's fixture seasons", async (_label, user) => {
    await expect(
      asUser(user, () =>
        db.query("SELECT public.league_staff_fixture_seasons($1)", [league]),
      ),
    ).rejects.toThrow("You do not hold the fixtures stage for this league");
  });

  it("does not reveal whether an inaccessible or missing league has seasons", async () => {
    await expect(
      asUser(fixturesStaff, () =>
        db.query("SELECT public.league_staff_fixture_seasons($1)", [id(999)]),
      ),
    ).rejects.toThrow("You do not hold the fixtures stage for this league");
  });

  it("requires a signed-in caller and keeps the seasons projection unavailable to anon", async () => {
    await db.query("SELECT set_config('request.jwt.claim.sub', '', false)");
    await db.exec("SET ROLE authenticated");
    try {
      await expect(
        db.query("SELECT public.league_staff_fixture_seasons($1)", [league]),
      ).rejects.toThrow("Sign in to view fixture seasons");
    } finally {
      await db.exec("RESET ROLE");
    }
    const grants = await db.query<{
      anon_allowed: boolean;
      authenticated_allowed: boolean;
      security_definer: boolean;
      search_path: string[];
    }>(
      "SELECT has_function_privilege('anon','public.league_staff_fixture_seasons(uuid)','EXECUTE') AS anon_allowed, has_function_privilege('authenticated','public.league_staff_fixture_seasons(uuid)','EXECUTE') AS authenticated_allowed, p.prosecdef AS security_definer, p.proconfig AS search_path FROM pg_proc p WHERE p.oid='public.league_staff_fixture_seasons(uuid)'::regprocedure",
    );
    expect(grants.rows[0]).toMatchObject({
      anon_allowed: false,
      authenticated_allowed: true,
      security_definer: true,
    });
    expect(grants.rows[0].search_path).toContain("search_path=pg_catalog, public");
  });

  it.each([
    ["organizer", organizer],
    ["fixtures-stage grantee", fixturesStaff],
    ["tournament manager with this league's fixtures grant", scopedTournamentManager],
    ["ILWIR admin", admin],
    ["ILWIR super admin", superAdmin],
  ])("allows %s to read inputs and write fixtures", async (_label, user) => {
    const inputs = await asUser(user, () =>
      db.query<{ result: { teams: Array<{ id: string }> } }>(
        "SELECT public.league_staff_fixture_inputs($1) AS result",
        [season],
      ),
    );
    expect(inputs.rows[0].result.teams.map((team) => team.id)).toEqual([home, away]);
    const written = await writeFixture(user, home, away);
    expect(written.rows[0].result).toMatchObject({ ok: true, count: 2 });
    const audit = await db.query<{ actor_id: string }>("SELECT actor_id FROM public.admin_audit_log");
    expect(audit.rows).toEqual([{ actor_id: user }]);
  });

  it.each(unauthorizedActors)("denies %s the fixture inputs RPC", async (_label, user) => {
    await expect(
      asUser(user, () => db.query("SELECT public.league_staff_fixture_inputs($1)", [season])),
    ).rejects.toThrow("You do not hold the fixtures stage for this league");
  });

  it.each(unauthorizedActors)("denies %s the fixture write RPC without changing the schedule", async (_label, user) => {
    const expectedVersion = await fixtureVersion(fixturesStaff);
    await expect(writeFixture(user, home, away, false, expectedVersion)).rejects.toThrow(
      "You do not hold the fixtures stage for this league",
    );
    const fixtures = await db.query<{ id: string }>(
      "SELECT id FROM public.league_fixtures WHERE season_id=$1",
      [season],
    );
    expect(fixtures.rows).toEqual([{ id: oldFixture }]);
    const audit = await db.query<{ count: number }>("SELECT count(*)::int AS count FROM public.admin_audit_log");
    expect(audit.rows[0].count).toBe(0);
  });

  it("allows the fixtures grantee to replace a schedule made from confirmed same-season teams", async () => {
    const result = await writeFixture(fixturesStaff, home, away);
    expect(result.rows[0].result).toMatchObject({ ok: true, count: 2 });
    const rows = await db.query<{ home_team_id: string; away_team_id: string }>(
      "SELECT home_team_id, away_team_id FROM public.league_fixtures WHERE season_id=$1 ORDER BY round",
      [season],
    );
    expect(rows.rows).toEqual([
      { home_team_id: home, away_team_id: away },
      { home_team_id: away, away_team_id: home },
    ]);
  });

  const linkedTables = [
    "league_fixture_squads",
    "league_fixture_media",
    "league_match_events",
    "league_mvp_votes",
  ] as const;

  it.each(linkedTables)(
    "fails closed if the %s fixture foreign key becomes deferrable",
    async (table) => {
      const constraint = `${table}_fixture_id_fkey`;
      await db.exec(
        `ALTER TABLE public.${table} ALTER CONSTRAINT ${constraint} DEFERRABLE INITIALLY IMMEDIATE`,
      );
      try {
        await expect(writeFixture(fixturesStaff, home, away)).rejects.toThrow(
          "Fixture data protection could not be verified",
        );
        const fixture = await db.query<{ id: string }>(
          "SELECT id FROM public.league_fixtures WHERE id = $1",
          [oldFixture],
        );
        expect(fixture.rows).toEqual([{ id: oldFixture }]);
      } finally {
        await db.exec(`ALTER TABLE public.${table} ALTER CONSTRAINT ${constraint} NOT DEFERRABLE`);
      }
    },
  );

  it.each(linkedTables)(
    "fails closed if the %s fixture foreign key stops cascading",
    async (table) => {
      const constraint = `${table}_fixture_id_fkey`;
      await db.exec(
        `ALTER TABLE public.${table} DROP CONSTRAINT ${constraint}; ALTER TABLE public.${table} ADD CONSTRAINT ${constraint} FOREIGN KEY (fixture_id) REFERENCES public.league_fixtures(id) ON DELETE RESTRICT`,
      );
      try {
        await expect(writeFixture(fixturesStaff, home, away)).rejects.toThrow(
          "Fixture data protection could not be verified",
        );
      } finally {
        await db.exec(
          `ALTER TABLE public.${table} DROP CONSTRAINT ${constraint}; ALTER TABLE public.${table} ADD CONSTRAINT ${constraint} FOREIGN KEY (fixture_id) REFERENCES public.league_fixtures(id) ON DELETE CASCADE`,
        );
      }
    },
  );

  it("rejects the migration preflight when fixture FK metadata has drifted", async () => {
    const start = currentMigration.indexOf("DO $$");
    const end = currentMigration.indexOf("-- End fixture FK preflight.");
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    const preflight = currentMigration.slice(start, end);
    await db.exec("BEGIN");
    try {
      await db.exec(
        "ALTER TABLE public.league_fixture_media ALTER CONSTRAINT league_fixture_media_fixture_id_fkey DEFERRABLE INITIALLY IMMEDIATE",
      );
      await expect(db.exec(preflight)).rejects.toThrow(
        "Fixture data protection could not be verified",
      );
    } finally {
      await db.exec("ROLLBACK");
    }
  });

  it.each(linkedTables)(
    "protects pre-existing %s records even with played-result override",
    async (table) => {
      await db.query(
        `INSERT INTO public.${table}(fixture_id, value) VALUES ($1, 'before preview')`,
        [oldFixture],
      );
      const version = await fixtureVersion(fixturesStaff);
      await expect(writeFixture(fixturesStaff, home, away, true, version)).rejects.toThrow(
        "Existing fixtures contain linked squad, media, match event or MVP records",
      );
      const linked = await db.query<{ fixture_id: string; value: string }>(
        `SELECT fixture_id, value FROM public.${table}`,
      );
      expect(linked.rows).toEqual([{ fixture_id: oldFixture, value: "before preview" }]);
      const audit = await db.query<{ count: number }>(
        "SELECT count(*)::int AS count FROM public.admin_audit_log",
      );
      expect(audit.rows[0].count).toBe(0);
    },
  );

  it.each(linkedTables)("protects %s inserted after preview", async (table) => {
    const version = await fixtureVersion(fixturesStaff);
    await db.query(`INSERT INTO public.${table}(fixture_id, value) VALUES ($1, 'after preview')`, [
      oldFixture,
    ]);
    await expect(writeFixture(fixturesStaff, home, away, false, version)).rejects.toThrow(
      "Existing fixtures contain linked squad, media, match event or MVP records",
    );
    const linked = await db.query<{ fixture_id: string; value: string }>(
      `SELECT fixture_id, value FROM public.${table}`,
    );
    expect(linked.rows).toEqual([{ fixture_id: oldFixture, value: "after preview" }]);
  });

  it.each(linkedTables)("protects %s changed after preview", async (table) => {
    await db.query(`INSERT INTO public.${table}(fixture_id, value) VALUES ($1, 'before')`, [
      oldFixture,
    ]);
    const version = await fixtureVersion(fixturesStaff);
    await db.query(`UPDATE public.${table} SET value = 'after' WHERE fixture_id = $1`, [
      oldFixture,
    ]);
    await expect(writeFixture(fixturesStaff, home, away, true, version)).rejects.toThrow(
      "Existing fixtures contain linked squad, media, match event or MVP records",
    );
    const linked = await db.query<{ value: string }>(`SELECT value FROM public.${table}`);
    expect(linked.rows).toEqual([{ value: "after" }]);
  });

  it.each(linkedTables)(
    "allows replacement after the %s record was separately removed",
    async (table) => {
      await db.query(
        `INSERT INTO public.${table}(fixture_id, value) VALUES ($1, 'removed intentionally')`,
        [oldFixture],
      );
      const version = await fixtureVersion(fixturesStaff);
      await db.query(`DELETE FROM public.${table} WHERE fixture_id = $1`, [oldFixture]);
      const written = await writeFixture(fixturesStaff, home, away, false, version);
      expect(written.rows[0].result).toMatchObject({ ok: true, count: 2 });
    },
  );

  it("does not block on linked records belonging to another season", async () => {
    const otherFixture = id(41);
    await db.query(
      "INSERT INTO public.league_fixtures(id,season_id,round,home_team_id,away_team_id,status) VALUES ($1,$2,1,$3,$4,'scheduled')",
      [otherFixture, otherSeason, foreignTeam, away],
    );
    for (const table of linkedTables) {
      await db.query(`INSERT INTO public.${table}(fixture_id, value) VALUES ($1, 'other season')`, [
        otherFixture,
      ]);
    }
    const written = await writeFixture(fixturesStaff, home, away);
    expect(written.rows[0].result).toMatchObject({ ok: true, count: 2 });
    for (const table of linkedTables) {
      const linked = await db.query<{ fixture_id: string; value: string }>(
        `SELECT fixture_id, value FROM public.${table}`,
      );
      expect(linked.rows).toEqual([{ fixture_id: otherFixture, value: "other season" }]);
    }
  });

  it.each([foreignTeam, pendingTeam])(
    "refuses ineligible team %s and keeps the previous schedule",
    async (badTeam) => {
      await expect(writeFixture(fixturesStaff, home, badTeam)).rejects.toThrow();
      const rows = await db.query<{ id: string }>(
        "SELECT id FROM public.league_fixtures WHERE season_id=$1",
        [season],
      );
      expect(rows.rows).toEqual([{ id: oldFixture }]);
      const audit = await db.query<{ count: number }>(
        "SELECT count(*)::int AS count FROM public.admin_audit_log",
      );
      expect(audit.rows[0].count).toBe(0);
    },
  );

  it.each([wrongStage, otherLeagueStaff, expiredStaff, revokedStaff])(
    "refuses a wrong, different-league, expired, or revoked grant (%s)",
    async (user) => {
      const expectedVersion = await fixtureVersion(fixturesStaff);
      await expect(writeFixture(user, home, away, false, expectedVersion)).rejects.toThrow();
      const rows = await db.query<{ id: string }>(
        "SELECT id FROM public.league_fixtures WHERE season_id=$1",
        [season],
      );
      expect(rows.rows).toEqual([{ id: oldFixture }]);
    },
  );

  it("does not expose protected team rows to a fixtures grantee", async () => {
    const rows = await asUser(fixturesStaff, () =>
      db.query("SELECT id FROM public.league_teams WHERE season_id=$1", [season]),
    );
    expect(rows.rows).toHaveLength(0);
  });

  it("refuses to replace a played result without explicit confirmation", async () => {
    await db.query(
      "UPDATE public.league_fixtures SET status='played', home_score=2, away_score=1 WHERE id=$1",
      [oldFixture],
    );
    await expect(writeFixture(fixturesStaff, home, away)).rejects.toThrow();
    const rows = await db.query<{ id: string }>(
      "SELECT id FROM public.league_fixtures WHERE season_id=$1",
      [season],
    );
    expect(rows.rows).toEqual([{ id: oldFixture }]);
  });

  it("replaces a played result only with explicit confirmation and reports the replaced count", async () => {
    await db.query(
      "UPDATE public.league_fixtures SET status='played', home_score=2, away_score=1 WHERE id=$1",
      [oldFixture],
    );
    const expectedVersion = await fixtureVersion(fixturesStaff);
    const result = await writeFixture(fixturesStaff, home, away, true, expectedVersion);
    expect(result.rows[0].result.replaced_results).toBe(1);
    const rows = await db.query<{ status: string }>(
      "SELECT status FROM public.league_fixtures WHERE season_id=$1 ORDER BY round",
      [season],
    );
    expect(rows.rows).toEqual([{ status: "scheduled" }, { status: "scheduled" }]);
  });

  it("refuses a result recorded after the confirmed fixture snapshot", async () => {
    const expectedVersion = await fixtureVersion(fixturesStaff);
    await db.query(
      "UPDATE public.league_fixtures SET status='played', home_score=2, away_score=1 WHERE id=$1",
      [oldFixture],
    );

    await expect(writeFixture(fixturesStaff, home, away, true, expectedVersion)).rejects.toThrow(
      "Schedule changed. Refresh and confirm again",
    );
    const fixture = await db.query<{
      id: string;
      status: string;
      home_score: number;
      away_score: number;
    }>(
      "SELECT id,status,home_score,away_score FROM public.league_fixtures WHERE season_id=$1",
      [season],
    );
    expect(fixture.rows).toEqual([{ id: oldFixture, status: "played", home_score: 2, away_score: 1 }]);
    const standings = await db.query("SELECT season_id,team_id,points FROM public.league_standings");
    expect(standings.rows).toEqual([{ season_id: season, team_id: home, points: 3 }]);
    const audit = await db.query<{ count: number }>("SELECT count(*)::int AS count FROM public.admin_audit_log");
    expect(audit.rows[0].count).toBe(0);
  });

  it.each(["completed", "archived"] as const)(
    "refuses replacement for a %s season without changing results or standings",
    async (status) => {
      await db.query("UPDATE public.league_seasons SET status=$1::public.league_season_status WHERE id=$2", [
        status,
        season,
      ]);
      await db.query(
        "UPDATE public.league_fixtures SET status='played', home_score=2, away_score=1 WHERE id=$1",
        [oldFixture],
      );
      const expectedVersion = await fixtureVersion(fixturesStaff);

      await expect(writeFixture(fixturesStaff, home, away, true, expectedVersion)).rejects.toThrow(
        "Fixtures cannot be regenerated for a completed or archived season",
      );
      const fixture = await db.query<{
        id: string;
        status: string;
        home_score: number;
        away_score: number;
      }>(
        "SELECT id,status,home_score,away_score FROM public.league_fixtures WHERE season_id=$1",
        [season],
      );
      expect(fixture.rows).toEqual([{ id: oldFixture, status: "played", home_score: 2, away_score: 1 }]);
      const standings = await db.query("SELECT season_id,team_id,points FROM public.league_standings");
      expect(standings.rows).toEqual([{ season_id: season, team_id: home, points: 3 }]);
      const audit = await db.query<{ count: number }>("SELECT count(*)::int AS count FROM public.admin_audit_log");
      expect(audit.rows[0].count).toBe(0);
    },
  );

  it("does not delete a later result when retrying an uncertain successful replacement", async () => {
    await db.query(
      "UPDATE public.league_fixtures SET status='played', home_score=2, away_score=1 WHERE id=$1",
      [oldFixture],
    );
    const confirmedVersion = await fixtureVersion(fixturesStaff);
    await writeFixture(fixturesStaff, home, away, true, confirmedVersion);
    await db.query(
      "UPDATE public.league_fixtures SET status='played', home_score=4, away_score=3 WHERE season_id=$1 AND round=1",
      [season],
    );
    const afterFirstCommit = await db.query<{
      id: string;
      status: string;
      home_score: number;
      away_score: number;
    }>(
      "SELECT id,status,home_score,away_score FROM public.league_fixtures WHERE season_id=$1 ORDER BY round",
      [season],
    );

    await expect(writeFixture(fixturesStaff, home, away, true, confirmedVersion)).rejects.toThrow(
      "Schedule changed. Refresh and confirm again",
    );
    const afterRetry = await db.query<{
      id: string;
      status: string;
      home_score: number;
      away_score: number;
    }>(
      "SELECT id,status,home_score,away_score FROM public.league_fixtures WHERE season_id=$1 ORDER BY round",
      [season],
    );
    expect(afterRetry.rows).toEqual(afterFirstCommit.rows);
    expect(afterRetry.rows[0]).toMatchObject({ status: "played", home_score: 4, away_score: 3 });
    const audit = await db.query<{ count: number }>(
      "SELECT count(*)::int AS count FROM public.admin_audit_log",
    );
    expect(audit.rows[0].count).toBe(1);
  });

  it("rechecks roster size inside the RPC rather than trusting the server-function caller", async () => {
    await db.query("DELETE FROM public.league_team_players WHERE team_id=$1", [home]);
    await expect(writeFixture(fixturesStaff, home, away)).rejects.toThrow();
    const rows = await db.query<{ id: string }>(
      "SELECT id FROM public.league_fixtures WHERE season_id=$1",
      [season],
    );
    expect(rows.rows).toEqual([{ id: oldFixture }]);
  });

  it("keeps database roster boundaries consistent with the existing sport rules", async () => {
    for (const sport of [
      "football",
      "futsal",
      "basketball",
      "volleyball",
      "badminton",
      "tennis",
      "padel",
      "pickleball",
      "cricket",
      "rugby",
      "netball",
      "other",
      "futsal cricket",
    ]) {
      const { min, max } = rosterRule(sport);
      await db.query("UPDATE public.leagues SET sport=$1 WHERE id=$2", [sport, league]);
      for (const [size, allowed] of [
        [min - 1, false],
        [min, true],
        [max + 1, false],
      ] as const) {
        await db.exec("DELETE FROM public.league_team_players");
        await db.query(
          "INSERT INTO public.league_team_players(team_id) SELECT $1::uuid FROM generate_series(1,$3) UNION ALL SELECT $2::uuid FROM generate_series(1,$3)",
          [home, away, size],
        );
        if (allowed) await expect(writeFixture(fixturesStaff, home, away)).resolves.toBeDefined();
        else
          await expect(writeFixture(fixturesStaff, home, away)).rejects.toThrow(
            "invalid roster size",
          );
      }
    }
  }, 30000);

  it("returns only fixture input data for the authorized stage", async () => {
    const response = await asUser(fixturesStaff, () =>
      db.query<{
        result: {
          sport: string;
          fixture_version: string;
          teams: Array<{ id: string; roster_count: number }>;
        };
      }>(
        "SELECT public.league_staff_fixture_inputs($1) AS result",
        [season],
      ),
    );
    expect(response.rows[0].result.sport).toBe("padel");
    expect(response.rows[0].result.fixture_version).toMatch(/^[0-9a-f]{32}$/);
    expect(response.rows[0].result.teams).toEqual([
      { id: home, roster_count: 2 },
      { id: away, roster_count: 2 },
    ]);
    await expect(
      asUser(wrongStage, () => db.query("SELECT public.league_staff_fixture_inputs($1)", [season])),
    ).rejects.toThrow();
  });

  it("refuses a partial schedule even from an authorized staff caller", async () => {
    const incomplete = [{ round: 1, home_team_id: home, away_team_id: away }];
    const expectedVersion = await fixtureVersion(fixturesStaff);
    await expect(
      asUser(fixturesStaff, () =>
        db.query("SELECT public.league_staff_write_fixtures($1,$2::jsonb,false,$3)", [
          season,
          JSON.stringify(incomplete),
          expectedVersion,
        ]),
      ),
    ).rejects.toThrow();
    const rows = await db.query<{ id: string }>(
      "SELECT id FROM public.league_fixtures WHERE season_id=$1",
      [season],
    );
    expect(rows.rows).toEqual([{ id: oldFixture }]);
  });

  it("refuses to place the same team in two fixtures in the same round", async () => {
    const overlapping = [
      { round: 1, home_team_id: home, away_team_id: away },
      { round: 1, home_team_id: away, away_team_id: home },
    ];
    const expectedVersion = await fixtureVersion(fixturesStaff);
    await expect(
      asUser(fixturesStaff, () =>
        db.query("SELECT public.league_staff_write_fixtures($1,$2::jsonb,false,$3)", [
          season,
          JSON.stringify(overlapping),
          expectedVersion,
        ]),
      ),
    ).rejects.toThrow();
  });

  it("accepts both legs of an odd-team schedule with byes", async () => {
    const thirdTeam = id(34);
    await db.query(
      "INSERT INTO public.league_teams (id,season_id,captain_user_id,status) VALUES ($1,$2,$3,'confirmed')",
      [thirdTeam, season, fixturesStaff],
    );
    await db.query("INSERT INTO public.league_team_players(team_id) VALUES ($1),($1)", [thirdTeam]);
    const fixtures = [
      { round: 1, home_team_id: away, away_team_id: thirdTeam },
      { round: 2, home_team_id: home, away_team_id: thirdTeam },
      { round: 3, home_team_id: home, away_team_id: away },
      { round: 4, home_team_id: thirdTeam, away_team_id: away },
      { round: 5, home_team_id: thirdTeam, away_team_id: home },
      { round: 6, home_team_id: away, away_team_id: home },
    ];
    const expectedVersion = await fixtureVersion(fixturesStaff);
    try {
      const result = await asUser(fixturesStaff, () =>
        db.query<{ result: { count: number } }>(
          "SELECT public.league_staff_write_fixtures($1,$2::jsonb,false,$3) AS result",
          [season, JSON.stringify(fixtures), expectedVersion],
        ),
      );
      expect(result.rows[0].result.count).toBe(6);
    } finally {
      await db.exec("DELETE FROM public.league_fixtures");
      await db.query("DELETE FROM public.league_team_players WHERE team_id=$1", [thirdTeam]);
      await db.query("DELETE FROM public.league_teams WHERE id=$1", [thirdTeam]);
    }
  });

  it("does not grant either fixture RPC to anonymous callers", async () => {
    const grants = await db.query<{ read_allowed: boolean; write_allowed: boolean }>(
      "SELECT has_function_privilege('anon','public.league_staff_fixture_inputs(uuid)','EXECUTE') AS read_allowed, has_function_privilege('anon','public.league_staff_write_fixtures(uuid,jsonb,boolean,text)','EXECUTE') AS write_allowed",
    );
    expect(grants.rows[0]).toEqual({ read_allowed: false, write_allowed: false });
  });
});
