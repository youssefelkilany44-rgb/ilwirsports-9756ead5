// @vitest-environment node
// PGlite is a single connection. Lock-failure injection is not a concurrency proof.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const HOST = id(1), OTHER = id(2), THIRD = id(3);
const migration = "supabase/migrations/20261101114000_free_host_session_cap.sql";
let db: PGlite;

function extractFunction(path: string, name: string, delimiter: string): string {
  const source = readFileSync(path, "utf8");
  const start = source.indexOf(`CREATE OR REPLACE FUNCTION public.${name}(`);
  const end = source.indexOf(delimiter, start);
  if (start < 0 || end < 0) throw new Error(`Missing source function ${name}`);
  return source.slice(start, end + delimiter.length);
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
    CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
      SELECT nullif(current_setting('test.uid', true), '')::uuid $$;
    CREATE TYPE public.membership_tier AS ENUM ('free','plus','pro','elite');
    CREATE TYPE public.membership_status AS ENUM ('active','past_due','cancelled','expired');
    CREATE TYPE public.session_visibility AS ENUM ('public','private','club','unlisted');
    CREATE TYPE public.session_status AS ENUM ('scheduled','live','completed','cancelled');
    CREATE TYPE public.skill_level AS ENUM ('beginner','intermediate','advanced');
    CREATE TYPE public.participant_status AS ENUM ('joined','waitlist','left','kicked','attended');
    CREATE TABLE public.memberships (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL,
      tier public.membership_tier NOT NULL, status public.membership_status NOT NULL,
      period_end timestamptz, UNIQUE(user_id,tier)
    );
    CREATE TABLE public.sessions (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), host_id uuid NOT NULL, title text NOT NULL,
      description text, sport_id uuid, club_id uuid, start_at timestamptz NOT NULL, end_at timestamptz,
      venue_name text, venue_address text, venue_type text, lat double precision, lng double precision,
      capacity integer NOT NULL DEFAULT 10, fee_cents integer NOT NULL DEFAULT 0, currency text DEFAULT 'MYR',
      visibility public.session_visibility DEFAULT 'public', access text DEFAULT 'open', min_skill public.skill_level,
      recurrence_rule text, game_template text, min_games_per_team integer, include_host boolean DEFAULT true,
      gender text, play_format text, photographer boolean DEFAULT false, payment_qr_url text,
      payment_qr_verified boolean DEFAULT false, sport_settings jsonb DEFAULT '{}'::jsonb,
      status public.session_status NOT NULL DEFAULT 'scheduled', parent_session_id uuid REFERENCES public.sessions(id), series_index smallint
    );
    CREATE UNIQUE INDEX sessions_series_unique ON public.sessions(parent_session_id,start_at);
    CREATE TABLE public.session_participants (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), session_id uuid NOT NULL REFERENCES public.sessions(id) ON DELETE CASCADE,
      user_id uuid NOT NULL, status public.participant_status NOT NULL, UNIQUE(session_id,user_id)
    );
    CREATE TABLE public.fixture_session_side_effect(session_id uuid NOT NULL);
    CREATE FUNCTION public.fixture_session_side_effect() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER AS $$
      BEGIN INSERT INTO public.fixture_session_side_effect VALUES (NEW.id); RETURN NEW; END $$;
    CREATE TRIGGER a_fixture_session_side_effect AFTER INSERT ON public.sessions
      FOR EACH ROW EXECUTE FUNCTION public.fixture_session_side_effect();
    ALTER TABLE public.sessions ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.memberships ENABLE ROW LEVEL SECURITY;
    CREATE POLICY host_read ON public.sessions FOR SELECT TO authenticated USING (host_id=auth.uid());
    CREATE POLICY host_insert ON public.sessions FOR INSERT TO authenticated WITH CHECK (host_id=auth.uid());
    CREATE POLICY host_update ON public.sessions FOR UPDATE TO authenticated
      USING (host_id=auth.uid()) WITH CHECK (host_id=auth.uid());
    CREATE POLICY own_memberships ON public.memberships FOR SELECT TO authenticated USING (user_id=auth.uid());
    GRANT USAGE ON SCHEMA public,auth TO anon,authenticated,service_role;
    GRANT SELECT,INSERT,UPDATE ON public.sessions TO authenticated;
    GRANT SELECT ON public.memberships TO authenticated;
    GRANT ALL ON public.sessions,public.memberships,public.session_participants TO service_role;
  `);
  await db.exec(extractFunction("supabase/migrations/20260704045941_f8d77908-3216-47ee-9217-3ecd8d4fae27.sql", "create_session_with_host_participant", "$function$;"));
  await db.exec(extractFunction("supabase/migrations/20261028120000_session_series.sql", "create_session_series", "$$;"));
  if (existsSync(migration)) await db.exec(readFileSync(migration, "utf8"));
});

beforeEach(async () => {
  await db.exec("RESET ROLE; DELETE FROM public.session_participants; DELETE FROM public.sessions; DELETE FROM public.memberships; DELETE FROM public.fixture_session_side_effect");
});
afterAll(async () => { await db?.close(); });

async function as<T extends Record<string, unknown> = Record<string, unknown>>(role: "authenticated" | "service_role", user: string | null, sql: string, params: unknown[] = []) {
  await db.query("SELECT set_config('test.uid',$1,false)", [user ?? ""]);
  await db.exec(`SET ROLE ${role}`);
  try { return (await db.query<T>(sql, params)).rows; }
  finally { await db.exec("RESET ROLE"); }
}
async function seed(host = HOST, n = 2) {
  for (let i = 0; i < n; i++) await db.query(
    "INSERT INTO public.sessions(host_id,title,start_at) VALUES ($1,$2,clock_timestamp()+interval '2 days')", [host, `seed-${i}`],
  );
  await db.exec("DELETE FROM public.fixture_session_side_effect");
}
async function count(host = HOST) {
  return (await db.query<{ n: number }>("SELECT count(*)::int AS n FROM public.sessions WHERE host_id=$1 AND status<>'cancelled' AND start_at>=clock_timestamp()", [host])).rows[0].n;
}
async function direct(host = HOST) {
  return as("authenticated", host, "INSERT INTO public.sessions(host_id,title,start_at) VALUES ($1,'direct',clock_timestamp()+interval '3 days') RETURNING id", [host]);
}
async function membership(tier: string, status: string, period: string | null, host = HOST) {
  await db.query("INSERT INTO public.memberships(user_id,tier,status,period_end) VALUES ($1,$2::public.membership_tier,$3::public.membership_status,$4::timestamptz)", [host,tier,status,period]);
}

describe.sequential("authoritative Free host session limit", () => {
  it("acquires host serialization before the session row is inserted, then validates before commit", async () => {
    const triggers = await db.query<{ definition: string }>(`
      SELECT pg_get_triggerdef(t.oid) AS definition
      FROM pg_trigger t
      WHERE t.tgrelid = 'public.sessions'::regclass AND NOT t.tgisinternal
    `);
    expect(triggers.rows.some(({ definition }) => /BEFORE INSERT OR UPDATE/i.test(definition))).toBe(true);
    expect(triggers.rows.some(({ definition }) => /AFTER INSERT OR UPDATE/i.test(definition))).toBe(true);
  });

  it("rejects the third direct authenticated future session and rolls back side effects", async () => {
    await seed();
    await expect(direct()).rejects.toThrow(/MEMBERSHIP_REQUIRED/i);
    expect(await count()).toBe(2);
    expect((await db.query("SELECT * FROM public.fixture_session_side_effect")).rows).toHaveLength(0);
  });

  it("rejects the third SECURITY DEFINER create RPC and creates no participant", async () => {
    await seed();
    await expect(as("authenticated", HOST, "SELECT public.create_session_with_host_participant(_title=>'rpc',_start_at=>clock_timestamp()+interval '1 day')"))
      .rejects.toThrow(/MEMBERSHIP_REQUIRED/i);
    expect(await count()).toBe(2);
    expect((await db.query("SELECT * FROM public.session_participants")).rows).toHaveLength(0);
    expect((await db.query("SELECT * FROM public.fixture_session_side_effect")).rows).toHaveLength(0);
  });

  it("keeps the authorized host create RPC working below the Free limit and seats the host atomically", async () => {
    await seed(HOST, 1);
    const created = await as<{ id: string }>("authenticated", HOST,
      "SELECT (public.create_session_with_host_participant(_title=>'rpc',_start_at=>clock_timestamp()+interval '1 day')).id AS id");
    expect(created).toHaveLength(1);
    expect(await count()).toBe(2);
    const participants = await db.query<{ user_id: string; status: string }>(
      "SELECT user_id,status FROM public.session_participants WHERE session_id=$1", [created[0].id],
    );
    expect(participants.rows).toEqual([{ user_id: HOST, status: "joined" }]);
  });

  it.each(["plus", "pro", "elite"])("allows unlimited active %s hosts", async (tier) => {
    await seed();
    await membership(tier,"active",null);
    await expect(direct()).resolves.toHaveLength(1);
    expect(await count()).toBe(3);
  });

  it.each(["active", "cancelled"])("honors an unexpired %s paid row and highest tier", async (status) => {
    await seed();
    await membership("free","active",null);
    await membership("elite",status,"2099-01-01T00:00:00Z");
    await expect(direct()).resolves.toHaveLength(1);
  });

  it("honors cancelled paid membership with a null period end", async () => {
    await seed(); await membership("plus","cancelled",null);
    await expect(direct()).resolves.toHaveLength(1);
  });

  it.each(["active", "cancelled"])("treats an expired %s paid row as Free", async (status) => {
    await seed(); await membership("plus",status,"2000-01-01T00:00:00Z");
    await expect(direct()).rejects.toThrow(/MEMBERSHIP_REQUIRED/i);
  });

  it("does not treat past_due or expired status as a paid tier", async () => {
    await seed(); await membership("pro","past_due",null); await membership("elite","expired",null);
    await expect(direct()).rejects.toThrow(/MEMBERSHIP_REQUIRED/i);
  });

  it("counts noncancelled future sessions, including completed, but excludes cancelled and past", async () => {
    await db.query("INSERT INTO public.sessions(host_id,title,status,start_at) VALUES ($1,'completed','completed',clock_timestamp()+interval '1 day'),($1,'cancelled','cancelled',clock_timestamp()+interval '1 day'),($1,'past','scheduled',clock_timestamp()-interval '1 day')", [HOST]);
    await expect(direct()).resolves.toHaveLength(1);
    await expect(direct()).rejects.toThrow(/MEMBERSHIP_REQUIRED/i);
    expect(await count()).toBe(2);
  });

  it("allows unrelated edits, future-to-future rescheduling, cancellation and moving out of the population", async () => {
    await seed();
    const rows = await db.query<{ id: string }>("SELECT id FROM public.sessions WHERE host_id=$1 ORDER BY title", [HOST]);
    await expect(as("authenticated",HOST,"UPDATE public.sessions SET title='edited' WHERE id=$1",[rows.rows[0].id])).resolves.toBeTruthy();
    await expect(as("authenticated",HOST,"UPDATE public.sessions SET start_at=clock_timestamp()+interval '4 days' WHERE id=$1",[rows.rows[0].id])).resolves.toBeTruthy();
    await expect(as("authenticated",HOST,"UPDATE public.sessions SET status='cancelled' WHERE id=$1",[rows.rows[1].id])).resolves.toBeTruthy();
    await expect(direct()).resolves.toHaveLength(1);
    await expect(as("authenticated",HOST,"UPDATE public.sessions SET start_at=clock_timestamp()-interval '1 day' WHERE id=$1",[rows.rows[0].id])).resolves.toBeTruthy();
  });

  it("refuses past-to-future and cancelled-to-active transitions when already full", async () => {
    await seed();
    const extra = await db.query<{ id: string }>("INSERT INTO public.sessions(host_id,title,status,start_at) VALUES ($1,'past','scheduled',clock_timestamp()-interval '1 day'),($1,'cancelled','cancelled',clock_timestamp()+interval '1 day') RETURNING id",[HOST]);
    await expect(as("authenticated",HOST,"UPDATE public.sessions SET start_at=clock_timestamp()+interval '1 day' WHERE id=$1",[extra.rows[0].id])).rejects.toThrow(/MEMBERSHIP_REQUIRED/i);
    await expect(as("authenticated",HOST,"UPDATE public.sessions SET status='scheduled' WHERE id=$1",[extra.rows[1].id])).rejects.toThrow(/MEMBERSHIP_REQUIRED/i);
    expect(await count()).toBe(2);
  });

  it("enforces the receiving host's cap on service-role transfers", async () => {
    await seed(HOST); await seed(OTHER,1);
    const row = await db.query<{ id: string }>("SELECT id FROM public.sessions WHERE host_id=$1",[OTHER]);
    await expect(as("service_role",null,"UPDATE public.sessions SET host_id=$1 WHERE id=$2",[HOST,row.rows[0].id])).rejects.toThrow(/MEMBERSHIP_REQUIRED/i);
    expect(await count(HOST)).toBe(2);
    expect(await count(OTHER)).toBe(1);
  });

  it("prevents direct service-role inserts from bypassing the host's cap", async () => {
    await seed();
    await expect(as("service_role",null,"INSERT INTO public.sessions(host_id,title,start_at) VALUES ($1,'service',clock_timestamp()+interval '1 day')",[HOST])).rejects.toThrow(/MEMBERSHIP_REQUIRED/i);
  });

  it("rolls back an over-limit multirow insert as a whole", async () => {
    await expect(as("authenticated", HOST, "INSERT INTO public.sessions(host_id,title,start_at) VALUES ($1,'a',clock_timestamp()+interval '1 day'),($1,'b',clock_timestamp()+interval '2 days'),($1,'c',clock_timestamp()+interval '3 days')", [HOST])).rejects.toThrow(/MEMBERSHIP_REQUIRED/i);
    expect(await count()).toBe(0);
    expect((await db.query("SELECT * FROM public.fixture_session_side_effect")).rows).toHaveLength(0);
  });

  it("preserves one valid recurrence and its ON CONFLICT retry at the cap", async () => {
    const parent = (await as<{ id: string }>("authenticated",HOST,"INSERT INTO public.sessions(host_id,title,start_at,end_at) VALUES ($1,'parent',clock_timestamp()+interval '1 day',clock_timestamp()+interval '1 day 1 hour') RETURNING id",[HOST]))[0].id;
    const starts = ["2098-01-01T00:00:00Z"];
    expect(await as("authenticated",HOST,"SELECT * FROM public.create_session_series($1,$2::timestamptz[])",[parent,starts])).toHaveLength(1);
    expect(await count()).toBe(2);
    expect(await as("authenticated",HOST,"SELECT * FROM public.create_session_series($1,$2::timestamptz[])",[parent,starts])).toHaveLength(0);
  });

  it("rolls back an over-limit recurrence batch and allows a premium batch", async () => {
    const parent = (await as<{ id: string }>("authenticated",HOST,"INSERT INTO public.sessions(host_id,title,start_at,end_at) VALUES ($1,'parent',clock_timestamp()+interval '1 day',clock_timestamp()+interval '1 day 1 hour') RETURNING id",[HOST]))[0].id;
    const starts = ["2098-01-01T00:00:00Z", "2098-01-08T00:00:00Z"];
    await expect(as("authenticated",HOST,"SELECT * FROM public.create_session_series($1,$2::timestamptz[])",[parent,starts])).rejects.toThrow(/MEMBERSHIP_REQUIRED/i);
    expect(await count()).toBe(1);
    expect((await db.query("SELECT * FROM public.session_participants")).rows).toHaveLength(0);
    await membership("plus","active",null);
    expect(await as("authenticated",HOST,"SELECT * FROM public.create_session_series($1,$2::timestamptz[])",[parent,starts])).toHaveLength(2);
  });

  it("fails closed and rolls back if private membership resolution fails", async () => {
    await membership("free","active",null);
    await db.exec(`ALTER TABLE public.memberships RENAME TO memberships_fault_test;
      CREATE FUNCTION public.raise_membership_fault() RETURNS boolean LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'membership read failed'; END $$;
      CREATE VIEW public.memberships AS SELECT * FROM public.memberships_fault_test WHERE public.raise_membership_fault();`);
    try {
      await expect(direct()).rejects.toThrow(/membership read failed/i);
      expect((await db.query("SELECT * FROM public.sessions")).rows).toHaveLength(0);
      expect((await db.query("SELECT * FROM public.fixture_session_side_effect")).rows).toHaveLength(0);
    } finally {
      await db.exec("DROP VIEW public.memberships; DROP FUNCTION public.raise_membership_fault(); ALTER TABLE public.memberships_fault_test RENAME TO memberships");
    }
  });

  it("fails a contested host lock promptly and rolls back the insertion", async () => {
    const definition = (await db.query<{ source: string }>("SELECT pg_get_functiondef('public._try_host_session_cap_lock(uuid)'::regprocedure) AS source")).rows[0].source;
    await db.exec("CREATE OR REPLACE FUNCTION public._try_host_session_cap_lock(p_host uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT false $$");
    try {
      let failure: unknown;
      try { await direct(); } catch (error) { failure = error; }
      expect(failure).toMatchObject({ code: "55P03" });
      expect((failure as Error).message).toMatch(/HOST_CAP_BUSY_RETRY/i);
      expect(await count()).toBe(0);
      expect((await db.query("SELECT * FROM public.fixture_session_side_effect")).rows).toHaveLength(0);
    } finally { await db.exec(definition); }
  });

  it("acquires old and new host locks in deterministic order for a transfer", async () => {
    await seed(OTHER,1);
    const row = (await db.query<{ id: string }>("SELECT id FROM public.sessions WHERE host_id=$1",[OTHER])).rows[0].id;
    const definition = (await db.query<{ source: string }>("SELECT pg_get_functiondef('public._try_host_session_cap_lock(uuid)'::regprocedure) AS source")).rows[0].source;
    await db.exec(`CREATE TABLE public.fixture_host_lock_order(host_id uuid);
      CREATE OR REPLACE FUNCTION public._try_host_session_cap_lock(p_host uuid) RETURNS boolean LANGUAGE plpgsql AS $$
      BEGIN INSERT INTO public.fixture_host_lock_order VALUES ($1); RETURN true; END $$;`);
    try {
      await as("service_role",null,"UPDATE public.sessions SET host_id=$1 WHERE id=$2",[HOST,row]);
      const attempts = await db.query<{ host_id: string }>("SELECT host_id FROM public.fixture_host_lock_order");
      expect(attempts.rows.map((r) => r.host_id)).toEqual([HOST,OTHER]);
    } finally { await db.exec(definition); await db.exec("DROP TABLE public.fixture_host_lock_order"); }
  });

  it("resolves membership after acquiring the host lock", async () => {
    await seed(); await membership("plus","active","2099-01-01T00:00:00Z");
    const definition = (await db.query<{ source: string }>("SELECT pg_get_functiondef('public._try_host_session_cap_lock(uuid)'::regprocedure) AS source")).rows[0].source;
    await db.exec(`CREATE OR REPLACE FUNCTION public._try_host_session_cap_lock(p_host uuid) RETURNS boolean LANGUAGE plpgsql AS $$
      BEGIN UPDATE public.memberships SET period_end=clock_timestamp()-interval '1 second' WHERE user_id=$1 AND tier='plus'; RETURN true; END $$;`);
    try { await expect(direct()).rejects.toThrow(/MEMBERSHIP_REQUIRED/i); }
    finally { await db.exec(definition); }
  });

  it("fails closed at higher isolation while allowing an unrelated edit", async () => {
    await seed(HOST,1);
    await db.exec("BEGIN ISOLATION LEVEL REPEATABLE READ");
    try { await expect(db.query("INSERT INTO public.sessions(host_id,title,start_at) VALUES ($1,'repeatable',clock_timestamp()+interval '1 day')",[HOST])).rejects.toThrow(/HOST_CAP_READ_COMMITTED_REQUIRED/i); }
    finally { await db.exec("ROLLBACK"); }
    await db.exec("BEGIN ISOLATION LEVEL REPEATABLE READ");
    try { await db.query("UPDATE public.sessions SET title='safe edit' WHERE host_id=$1",[HOST]); await db.exec("COMMIT"); }
    catch (error) { await db.exec("ROLLBACK"); throw error; }
  });

  it("keeps trigger and lock helper private and does not expose another host's membership", async () => {
    await membership("elite","active",null,OTHER);
    const hidden = await as("authenticated",HOST,"SELECT user_id,tier FROM public.memberships WHERE user_id=$1",[OTHER]);
    expect(hidden).toHaveLength(0);
    await expect(as("authenticated",HOST,"INSERT INTO public.sessions(host_id,title,start_at) VALUES ($1,'other',clock_timestamp()+interval '1 day')",[OTHER])).rejects.toThrow(/row.level security/i);
    for (const signature of ["public.lock_free_host_session_cap()", "public.enforce_free_host_session_cap()", "public._try_host_session_cap_lock(uuid)"]) {
      for (const role of ["anon","authenticated","service_role"]) {
        const result = await db.query<{ allowed: boolean }>("SELECT has_function_privilege($1,$2,'EXECUTE') AS allowed",[role,signature]);
        expect(result.rows[0].allowed).toBe(false);
      }
    }
  });
});
