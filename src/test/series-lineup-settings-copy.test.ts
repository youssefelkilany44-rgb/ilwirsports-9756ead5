// @vitest-environment node
// Team sheets follow the recurring series (Dec 2026 bug fix).
//
// PGlite runs the shipped migration (20261207220000_series_lineup_settings_copy.sql) against a
// minimal sessions schema, so each assertion is about the SQL the app calls. Proves:
//   1. create_session_series copies the parent's lineup settings (formation, team count, custom
//      team names) onto every occurrence it creates.
//   2. A parent without a settings row still creates children, with no settings rows.
//   3. Replaying the series creation changes nothing (idempotent on both tables).
//   4. The cron rollover copies the settings of the most recent occurrence that has one, so host
//      edits on a later week (renamed teams) carry forward to the next one.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const HOST = "00000000-0000-4000-8000-000000000101";
const PARENT = "00000000-0000-4000-8000-000000000102";
const BARE_PARENT = "00000000-0000-4000-8000-000000000103";
const ROLL_ROOT = "00000000-0000-4000-8000-000000000104";
const ROLL_CHILD = "00000000-0000-4000-8000-000000000105";
const ROLL_HOST = "00000000-0000-4000-8000-000000000106";

// Fixed future starts: the series idempotency key is (parent_session_id, start_at), so a replay
// must use the exact same timestamps, which now() cannot give across statements.
const START_A = "2031-01-06T13:00:00+00:00";
const START_B = "2031-01-13T13:00:00+00:00";

const MIGRATION = readFileSync(
  join(__dirname, "../../supabase/migrations/20261207220000_series_lineup_settings_copy.sql"),
  "utf8",
);

let db: PGlite;

const SESSION_COLS = `(
  id uuid primary key default gen_random_uuid(),
  title text, description text, sport_id uuid, club_id uuid,
  start_at timestamptz not null, end_at timestamptz,
  venue_name text, venue_address text, venue_type text, lat double precision, lng double precision,
  capacity integer, fee_cents integer, currency text, visibility text, access text, min_skill text,
  recurrence_rule text, game_template text, min_games_per_team integer,
  include_host boolean, gender text, play_format text, photographer boolean,
  payment_qr_url text, payment_qr_verified boolean, sport_settings jsonb,
  host_id uuid not null, parent_session_id uuid, series_index smallint,
  status text not null default 'open', created_at timestamptz not null default now()
)`;

async function insertSession(over: Record<string, string>): Promise<void> {
  const merged = {
    id: "gen_random_uuid()",
    title: "'Weekly futsal'",
    start_at: "now() - interval '8 days'",
    end_at: "now() - interval '8 days' + interval '2 hours'",
    capacity: "27",
    fee_cents: "500",
    include_host: "true",
    host_id: `'${HOST}'`,
    parent_session_id: "null",
    series_index: "null",
    recurrence_rule: "null",
    created_at: "now() - interval '9 days'",
    ...over,
  };
  const cols = Object.keys(merged).join(", ");
  const vals = Object.values(merged).join(", ");
  await db.exec(`insert into public.sessions (${cols}) values (${vals})`);
}

