// @vitest-environment node
// Disposable, single-connection PostgreSQL engine evidence; not a race proof.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const session = "11111111-1111-4111-8111-111111111111";
const host = "22222222-2222-4222-8222-222222222222";
const player = "33333333-3333-4333-8333-333333333333";
const first = "44444444-4444-4444-8444-444444444444";
const second = "55555555-5555-4555-8555-555555555555";
const hostRow = "66666666-6666-4666-8666-666666666666";
const firstRow = "00000000-0000-4000-8000-000000000001";
const secondRow = "00000000-0000-4000-8000-000000000002";
const migration = "supabase/migrations/20261101113000_session_host_seat_safe.sql";
let db: PGlite;
let originalTriggerAcl: string | null;

function functionSql(source: string, name: string): string {
  const start = source.indexOf(`CREATE OR REPLACE FUNCTION public.${name}(`);
  if (start < 0) throw new Error(`Missing real function ${name}`);
  const end = source.indexOf("$$;", start);
  if (end < 0) throw new Error(`Missing terminator for ${name}`);
  return source.slice(start, end + 3);
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
      SELECT nullif(current_setting('test.uid', true), '')::uuid $$;
    CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$
      SELECT coalesce(nullif(current_setting('test.role', true), ''), 'service_role') $$;
    CREATE TYPE public.app_role AS ENUM ('admin');
    CREATE TYPE public.participant_status AS ENUM ('joined','waitlist','left','kicked','attended');
    CREATE TYPE public.session_visibility AS ENUM ('public','private','club','unlisted');
    CREATE TABLE public.sessions (
      id uuid PRIMARY KEY, host_id uuid NOT NULL, include_host boolean NOT NULL DEFAULT true,
      capacity integer NOT NULL, status text NOT NULL DEFAULT 'scheduled', end_at timestamptz,
      visibility public.session_visibility DEFAULT 'public', access text DEFAULT 'open',
      club_id uuid, gender text DEFAULT 'any', joins_locked boolean DEFAULT false
    );
    CREATE TABLE public.session_participants (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), session_id uuid NOT NULL REFERENCES public.sessions(id) ON DELETE CASCADE,
      user_id uuid NOT NULL, status public.participant_status NOT NULL DEFAULT 'joined',
      joined_at timestamptz NOT NULL DEFAULT now(), attended_at timestamptz, promoted_at timestamptz,
      venue_type_at_attended text, weather_tone_at_attended text, UNIQUE(session_id,user_id)
    );
    CREATE TABLE public.attendance_audit_log (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      participant_id uuid NOT NULL REFERENCES public.session_participants(id) ON DELETE CASCADE
    );
    CREATE TABLE public.attendance_qr_challenges (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      participant_id uuid NOT NULL REFERENCES public.session_participants(id) ON DELETE CASCADE
    );
    CREATE TABLE public.profiles (id uuid PRIMARY KEY, gender text, phone text);
    CREATE TABLE public.session_access_requests (session_id uuid, user_id uuid, status text);
    CREATE FUNCTION public.has_role(uuid, public.app_role) RETURNS boolean LANGUAGE sql AS $$ SELECT false $$;
    CREATE FUNCTION public.is_club_member(uuid, uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT false $$;
    CREATE FUNCTION public.has_session_invite(uuid, uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT false $$;
    CREATE FUNCTION public.is_session_host(uuid, uuid) RETURNS boolean LANGUAGE sql AS $$
      SELECT EXISTS(SELECT 1 FROM public.sessions WHERE id=$1 AND host_id=$2) $$;
    GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
  `);
  const guard = readFileSync("supabase/migrations/20260918140000_participant_enrichment_write_once.sql", "utf8");
  await db.exec(functionSql(guard, "guard_session_participant_update"));
  await db.exec(`CREATE TRIGGER guard_session_participant_update BEFORE UPDATE ON public.session_participants
    FOR EACH ROW EXECUTE FUNCTION public.guard_session_participant_update()`);
  await db.exec(readFileSync("src/test/fixtures/join_session.live-2026-10-20.sql", "utf8"));
  const promotion = readFileSync("supabase/migrations/20261028130000_waitlist_promotion_prompt.sql", "utf8");
  await db.exec(functionSql(promotion, "promote_waitlist"));
  await db.exec(functionSql(promotion, "promote_next_waitlist_player"));
  originalTriggerAcl = (await db.query<{ acl: string | null }>(
    "SELECT proacl::text AS acl FROM pg_proc WHERE oid='public.promote_waitlist()'::regprocedure",
  )).rows[0].acl;
  await db.exec(`CREATE TRIGGER session_participants_promote AFTER DELETE OR UPDATE OF status ON public.session_participants
    FOR EACH ROW EXECUTE FUNCTION public.promote_waitlist()`);
  await db.exec(readFileSync("supabase/migrations/20261028110000_session_include_host_seat.sql", "utf8"));
  if (existsSync(migration)) await db.exec(readFileSync(migration, "utf8"));
});

beforeEach(async () => {
  await db.exec(`RESET ROLE; TRUNCATE public.attendance_audit_log, public.attendance_qr_challenges,
    public.session_participants, public.sessions CASCADE;
    INSERT INTO public.sessions(id,host_id,include_host,capacity,status,end_at)
    VALUES ('${session}','${host}',false,2,'scheduled',now()+interval '2 hours');`);
});
afterAll(async () => { await db?.close(); });

async function seat(user: string, status = "joined", id?: string, time = "2026-01-01T00:00:00Z") {
  await db.query("INSERT INTO public.session_participants(id,session_id,user_id,status,joined_at) VALUES (coalesce($1::uuid,gen_random_uuid()),$2,$3,$4::public.participant_status,$5::timestamptz)", [id ?? null, session, user, status, time]);
}
async function flip(include: boolean, actor = host) {
  await db.exec("SET ROLE service_role");
  try {
    return (await db.query<{ changed: boolean; seated: boolean }>(
      "SELECT * FROM public.set_session_include_host($1,$2,$3)", [session, include, actor],
    )).rows[0];
  } finally { await db.exec("RESET ROLE"); }
}
async function rows() {
  return (await db.query<{ id: string; user_id: string; status: string; promoted_at: string | null }>(
    "SELECT id,user_id,status::text,promoted_at FROM public.session_participants WHERE session_id=$1 ORDER BY user_id", [session],
  )).rows;
}
async function flags() {
  return (await db.query<{ include_host: boolean }>("SELECT include_host FROM public.sessions WHERE id=$1", [session])).rows[0].include_host;
}
async function countSeats() {
  return (await db.query<{ count: number }>("SELECT count(*)::int AS count FROM public.session_participants WHERE session_id=$1 AND status IN ('joined','attended')", [session])).rows[0].count;
}

describe.sequential("host seat and safe waitlist transition", () => {
  it("seats an eligible host once and makes repeats no-ops", async () => {
    await seat(player);
    expect(await flip(true)).toEqual({ changed: true, seated: true });
    expect(await countSeats()).toBe(2);
    expect(await flip(true)).toEqual({ changed: false, seated: true });
    expect(await countSeats()).toBe(2);
  });

  it("waitlists rather than overfills a full session", async () => {
    await db.query("UPDATE public.sessions SET capacity=1 WHERE id=$1", [session]);
    await seat(player);
    expect(await flip(true)).toEqual({ changed: true, seated: false });
    expect((await rows()).find((r) => r.user_id === host)?.status).toBe("waitlist");
    expect(await countSeats()).toBe(1);
  });

  it("does not jump an existing host waitlist or re-admit a kicked host", async () => {
    await seat(host, "waitlist", hostRow);
    expect(await flip(true)).toEqual({ changed: true, seated: false });
    expect((await rows())[0].status).toBe("waitlist");
    await db.query("UPDATE public.sessions SET include_host=false WHERE id=$1", [session]);
    await db.query("UPDATE public.session_participants SET status='kicked' WHERE id=$1", [hostRow]);
    await expect(flip(true)).rejects.toThrow(/removed|kicked/i);
    expect(await flags()).toBe(false);
  });

  it.each(["cancelled", "completed", "ended"])("does not seat a host into a %s session", async (status) => {
    await db.query("UPDATE public.sessions SET status=$2 WHERE id=$1", [session, status]);
    await expect(flip(true)).rejects.toThrow(/SESSION_CLOSED/i);
    expect(await flags()).toBe(false);
    expect(await rows()).toHaveLength(0);
  });

  it("does not seat a host after end time", async () => {
    await db.query("UPDATE public.sessions SET end_at=now()-interval '1 second' WHERE id=$1", [session]);
    await expect(flip(true)).rejects.toThrow(/SESSION_CLOSED/i);
    expect(await flags()).toBe(false);
  });

  it("matches canonical join's treatment of a missing end time", async () => {
    await db.query("UPDATE public.sessions SET end_at=NULL WHERE id=$1", [session]);
    expect(await flip(true)).toEqual({ changed: true, seated: true });
    expect(await countSeats()).toBe(1);
  });

  it("retains a joined host row and its real cascade references on leaving", async () => {
    await db.query("UPDATE public.sessions SET include_host=true WHERE id=$1", [session]);
    await seat(host, "joined", hostRow);
    await db.query("INSERT INTO public.attendance_audit_log(participant_id) VALUES ($1)", [hostRow]);
    await db.query("INSERT INTO public.attendance_qr_challenges(participant_id) VALUES ($1)", [hostRow]);
    expect(await flip(false)).toEqual({ changed: true, seated: false });
    expect((await rows())[0]).toMatchObject({ id: hostRow, status: "left" });
    expect((await db.query("SELECT * FROM public.attendance_audit_log WHERE participant_id=$1", [hostRow])).rows).toHaveLength(1);
    expect((await db.query("SELECT * FROM public.attendance_qr_challenges WHERE participant_id=$1", [hostRow])).rows).toHaveLength(1);
    expect(await flip(false)).toEqual({ changed: false, seated: false });
  });

  it("preserves an attended host and truthfully reports the seat remains occupied", async () => {
    await db.query("UPDATE public.sessions SET include_host=true WHERE id=$1", [session]);
    await seat(host, "attended", hostRow);
    expect(await flip(false)).toEqual({ changed: true, seated: true });
    expect((await rows())[0]).toMatchObject({ id: hostRow, status: "attended" });
    expect(await countSeats()).toBe(1);
  });

  it("removes a waitlisted host without promoting anyone", async () => {
    await db.query("UPDATE public.sessions SET include_host=true WHERE id=$1", [session]);
    await seat(host, "waitlist", hostRow);
    await seat(first, "waitlist", firstRow);
    expect(await flip(false)).toEqual({ changed: true, seated: false });
    const result = await rows();
    expect(result.find((r) => r.user_id === host)?.status).toBe("left");
    expect(result.find((r) => r.user_id === first)?.status).toBe("waitlist");
  });

  it("promotes exactly one oldest waitlister using participant id to break ties", async () => {
    await db.query("UPDATE public.sessions SET include_host=true, capacity=1 WHERE id=$1", [session]);
    await seat(host, "joined", hostRow);
    await seat(second, "waitlist", secondRow);
    await seat(first, "waitlist", firstRow);
    await flip(false);
    const result = await rows();
    expect(result.find((r) => r.user_id === first)).toMatchObject({ status: "joined", promoted_at: expect.anything() });
    expect(result.find((r) => r.user_id === second)?.status).toBe("waitlist");
    expect(await countSeats()).toBe(1);
    await db.query("SELECT public.promote_next_waitlist_player($1)", [session]);
    expect(await countSeats()).toBe(1);
    expect((await rows()).find((r) => r.user_id === second)?.status).toBe("waitlist");
  });

  it("does not promote a second waiter for one release when another seat was already free", async () => {
    await db.query("UPDATE public.sessions SET capacity=3 WHERE id=$1", [session]);
    await seat(player, "joined");
    await seat(first, "waitlist", firstRow);
    await seat(second, "waitlist", secondRow);
    // Mirrors RSVP/leave: row-trigger promotion followed by the separate RPC.
    await db.query("UPDATE public.session_participants SET status='left' WHERE user_id=$1", [player]);
    await db.query("SELECT public.promote_next_waitlist_player($1)", [session]);
    expect((await rows()).find((r) => r.user_id === first)?.status).toBe("joined");
    expect((await rows()).find((r) => r.user_id === second)?.status).toBe("waitlist");
    expect(await countSeats()).toBe(1);
  });

  it.each(["cancelled", "completed", "ended"])("does not auto-promote on a direct leave in a %s session", async (status) => {
    await seat(player);
    await seat(first, "waitlist", firstRow);
    await db.query("UPDATE public.sessions SET status=$2 WHERE id=$1", [session, status]);
    await db.query("UPDATE public.session_participants SET status='left' WHERE user_id=$1", [player]);
    expect((await rows()).find((r) => r.user_id === first)?.status).toBe("waitlist");
  });

  it("does not auto-promote when the session has no valid end time", async () => {
    await seat(player);
    await seat(first, "waitlist", firstRow);
    await db.query("UPDATE public.sessions SET end_at=NULL WHERE id=$1", [session]);
    await db.query("UPDATE public.session_participants SET status='left' WHERE user_id=$1", [player]);
    expect((await rows()).find((r) => r.user_id === first)?.status).toBe("waitlist");
  });

  it("fails the whole leave with a retryable error if the session row cannot be locked", async () => {
    await seat(player);
    await seat(first, "waitlist", firstRow);
    await db.exec(`ALTER TABLE public.sessions RENAME TO sessions_lock_test;
      CREATE FUNCTION public.raise_session_lock_unavailable() RETURNS boolean LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'simulated lock conflict' USING ERRCODE='55P03'; END $$;
      CREATE VIEW public.sessions AS SELECT * FROM public.sessions_lock_test WHERE public.raise_session_lock_unavailable();`);
    try {
      let failure: unknown;
      try { await db.query("UPDATE public.session_participants SET status='left' WHERE user_id=$1", [player]); }
      catch (error) { failure = error; }
      expect(failure).toMatchObject({ code: "55P03" });
      expect((failure as Error).message).toMatch(/SESSION_BUSY_RETRY/i);
      const current = await rows();
      expect(current.find((r) => r.user_id === player)?.status).toBe("joined");
      expect(current.find((r) => r.user_id === first)?.status).toBe("waitlist");
    } finally {
      await db.exec("DROP VIEW public.sessions; DROP FUNCTION public.raise_session_lock_unavailable(); ALTER TABLE public.sessions_lock_test RENAME TO sessions");
    }
  });

  it("retains service-only invocation and rejects a non-host actor", async () => {
    await expect(flip(true, player)).rejects.toThrow(/NOT_SESSION_HOST/);
    for (const role of ["anon", "authenticated", "service_role"]) {
      const allowed = await db.query<{ allowed: boolean }>(
        "SELECT has_function_privilege($1,'public.set_session_include_host(uuid,boolean,uuid)','EXECUTE') AS allowed", [role],
      );
      expect(allowed.rows[0].allowed).toBe(role === "service_role");
    }
    for (const role of ["anon", "authenticated"]) {
      await db.exec(`SET ROLE ${role}`);
      try {
        await expect(db.query("SELECT * FROM public.set_session_include_host($1,true,$2)", [session, host])).rejects.toThrow(/permission denied/i);
      } finally { await db.exec("RESET ROLE"); }
    }
    const acl = await db.query<{ acl: string | null }>(
      "SELECT proacl::text AS acl FROM pg_proc WHERE oid='public.promote_waitlist()'::regprocedure",
    );
    expect(acl.rows[0].acl).toBe(originalTriggerAcl);
  });
});
