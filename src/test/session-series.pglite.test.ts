/**
 * 022 T231 / spec 007 FR-014 — the series RPC, executed against PGlite.
 *
 * What is REAL here:
 *  - the shipped `create_session_series` body, read straight out of
 *    supabase/migrations/20261028120000_session_series.sql;
 *  - the real uniqueness the migration adds, `(parent_session_id, start_at)`;
 *  - the real `participant_status` enum for the host seat.
 *
 * What is STUBBED (stated so the evidence class stays honest):
 *  - a minimal copy of the sessions columns, not the full live table; the slug
 *    insert trigger and RLS are not installed here.
 *  - `auth.uid()` is a test shim reading `request.jwt.claim.sub`.
 *
 * Evidence class: LOCAL_TESTED (PGlite). Not LIVE_DB_PROVEN.
 */
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";

const root = join(__dirname, "..", "..");
const SERIES_MIGRATION = "supabase/migrations/20261028120000_session_series.sql";
const seriesSql = readFileSync(join(root, SERIES_MIGRATION), "utf8");

const PARENT = "11111111-1111-4111-8111-111111111111";
const HOST = "22222222-2222-4222-8222-222222222222";
const STRANGER = "33333333-3333-4333-8333-333333333333";

let db: PGlite;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    DO $$ BEGIN CREATE ROLE anon NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
    DO $$ BEGIN CREATE ROLE authenticated NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
    DO $$ BEGIN CREATE ROLE service_role NOLOGIN BYPASSRLS; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

    CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
      SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;

    CREATE TYPE public.participant_status AS ENUM ('joined','waitlist','left','kicked','attended');

    CREATE TABLE public.sessions (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      title text NOT NULL,
      description text,
      sport_id uuid,
      club_id uuid,
      start_at timestamptz NOT NULL,
      end_at timestamptz,
      venue_name text,
      venue_address text,
      venue_type text,
      lat double precision,
      lng double precision,
      capacity integer,
      fee_cents integer,
      currency text,
      visibility text,
      access text,
      min_skill text,
      recurrence_rule text,
      game_template text,
      min_games_per_team integer,
      include_host boolean DEFAULT true,
      gender text,
      play_format text,
      photographer boolean,
      payment_qr_url text,
      payment_qr_verified boolean,
      sport_settings jsonb,
      host_id uuid NOT NULL,
      parent_session_id uuid REFERENCES public.sessions(id) ON DELETE CASCADE,
      series_index smallint
    );

    CREATE TABLE public.session_participants (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      session_id uuid NOT NULL REFERENCES public.sessions(id) ON DELETE CASCADE,
      user_id uuid NOT NULL,
      status public.participant_status NOT NULL DEFAULT 'joined',
      joined_at timestamptz NOT NULL DEFAULT now(),
      UNIQUE (session_id, user_id)
    );
  `);
  await db.exec(seriesSql);
});

beforeEach(async () => {
  await db.exec(`DELETE FROM public.session_participants; DELETE FROM public.sessions;`);
  await db.query(
    `INSERT INTO public.sessions (
       id, title, start_at, end_at, venue_name, capacity, fee_cents, currency,
       visibility, access, include_host, host_id, recurrence_rule, sport_settings
     ) VALUES ($1,'Friday football','2026-11-06T12:00:00Z','2026-11-06T14:00:00Z',
               'Arena KL', 14, 1500, 'MYR', 'public', 'open', true, $2,
               'FREQ=WEEKLY', '{}'::jsonb)`,
    [PARENT, HOST],
  );
  await db.query(
    `INSERT INTO public.session_participants (session_id, user_id, status)
     VALUES ($1, $2, 'joined')`,
    [PARENT, HOST],
  );
  await db.query(`SELECT set_config('request.jwt.claim.sub', $1, false)`, [HOST]);
});

async function createSeries(starts: string[], actor = HOST) {
  await db.query(`SELECT set_config('request.jwt.claim.sub', $1, false)`, [actor]);
  const res = await db.query<{ created_session_id: string; created_series_index: number }>(
    `SELECT created_session_id, created_series_index FROM public.create_session_series($1, $2::timestamptz[])`,
    [PARENT, starts],
  );
  return res.rows;
}

const WEEKLY = ["2026-11-13T12:00:00.000Z", "2026-11-20T12:00:00.000Z", "2026-11-27T12:00:00.000Z"];

describe("create_session_series", () => {
  it("inserts one session per additional occurrence, in order", async () => {
    const rows = await createSeries(WEEKLY);

    expect(rows.map((r) => r.created_series_index)).toEqual([1, 2, 3]);

    const children = await db.query<{
      start_at: Date;
      end_at: Date;
      parent_session_id: string;
      series_index: number;
      title: string;
    }>(
      `SELECT start_at, end_at, parent_session_id, series_index, title
         FROM public.sessions WHERE parent_session_id = $1 ORDER BY series_index`,
      [PARENT],
    );

    expect(children.rows).toHaveLength(3);
    expect(children.rows[0].title).toBe("Friday football");
    expect(children.rows[0].parent_session_id).toBe(PARENT);
    expect(new Date(children.rows[0].start_at).toISOString()).toBe(WEEKLY[0]);
    // Two-hour duration is preserved on every occurrence.
    expect(new Date(children.rows[2].end_at).toISOString()).toBe("2026-11-27T14:00:00.000Z");
  });

  it("seats the host in every occurrence", async () => {
    await createSeries(WEEKLY);

    const seats = await db.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM public.session_participants
        WHERE user_id = $1 AND status = 'joined'`,
      [HOST],
    );
    // One for the parent, three for the children.
    expect(seats.rows[0].n).toBe(4);
  });

  it("does not seat the host when include_host is false", async () => {
    await db.query(`UPDATE public.sessions SET include_host = false WHERE id = $1`, [PARENT]);
    await createSeries(WEEKLY);

    const seats = await db.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM public.session_participants WHERE user_id = $1`,
      [HOST],
    );
    expect(seats.rows[0].n).toBe(1); // the parent's pre-existing row only
  });

  it("is idempotent — a retry inserts nothing", async () => {
    await createSeries(WEEKLY);
    const second = await createSeries(WEEKLY);

    expect(second).toHaveLength(0);
    const count = await db.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM public.sessions WHERE parent_session_id = $1`,
      [PARENT],
    );
    expect(count.rows[0].n).toBe(3);
  });

  it("refuses a caller who is not the host", async () => {
    await expect(createSeries(WEEKLY, STRANGER)).rejects.toThrow(/NOT_SESSION_HOST/);
  });

  it("refuses an empty or oversized series", async () => {
    await expect(createSeries([])).rejects.toThrow(/SESSION_SERIES_INVALID/);
    const tooMany = Array.from(
      { length: 52 },
      (_, i) => `2027-01-${String((i % 28) + 1).padStart(2, "0")}T12:00:00Z`,
    );
    await expect(createSeries(tooMany)).rejects.toThrow(/SESSION_SERIES_INVALID/);
  });

  it("is definer-only and never granted to anon", () => {
    expect(seriesSql).toContain("SECURITY DEFINER");
    expect(seriesSql).toContain("SET search_path = ''");
    expect(seriesSql).toMatch(
      /REVOKE ALL ON FUNCTION public\.create_session_series[\s\S]*FROM PUBLIC, anon/,
    );
    expect(seriesSql).not.toMatch(/GRANT EXECUTE[\s\S]*TO anon/);
    expect(seriesSql).toContain("CREATE UNIQUE INDEX IF NOT EXISTS sessions_series_unique");
  });
});