async function settingsOf(sessionId: string) {
  const res = await db.query<Record<string, unknown>>(
    "select enabled, team_count, formation, position_limits, teams from public.session_lineup_settings where session_id = $1",
    [sessionId],
  );
  return res.rows;
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth;
    create table auth.users(id uuid primary key);
    insert into auth.users(id) values ('${HOST}'), ('${ROLL_HOST}');
    create function auth.uid() returns uuid language sql stable as $$ select '${HOST}'::uuid $$;
    create type public.participant_status as enum ('joined','attended','left','removed','waitlisted');
    create table public.sessions ${SESSION_COLS};
    create unique index on public.sessions (parent_session_id, start_at);
    create table public.session_participants(
      session_id uuid references public.sessions(id) on delete cascade,
      user_id uuid references auth.users(id) on delete cascade,
      status public.participant_status,
      unique (session_id, user_id)
    );
    create table public.session_lineup_settings(
      session_id uuid primary key references public.sessions(id) on delete cascade,
      enabled boolean not null default true,
      team_count integer not null default 2 check (team_count between 2 and 4),
      formation text not null check (char_length(formation) between 1 and 20),
      position_limits jsonb not null default '{}'::jsonb check (jsonb_typeof(position_limits) = 'object'),
      teams jsonb not null default '[]'::jsonb check (jsonb_typeof(teams) = 'array'),
      updated_at timestamptz not null default now(),
      updated_by uuid
    );
    create table public.session_recurrence_rollover_audit(
      id bigint generated always as identity primary key,
      root_session_id uuid, next_session_id uuid, action text, note text,
      created_at timestamptz not null default now()
    );
    create function public._internal_membership_tier(p_user_id uuid) returns text
      language sql stable as $$ select 'free' $$;
  `);
  await db.exec(MIGRATION);
});

afterAll(async () => {
  await db.close();
});

describe("create_session_series: every occurrence starts with the parent's team sheet", () => {
  it("copies formation, team count and custom team names onto each child", async () => {
    await insertSession({ id: `'${PARENT}'` });
    await db.exec(`
      insert into public.session_lineup_settings (session_id, enabled, team_count, formation, position_limits, teams, updated_by)
      values ('${PARENT}', true, 3, '1-2-1', '{"GK":1,"DF":1,"LW":1,"RW":1,"ST":1,"SUB":4}',
        '[{"index":0,"name":"Team A","color":"green"},{"index":1,"name":"Team B","color":"gold"},{"index":2,"name":"Team C","color":"white"}]',
        '${HOST}')
    `);
    const res = await db.query<{ created_session_id: string }>(
      "select * from public.create_session_series($1, array[$2::timestamptz, $3::timestamptz])",
      [PARENT, START_A, START_B],
    );
    expect(res.rows).toHaveLength(2);
    for (const row of res.rows) {
      const settings = await settingsOf(row.created_session_id);
      expect(settings).toHaveLength(1);
      expect(settings[0]).toMatchObject({ enabled: true, team_count: 3, formation: "1-2-1" });
      const teams = settings[0].teams as Array<{ name: string }>;
      expect(teams.map((t) => t.name)).toEqual(["Team A", "Team B", "Team C"]);
    }
  });

  it("creates children with no settings row when the parent has none", async () => {
    await insertSession({ id: `'${BARE_PARENT}'`, title: "'Bare weekly'" });
    const res = await db.query<{ created_session_id: string }>(
      "select * from public.create_session_series($1, array[$2::timestamptz])",
      [BARE_PARENT, START_A],
    );
    expect(res.rows).toHaveLength(1);
    expect(await settingsOf(res.rows[0].created_session_id)).toHaveLength(0);
  });

  it("replay writes nothing twice", async () => {
    const before = await db.query<{ n: number }>(
      "select count(*)::int as n from public.session_lineup_settings",
    );
    const res = await db.query<{ created_session_id: string }>(
      "select * from public.create_session_series($1, array[$2::timestamptz, $3::timestamptz])",
      [PARENT, START_A, START_B],
    );
    expect(res.rows).toHaveLength(0);
    const after = await db.query<{ n: number }>(
      "select count(*)::int as n from public.session_lineup_settings",
    );
    expect(after.rows[0].n).toBe(before.rows[0].n);
  });
});

describe("advance_free_recurring_sessions: the next week copies the latest edited sheet", () => {
  it("copies settings from the most recent occurrence that has them", async () => {
    await insertSession({
      id: `'${ROLL_ROOT}'`,
      title: "'RSX weekly'",
      recurrence_rule: "'FREQ=WEEKLY'",
      host_id: `'${ROLL_HOST}'`,
    });
    await insertSession({
      id: `'${ROLL_CHILD}'`,
      title: "'RSX weekly'",
      recurrence_rule: "'FREQ=WEEKLY'",
      host_id: `'${ROLL_HOST}'`,
      parent_session_id: `'${ROLL_ROOT}'`,
      series_index: "1",
      start_at: "now() - interval '1 day'",
      end_at: "now() - interval '1 day' + interval '2 hours'",
    });
    // The root has its original names; the latest child carries the host's renamed teams.
    await db.exec(`
      insert into public.session_lineup_settings (session_id, enabled, team_count, formation, position_limits, teams, updated_by)
      values
        ('${ROLL_ROOT}', true, 2, '1-2-1', '{"GK":1,"DF":1,"LW":1,"RW":1,"ST":1,"SUB":4}',
          '[{"index":0,"name":"Old Green","color":"green"},{"index":1,"name":"Old Gold","color":"gold"}]', '${HOST}'),
        ('${ROLL_CHILD}', true, 3, '1-2-1', '{"GK":1,"DF":1,"LW":1,"RW":1,"ST":1,"SUB":4}',
          '[{"index":0,"name":"Fighters","color":"green"},{"index":1,"name":"Rockets","color":"gold"},{"index":2,"name":"Sparks","color":"white"}]', '${HOST}')
    `);
    const created = await db.query<{ advance_free_recurring_sessions: number }>(
      "select public.advance_free_recurring_sessions(40)",
    );
    expect(created.rows[0].advance_free_recurring_sessions).toBe(1);

    const next = await db.query<{ id: string }>(
      "select id from public.sessions where parent_session_id = $1 and id <> $2",
      [ROLL_ROOT, ROLL_CHILD],
    );
    expect(next.rows).toHaveLength(1);
    const settings = await settingsOf(next.rows[0].id);
    expect(settings).toHaveLength(1);
    expect(settings[0]).toMatchObject({ enabled: true, team_count: 3 });
    const teams = settings[0].teams as Array<{ name: string }>;
    expect(teams.map((t) => t.name)).toEqual(["Fighters", "Rockets", "Sparks"]);

    // The host auto-joins the new occurrence but no spot is fabricated for him.
    const spots = await db.query<{ n: number }>(
      "select count(*)::int as n from public.session_participants where session_id = $1",
      [next.rows[0].id],
    );
    expect(spots.rows[0].n).toBe(1);
  });
});
