// @vitest-environment node
// 028 R028-49: the bench/team/formation change writes the booking capacity in the
// same transaction as the lineup settings.
//
// The shipped host_set_lineup_settings body (20261026130000) and the new wrapper
// (20261104090000) run unmodified. PGlite is single-connection: the occupied-seat
// refusal, the "equal to occupied is allowed" boundary and the rollback when the
// settings half refuses are proven here; an inter-connection race is recorded as
// it.todo because it needs a disposable multi-connection Postgres.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";

const MIGRATIONS = new URL("../../supabase/migrations/", import.meta.url);
const migration = (file: string) => readFileSync(new URL(file, MIGRATIONS), "utf8");

/** Pulls one CREATE OR REPLACE FUNCTION ... $$; block out of a migration verbatim. */
function functionDef(sql: string, name: string): string {
  const start = sql.indexOf(`CREATE OR REPLACE FUNCTION public.${name}(`);
  if (start < 0) throw new Error(`function ${name} not found`);
  const end = sql.indexOf("\n$$;", start);
  if (end < 0) throw new Error(`function ${name} has no terminator`);
  return sql.slice(start, end + 4);
}

const LINEUP = migration("20261026130000_session_lineup.sql");
const CAPACITY = migration("20261104090000_session_lineup_capacity_atomic.sql");

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const HOST = id(1);
const P1 = id(2);
const P2 = id(3);
const STRANGER = id(4);
const SESSION = id(101);
const ENDED = id(102);

let db: PGlite;

async function as<T extends Record<string, unknown> = Record<string, unknown>>(
  uid: string,
  sql: string,
) {
  await db.exec(`SELECT set_config('test.uid', '${uid}', false);`);
  await db.exec("SET ROLE authenticated;");
  try {
    return (await db.query<T>(sql)).rows;
  } finally {
    await db.exec("RESET ROLE;");
  }
}

type CallResult = { ok: true; result: any } | { ok: false; error: string };

async function setCapacity(
  uid: string,
  sessionId: string,
  capacity: number,
  opts: { teams?: number; limits?: string; formation?: string } = {},
): Promise<CallResult> {
  const teams = opts.teams ?? 2;
  const limits = opts.limits ?? '{"GK":"1","DEF":"1","SUB":"2"}';
  const formation = opts.formation ?? "5-a-side";
  try {
    const rows = await as(
      uid,
      `SELECT public.host_set_lineup_settings_with_capacity(
         '${sessionId}'::uuid, true, ${teams}, '${formation}', '${limits}'::jsonb, '[]'::jsonb, ${capacity}
       ) AS result;`,
    );
    return { ok: true, result: rows[0].result };
  } catch (error) {
    return { ok: false, error: String((error as Error).message) };
  }
}

const capacityOf = async (sessionId: string) =>
  (
    await db.query<{ capacity: number }>(
      `SELECT capacity FROM public.sessions WHERE id = '${sessionId}';`,
    )
  ).rows[0].capacity;
const settingsOf = async (sessionId: string) =>
  (
    await db.query<{ team_count: number; formation: string }>(
      `SELECT team_count, formation FROM public.session_lineup_settings WHERE session_id = '${sessionId}';`,
    )
  ).rows[0] ?? null;

