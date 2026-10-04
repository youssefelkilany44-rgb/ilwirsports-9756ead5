// PGlite proof for 20261003108000_team_sheet_standings_gate.sql (015 T073).
//
// Fixture mirrors the live shapes recompute_league_standings touches:
// leagues.sport_config, league_seasons, confirmed league_teams, and
// league_fixtures with sheet_status + scores.
//
// The migration runs verbatim, TWICE, to prove idempotency. A negative
// control runs FIRST: the ORIGINAL function (extracted verbatim from
// 20260618005400) counts an organizer-only draft-sheet result — proving the
// gap the migration closes. After the migration the same rows do not count
// until both captains sign (or legacy NULL, which keeps counting).
//
// Covered:
//   * played+confirmed counts; played+draft/pending_confirm/disputed do not;
//   * played+NULL sheet (legacy) still counts — no history rewrite;
//   * flipping draft→confirmed then recomputing counts (the gate, not data);
//   * void fixtures never count (unchanged).
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const { PGlite } = require(process.env.ILWIR_PGLITE_MODULE || "@electric-sql/pglite");

const NEW_MIGRATION = "20261003108500_team_sheet_standings_gate.sql";
const OLD_MIGRATION = "20260618005400_e6ddaa28-8ef6-4bbd-95d6-b9220581006e.sql";
const read = (n) => readFileSync(path.join(__dirname, "..", "supabase", "migrations", n), "utf8");

const LEAGUE = "10000000-0000-4000-8000-000000000001";
const SEASON = "10000000-0000-4000-8000-000000000002";
const HOME = "10000000-0000-4000-8000-000000000011";
const AWAY = "10000000-0000-4000-8000-000000000012";

