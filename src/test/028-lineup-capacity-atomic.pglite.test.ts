// @vitest-environment node
// 028 R028-49: the bench/team/formation change writes the booking capacity in the
// same transaction as the lineup settings.
//
// The complete 0900 -> 1100 migration bodies run against a synthetic PGlite
// schema (with only deployment-time PostgREST notifications removed).
// Inter-connection behavior is separately modeled against disposable PostgreSQL;
// that protocol test does not invoke the full join_session RPC.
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
const INVARIANT = migration("20261104110000_session_lineup_capacity_invariant.sql");
const pgliteMigration = (sql: string) =>
  sql.replace(/^\s*NOTIFY\s+pgrst,\s*'reload schema';\s*$/gm, "");

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const HOST = id(1);
const P1 = id(2);
const P2 = id(3);
const STRANGER = id(4);
const SESSION = id(101);
const ENDED = id(102);
const FUTSAL = id(200);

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
  opts: { teams?: number; limits?: string; formation?: string; format?: string } = {},
): Promise<CallResult> {
  const teams = opts.teams ?? 2;
  const format = opts.format ?? "5v5";
  const formation = opts.formation ?? "1-2-1";
  const starters = format === "4v4" ? 4 : 5;
  const bench = Math.max(0, Math.floor(capacity / teams) - starters);
  const limits =
    opts.limits ??
    (format === "4v4"
      ? `{"GK":"1","ALA":"1","ALA2":"1","PIVO":"1","SUB":"${bench}"}`
      : `{"GK":"1","FIXO":"1","ALA":"1","ALA2":"1","PIVO":"1","SUB":"${bench}"}`);
  try {
    // The RPC derives the canonical formation from the persisted session
    // format, so keep this fixture input aligned with the selected formation.
    await db.exec(
      `UPDATE public.sessions SET play_format = '${format}' WHERE id = '${sessionId}';`,
    );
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
      sport_id uuid,
      play_format text,
      visibility public.session_visibility NOT NULL DEFAULT 'public'
    );
    CREATE TABLE public.sports (id uuid PRIMARY KEY, name text NOT NULL);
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
    -- UPDATE predicates read row keys in PostgreSQL, so authenticated also
    -- needs the narrow SELECT grant for this direct-write fixture.
    GRANT SELECT, UPDATE ON public.sessions TO authenticated;
  `);
  await db.exec(functionDef(LINEUP, "session_lineup_player_active"));
  await db.exec(functionDef(LINEUP, "host_set_lineup_settings"));
  await db.exec(pgliteMigration(CAPACITY));
  await db.exec(pgliteMigration(INVARIANT));
}, 60_000);

afterAll(async () => {
  await db?.close();
});

beforeEach(async () => {
  await db.exec(`
    TRUNCATE public.session_lineup_spots, public.session_lineup_settings, public.session_participants, public.user_roles;
    DELETE FROM public.sessions;
    DELETE FROM public.sports;
    INSERT INTO public.sports (id, name) VALUES ('${FUTSAL}', 'Futsal');
    INSERT INTO public.sessions (id, host_id, title, status, end_at, capacity, sport_id, play_format)
    VALUES
      ('${SESSION}', '${HOST}', 'Wednesday game', 'scheduled', now() + interval '1 day', 10, '${FUTSAL}', '5v5'),
      ('${ENDED}', '${HOST}', 'Old game', 'completed', now() - interval '1 day', 10, '${FUTSAL}', '5v5');
    INSERT INTO public.user_roles (user_id, role) VALUES ('${HOST}', 'user');
  `);
});

describe("host_set_lineup_settings_with_capacity", () => {
  it("retains public RPC grants and revokes the renamed implementation", async () => {
    const {
      rows: [privileges],
    } = await db.query<{
      legacy_public: boolean;
      internal_legacy: boolean;
      capacity_atomic: boolean;
    }>(`
      SELECT
        has_function_privilege(
          'authenticated',
          'public.host_set_lineup_settings(uuid,boolean,integer,text,jsonb,jsonb)',
          'EXECUTE'
        ) AS legacy_public,
        has_function_privilege(
          'authenticated',
          'public.host_set_lineup_settings_pre_capacity(uuid,boolean,integer,text,jsonb,jsonb)',
          'EXECUTE'
        ) AS internal_legacy,
        has_function_privilege(
          'authenticated',
          'public.host_set_lineup_settings_with_capacity(uuid,boolean,integer,text,jsonb,jsonb,integer)',
          'EXECUTE'
        ) AS capacity_atomic
    `);
    expect(privileges).toEqual({
      legacy_public: true,
      internal_legacy: false,
      capacity_atomic: true,
    });
  });

  it("writes a canonical capacity and lineup settings together", async () => {
    await seedParticipants([
      { user: P1, status: "joined" },
      { user: P2, status: "attended" },
    ]);
    const res = await setCapacity(HOST, SESSION, 12);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.result.capacity).toBe(12);
    expect(res.result.occupied).toBe(2);
    expect(await capacityOf(SESSION)).toBe(12);
    expect(await settingsOf(SESSION)).toMatchObject({ team_count: 2, formation: "1-2-1" });
  });

  it("refuses a client capacity that disagrees with the canonical bench formula", async () => {
    const mismatch = await setCapacity(HOST, SESSION, 13);
    expect(mismatch.ok).toBe(false);
    if (!mismatch.ok) expect(mismatch.error).toContain("CAPACITY_MANAGED_BY_LINEUP");
    expect(await capacityOf(SESSION)).toBe(10);
    expect(await settingsOf(SESSION)).toBeNull();
  });

  it("refuses a capacity below joined plus attended and writes nothing", async () => {
    await seedParticipants(
      Array.from({ length: 11 }, (_, index) => ({ user: id(300 + index), status: "joined" })),
    );
    const res = await setCapacity(HOST, SESSION, 10, { limits: '{"GK":"1","FIXO":"1","ALA":"1","ALA2":"1","PIVO":"1","SUB":"0"}' });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toContain("CAPACITY_BELOW_OCCUPIED");
    expect(await capacityOf(SESSION)).toBe(10);
    expect(await settingsOf(SESSION)).toBeNull();
  });

  it("allows the canonical capacity equal to seated players", async () => {
    await seedParticipants(
      Array.from({ length: 8 }, (_, index) => ({ user: id(400 + index), status: "joined" })),
    );
    const res = await setCapacity(HOST, SESSION, 8, {
      format: "4v4",
      formation: "2-1",
      limits: '{"GK":"1","ALA":"1","ALA2":"1","PIVO":"1","SUB":"0"}',
    });
    expect(res.ok, JSON.stringify(res)).toBe(true);
    expect(await capacityOf(SESSION)).toBe(8);
  });

  it("does not count waitlisted, left or kicked players as seated", async () => {
    await seedParticipants([
      { user: P1, status: "waitlist" },
      { user: P2, status: "left" },
      { user: STRANGER, status: "kicked" },
    ]);
    const res = await setCapacity(HOST, SESSION, 10, { limits: '{"GK":"1","FIXO":"1","ALA":"1","ALA2":"1","PIVO":"1","SUB":"0"}' });
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.result.occupied).toBe(0);
    expect(await capacityOf(SESSION)).toBe(10);
  });

  it("rolls settings back when validation refuses and preserves the prior capacity", async () => {
    await seedParticipants([{ user: P1, status: "joined" }]);
    const res = await setCapacity(HOST, SESSION, 12, { teams: 1 });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toContain("INVALID_TEAM_COUNT");
    expect(await capacityOf(SESSION)).toBe(10);
    expect(await settingsOf(SESSION)).toBeNull();
  });

  it("refuses a non-host and an ended session", async () => {
    const stranger = await setCapacity(STRANGER, SESSION, 12);
    expect(stranger.ok).toBe(false);
    if (!stranger.ok) expect(stranger.error).toContain("NOT_HOST");
    const ended = await setCapacity(HOST, ENDED, 12);
    expect(ended.ok).toBe(false);
    if (!ended.ok) expect(ended.error).toContain("SESSION_ENDED");
    expect(await capacityOf(SESSION)).toBe(10);
    expect(await capacityOf(ENDED)).toBe(10);
  });

  it("refuses capacities outside 2..200, including more than 200", async () => {
    for (const value of [1, 201]) {
      const res = await setCapacity(HOST, SESSION, value);
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.error).toContain("INVALID_CAPACITY");
    }
    expect(await capacityOf(SESSION)).toBe(10);
  });

  it("rejects a JSON null SUB limit before deriving or writing capacity", async () => {
    const res = await setCapacity(HOST, SESSION, 10, {
      limits: '{"GK":"1","FIXO":"1","ALA":"1","ALA2":"1","PIVO":"1","SUB":null}',
    });

    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toContain("INVALID_LIMITS");
    expect(await capacityOf(SESSION)).toBe(10);
    expect(await settingsOf(SESSION)).toBeNull();
  });

  it("the legacy RPC derives capacity when an enabled canonical shape changes", async () => {
    const limits = '{"GK":"1","FIXO":"1","ALA":"1","ALA2":"1","PIVO":"1","SUB":"2"}';
    await as(HOST, `SELECT public.host_set_lineup_settings('${SESSION}', true, 2, '1-2-1', '${limits}'::jsonb, '[]'::jsonb);`);
    expect(await capacityOf(SESSION)).toBe(14);
    expect(await settingsOf(SESSION)).toMatchObject({ team_count: 2, formation: "1-2-1" });
  });

  it("preserves a legacy noncanonical shape and mismatched capacity for name-only saves", async () => {
    const legacyLimits = '{"GK":"1","LEGACY":"1","SUB":"1"}';
    // Seed a legacy mismatch that could exist before the invariant trigger was
    // introduced; the host's name-only RPC must preserve it without rewriting
    // capacity. The direct capacity guard stays enabled for every assertion.
    await db.exec(`
      INSERT INTO public.session_lineup_settings(session_id, enabled, team_count, formation, position_limits, teams)
      VALUES ('${SESSION}', true, 2, '1-2-1', '${legacyLimits}'::jsonb, '[]'::jsonb);
      ALTER TABLE public.sessions DISABLE TRIGGER sessions_lineup_capacity_guard;
      UPDATE public.sessions SET capacity = 18 WHERE id = '${SESSION}';
      ALTER TABLE public.sessions ENABLE TRIGGER sessions_lineup_capacity_guard;
    `);
    await as(HOST, `SELECT public.host_set_lineup_settings('${SESSION}', true, 2, '1-2-1', '${legacyLimits}'::jsonb, '[{"index":0,"name":"Green","color":"green"}]'::jsonb);`);
    expect(await capacityOf(SESSION)).toBe(18);
    expect(await settingsOf(SESSION)).toMatchObject({ team_count: 2, formation: "1-2-1" });
  });

  it("rejects a changed legacy position map that is not canonical", async () => {
    const legacyLimits = '{"GK":"1","LEGACY":"1","SUB":"1"}';
    await db.exec(`INSERT INTO public.session_lineup_settings(session_id, enabled, team_count, formation, position_limits)
      VALUES ('${SESSION}', true, 2, '1-2-1', '${legacyLimits}'::jsonb);`);
    let error = "";
    try {
      await as(HOST, `SELECT public.host_set_lineup_settings('${SESSION}', true, 3, '1-2-1', '${legacyLimits}'::jsonb, '[]'::jsonb);`);
    } catch (caught) {
      error = String((caught as Error).message);
    }
    expect(error).toContain("INVALID_LIMITS");
    expect(await capacityOf(SESSION)).toBe(10);
  });

  it("rejects a direct authenticated capacity update that bypasses an enabled lineup", async () => {
    await setCapacity(HOST, SESSION, 12);
    let error = "";
    try {
      await as(HOST, `UPDATE public.sessions SET capacity = 14 WHERE id = '${SESSION}';`);
    } catch (caught) {
      error = String((caught as Error).message);
    }
    expect(error).toContain("CAPACITY_MANAGED_BY_LINEUP");
    expect(await capacityOf(SESSION)).toBe(12);
    await as(HOST, `UPDATE public.sessions SET title = 'Unrelated update' WHERE id = '${SESSION}';`);
    expect(await capacityOf(SESSION)).toBe(12);
  });

  it("allows direct capacity edits for disabled and no-lineup sessions", async () => {
    await db.exec(`INSERT INTO public.session_lineup_settings(session_id, enabled, team_count, formation, position_limits)
      VALUES ('${SESSION}', false, 2, '1-2-1', '{"legacy":1}'::jsonb);`);
    await as(HOST, `UPDATE public.sessions SET capacity = 16 WHERE id = '${SESSION}';`);
    await as(HOST, `UPDATE public.sessions SET capacity = 18 WHERE id = '${ENDED}';`);
    expect(await capacityOf(SESSION)).toBe(16);
    expect(await capacityOf(ENDED)).toBe(18);
  });

  it("rejects direct capacities outside 2..200 for absent and disabled lineup rows", async () => {
    for (const value of [1, 201]) {
      let error = "";
      try {
        await as(HOST, `UPDATE public.sessions SET capacity = ${value} WHERE id = '${SESSION}';`);
      } catch (caught) {
        error = String((caught as Error).message);
      }
      expect(error).toContain("INVALID_CAPACITY");
      expect(await capacityOf(SESSION)).toBe(10);
    }

    await db.exec(`INSERT INTO public.session_lineup_settings(session_id, enabled, team_count, formation, position_limits)
      VALUES ('${SESSION}', false, 2, '1-2-1', '{"legacy":1}'::jsonb);`);
    for (const value of [1, 201]) {
      let error = "";
      try {
        await as(HOST, `UPDATE public.sessions SET capacity = ${value} WHERE id = '${SESSION}';`);
      } catch (caught) {
        error = String((caught as Error).message);
      }
      expect(error).toContain("INVALID_CAPACITY");
      expect(await capacityOf(SESSION)).toBe(10);
    }
  });

  it("protects joined and attended seats for absent and disabled lineup rows", async () => {
    await seedParticipants([
      { user: P1, status: "joined" },
      { user: P2, status: "attended" },
      { user: STRANGER, status: "joined" },
    ]);

    let error = "";
    try {
      await as(HOST, `UPDATE public.sessions SET capacity = 2 WHERE id = '${SESSION}';`);
    } catch (caught) {
      error = String((caught as Error).message);
    }
    expect(error).toContain("CAPACITY_BELOW_OCCUPIED");
    expect(await capacityOf(SESSION)).toBe(10);

    await db.exec(`INSERT INTO public.session_lineup_settings(session_id, enabled, team_count, formation, position_limits)
      VALUES ('${SESSION}', false, 2, '1-2-1', '{"legacy":1}'::jsonb);`);
    error = "";
    try {
      await as(HOST, `UPDATE public.sessions SET capacity = 2 WHERE id = '${SESSION}';`);
    } catch (caught) {
      error = String((caught as Error).message);
    }
    expect(error).toContain("CAPACITY_BELOW_OCCUPIED");
    expect(await capacityOf(SESSION)).toBe(10);
    expect(await db.query<{ status: string }>(`SELECT status::text AS status FROM public.session_participants WHERE session_id = '${SESSION}' ORDER BY user_id`)).toMatchObject({ rows: expect.arrayContaining([{ status: "joined" }, { status: "attended" }]) });

    await as(HOST, `UPDATE public.sessions SET capacity = 3 WHERE id = '${SESSION}';`);
    expect(await capacityOf(SESSION)).toBe(3);
  });
});