async function seedParticipants(rows: Array<{ user: string; status: string }>): Promise<void> {
  await db.exec(`DELETE FROM public.session_participants WHERE session_id = '${SESSION}';`);
  for (const row of rows) {
    await db.exec(
      `INSERT INTO public.session_participants (session_id, user_id, status)
       VALUES ('${SESSION}', '${row.user}', '${row.status}'::public.participant_status);`,
    );
  }
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE
      AS $$ SELECT nullif(current_setting('test.uid', true), '')::uuid $$;
    GRANT USAGE ON SCHEMA auth TO authenticated;
    GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA auth TO authenticated;

    CREATE TYPE public.app_role AS ENUM ('admin', 'moderator', 'user');
    CREATE TYPE public.participant_status AS ENUM ('joined', 'waitlist', 'left', 'kicked', 'attended');
    CREATE TYPE public.session_status AS ENUM ('scheduled', 'live', 'completed', 'cancelled');
    CREATE TYPE public.session_visibility AS ENUM ('public', 'private', 'club', 'unlisted');

    CREATE TABLE public.sessions (
      id uuid PRIMARY KEY,
      host_id uuid NOT NULL,
      title text NOT NULL,
      status public.session_status NOT NULL DEFAULT 'scheduled',
      end_at timestamptz,
      capacity integer NOT NULL,
      visibility public.session_visibility NOT NULL DEFAULT 'public'
    );
    CREATE TABLE public.session_participants (
      session_id uuid NOT NULL REFERENCES public.sessions(id) ON DELETE CASCADE,
      user_id uuid NOT NULL,
      status public.participant_status NOT NULL,
      joined_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (session_id, user_id)
    );
    CREATE TABLE public.user_roles (user_id uuid NOT NULL, role public.app_role NOT NULL);

    CREATE TABLE public.session_lineup_settings (
      session_id uuid PRIMARY KEY REFERENCES public.sessions(id) ON DELETE CASCADE,
      enabled boolean NOT NULL DEFAULT true,
      team_count integer NOT NULL DEFAULT 2,
      formation text NOT NULL,
      position_limits jsonb NOT NULL DEFAULT '{}'::jsonb,
      teams jsonb NOT NULL DEFAULT '[]'::jsonb,
      updated_at timestamptz NOT NULL DEFAULT now(),
      updated_by uuid
    );
    CREATE TABLE public.session_lineup_spots (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      session_id uuid NOT NULL REFERENCES public.sessions(id) ON DELETE CASCADE,
      user_id uuid NOT NULL,
      team_index integer NOT NULL,
      slot_key text NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now(),
      moved_by uuid,
      UNIQUE (session_id, user_id)
    );

    CREATE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
    RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
      SELECT EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = _user_id AND r.role = _role)
    $$;
  `);
  await db.exec(functionDef(LINEUP, "session_lineup_player_active"));
  await db.exec(functionDef(LINEUP, "host_set_lineup_settings"));
  await db.exec(functionDef(CAPACITY, "host_set_lineup_settings_with_capacity"));
  await db.exec(`
    GRANT EXECUTE ON FUNCTION public.host_set_lineup_settings(uuid, boolean, integer, text, jsonb, jsonb) TO authenticated;
    GRANT EXECUTE ON FUNCTION public.host_set_lineup_settings_with_capacity(uuid, boolean, integer, text, jsonb, jsonb, integer) TO authenticated;
  `);
}, 60_000);

afterAll(async () => {
  await db?.close();
});

beforeEach(async () => {
  await db.exec(`
    TRUNCATE public.session_lineup_spots, public.session_lineup_settings, public.session_participants, public.user_roles;
    DELETE FROM public.sessions;
    INSERT INTO public.sessions (id, host_id, title, status, end_at, capacity)
    VALUES
      ('${SESSION}', '${HOST}', 'Wednesday game', 'scheduled', now() + interval '1 day', 10),
      ('${ENDED}', '${HOST}', 'Old game', 'completed', now() - interval '1 day', 10);
    INSERT INTO public.user_roles (user_id, role) VALUES ('${HOST}', 'user');
  `);
});

describe("host_set_lineup_settings_with_capacity", () => {
  it("writes the capacity and the lineup settings together", async () => {
    await seedParticipants([
      { user: P1, status: "joined" },
      { user: P2, status: "attended" },
    ]);

    const res = await setCapacity(HOST, SESSION, 12);

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.result.capacity).toBe(12);
    expect(res.result.occupied).toBe(2);
    expect(res.result.team_count).toBe(2);
    expect(await capacityOf(SESSION)).toBe(12);
    expect(await settingsOf(SESSION)).toMatchObject({ team_count: 2, formation: "5-a-side" });
  });

  it("refuses a capacity below the seated players and writes nothing", async () => {
    await seedParticipants([
      { user: P1, status: "joined" },
      { user: P2, status: "attended" },
    ]);

    const res = await setCapacity(HOST, SESSION, 1);

    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.error).toContain("CAPACITY_BELOW_OCCUPIED");
    expect(await capacityOf(SESSION)).toBe(10);
    expect(await settingsOf(SESSION)).toBeNull();
  });

  it("allows a capacity equal to the seated players", async () => {
    await seedParticipants([
      { user: P1, status: "joined" },
      { user: P2, status: "joined" },
    ]);

    const res = await setCapacity(HOST, SESSION, 2);

    expect(res.ok).toBe(true);
    expect(await capacityOf(SESSION)).toBe(2);
  });

  it("does not count waitlisted, left or kicked players as seated", async () => {
    await seedParticipants([
      { user: P1, status: "waitlist" },
      { user: P2, status: "left" },
      { user: STRANGER, status: "kicked" },
    ]);

    const res = await setCapacity(HOST, SESSION, 1);

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.result.occupied).toBe(0);
    expect(await capacityOf(SESSION)).toBe(1);
  });

  it("rolls the capacity back when the settings half refuses", async () => {
    await seedParticipants([{ user: P1, status: "joined" }]);

    // team_count 1 is refused by the shipped settings RPC.
    const res = await setCapacity(HOST, SESSION, 20, { teams: 1 });

    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.error).toContain("INVALID_TEAM_COUNT");
    expect(await capacityOf(SESSION)).toBe(10);
    expect(await settingsOf(SESSION)).toBeNull();
  });

  it("refuses a non-host and an ended session", async () => {
    const stranger = await setCapacity(STRANGER, SESSION, 12);
    expect(stranger.ok).toBe(false);
    if (!stranger.ok) expect(stranger.error).toContain("NOT_HOST");
    expect(await capacityOf(SESSION)).toBe(10);

    const ended = await setCapacity(HOST, ENDED, 12);
    expect(ended.ok).toBe(false);
    if (!ended.ok) expect(ended.error).toContain("SESSION_ENDED");
    expect(await capacityOf(ENDED)).toBe(10);
  });

  it("refuses a capacity outside 1..999", async () => {
    for (const value of [0, 1000]) {
      const res = await setCapacity(HOST, SESSION, value);
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.error).toContain("INVALID_CAPACITY");
    }
    expect(await capacityOf(SESSION)).toBe(10);
  });

  it.todo(
    "BLOCKED: a concurrent join and a capacity reduction serialize on the sessions FOR UPDATE lock (needs a disposable multi-connection Postgres)",
  );
});