async function main() {
  const db = new PGlite();
  const q = (sql, v = []) => db.query(sql, v);
  const asRole = async (role, sql, v = []) => {
    await db.exec(`SET ROLE ${role};`);
    try {
      return await q(sql, v);
    } finally {
      await db.exec("RESET ROLE");
    }
  };

  await db.exec(`
    CREATE ROLE anon;
    CREATE ROLE authenticated;
    CREATE ROLE service_role BYPASSRLS;
    CREATE TYPE public.league_sheet_status AS ENUM ('draft','pending_confirm','confirmed','disputed');
    CREATE TABLE public.leagues (id uuid PRIMARY KEY, sport_config jsonb NOT NULL DEFAULT '{}'::jsonb);
    CREATE TABLE public.league_seasons (id uuid PRIMARY KEY, league_id uuid NOT NULL REFERENCES public.leagues(id));
    CREATE TABLE public.league_teams (id uuid PRIMARY KEY, season_id uuid NOT NULL, status text NOT NULL);
    CREATE TABLE public.league_fixtures (
      id uuid PRIMARY KEY, season_id uuid NOT NULL,
      home_team_id uuid NOT NULL, away_team_id uuid NOT NULL,
      status text NOT NULL, home_score integer, away_score integer,
      sheet_status public.league_sheet_status
    );
    CREATE TABLE public.league_standings (
      season_id uuid NOT NULL, team_id uuid NOT NULL, played int NOT NULL DEFAULT 0,
      won int NOT NULL DEFAULT 0, drawn int NOT NULL DEFAULT 0, lost int NOT NULL DEFAULT 0,
      goals_for int NOT NULL DEFAULT 0, goals_against int NOT NULL DEFAULT 0,
      points numeric NOT NULL DEFAULT 0, updated_at timestamptz,
      PRIMARY KEY (season_id, team_id)
    );
    INSERT INTO public.leagues (id, sport_config) VALUES ('${LEAGUE}', '{"win_pts":3,"draw_pts":1,"loss_pts":0}');
    INSERT INTO public.league_seasons (id, league_id) VALUES ('${SEASON}', '${LEAGUE}');
    INSERT INTO public.league_teams (id, season_id, status)
    VALUES ('${HOME}', '${SEASON}', 'confirmed'), ('${AWAY}', '${SEASON}', 'confirmed');
  `);

  // The ORIGINAL function, extracted verbatim from its migration file.
  const oldFile = read(OLD_MIGRATION);
  const fnStart = oldFile.indexOf("CREATE OR REPLACE FUNCTION public.recompute_league_standings");
  const fnEnd = oldFile.indexOf("GRANT EXECUTE ON FUNCTION public.recompute_league_standings", fnStart);
  assert.ok(fnStart > 0 && fnEnd > fnStart, "original function extractable");
  await db.exec(oldFile.slice(fnStart, fnEnd));

  const seed = (id, status, home, away, sheet) =>
    q(
      `INSERT INTO public.league_fixtures (id, season_id, home_team_id, away_team_id, status, home_score, away_score, sheet_status)
       VALUES ('${id}', '${SEASON}', '${HOME}', '${AWAY}', '${status}', ${home}, ${away}, ${sheet === null ? "NULL" : `'${sheet}'`})`,
    );
  const pointsOf = async (team) =>
    Number(
      Object.values(
        (await q(`SELECT points FROM public.league_standings WHERE season_id='${SEASON}' AND team_id='${team}'`)).rows[0] ?? { points: null },
      )[0],
    );
  const playedOf = async (team) =>
    Number(
      Object.values(
        (await q(`SELECT played FROM public.league_standings WHERE season_id='${SEASON}' AND team_id='${team}'`)).rows[0] ?? { played: null },
      )[0],
    );

  // NEGATIVE CONTROL: organizer-only draft-sheet result counts pre-migration.
  await seed("20000000-0000-4000-8000-000000000001", "played", 3, 0, "draft");
  await asRole("service_role", `SELECT public.recompute_league_standings('${SEASON}')`);
  assert.equal(await pointsOf(HOME), 3, "pre-migration: unsigned draft counts (the gap)");
  await q(`DELETE FROM public.league_fixtures`);

  // Migration applies verbatim, TWICE (idempotency).
  const sql = read(NEW_MIGRATION);
  await db.exec(sql);
  await db.exec(sql);

  // T094: after the migration the season-wide recompute is service_role only
  // (it is fired by the SECURITY DEFINER trigger; the app never calls it from
  // the client). `authenticated` must be denied, or any signed-in user could
  // trigger a season-wide recompute in a loop.
  await assert.rejects(
    asRole("authenticated", `SELECT public.recompute_league_standings('${SEASON}')`),
    /permission denied/i,
    "authenticated must not be able to run the season-wide recompute",
  );
  await assert.rejects(
    asRole("anon", `SELECT public.recompute_league_standings('${SEASON}')`),
    /permission denied/i,
    "anon must not be able to run the season-wide recompute",
  );

  // Post-migration matrix (fresh rows per case).
  await seed("20000000-0000-4000-8000-000000000011", "played", 2, 1, "confirmed");
  await asRole("service_role", `SELECT public.recompute_league_standings('${SEASON}')`);
  assert.equal(await pointsOf(HOME), 3, "confirmed counts");
  assert.equal(await playedOf(HOME), 1);

  await seed("20000000-0000-4000-8000-000000000012", "played", 3, 0, "draft");
  await seed("20000000-0000-4000-8000-000000000013", "played", 3, 0, "pending_confirm");
  await seed("20000000-0000-4000-8000-000000000014", "played", 3, 0, "disputed");
  await asRole("service_role", `SELECT public.recompute_league_standings('${SEASON}')`);
  assert.equal(await pointsOf(HOME), 3, "draft/pending/disputed add nothing");
  assert.equal(await playedOf(HOME), 1);

  // Legacy NULL sheet keeps counting — history is not rewritten.
  await seed("20000000-0000-4000-8000-000000000015", "played", 1, 0, null);
  await asRole("service_role", `SELECT public.recompute_league_standings('${SEASON}')`);
  assert.equal(await pointsOf(HOME), 6, "legacy NULL sheet counts");

  // Signing the draft sheet flips the gate (proves the gate, not the data).
  await q(`UPDATE public.league_fixtures SET sheet_status='confirmed' WHERE id='20000000-0000-4000-8000-000000000012'`);
  await asRole("service_role", `SELECT public.recompute_league_standings('${SEASON}')`);
  assert.equal(await pointsOf(HOME), 9, "newly confirmed counts");

  // Void never counts (unchanged behavior).
  await seed("20000000-0000-4000-8000-000000000016", "void", 9, 0, "confirmed");
  await asRole("service_role", `SELECT public.recompute_league_standings('${SEASON}')`);
  assert.equal(await pointsOf(HOME), 9, "void still excluded");

  console.log("PASS team sheet standings gate: unsigned sheets excluded, legacy preserved, signing flips the gate");
  await db.close();
}

main().catch((e) => {
  console.error("FAIL team sheet standings gate:", e);
  process.exit(1);
});
