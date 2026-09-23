/**
 * PGlite-backed semantic verification for the attendance challenge repair.
 *
 * Runs the ACTUAL committed migration bodies (old + repair) against a real
 * Postgres engine and asserts the authority semantics. This is the
 * LOCAL_RUNTIME evidence class: same SQL, real engine — but PGlite is not
 * Supabase (no auth schema, no pgcrypto, no roles), so the harness stubs
 * those seams explicitly and the canonical DISPOSABLE_POSTGRES (docker)
 * suite `attendance-challenge-p1-postgres.test.ts` next to this file
 * re-proves everything without stubs where docker is available.
 *
 * Each `it` maps 1:1 to a transcript line. The transcript is printed by the
 * probe script; the assertions below pin the same expectations in-repo so a
 * regression breaks the suite instead of hiding in a log.
 */
import { describe, expect, it, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const HOST = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const P1 = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const CO = "cccccccc-cccc-cccc-cccc-cccccccccccc";
const OUT = "dddddddd-dddd-dddd-dddd-dddddddddddd";
const SES = "11111111-1111-1111-1111-111111111111";

let db: PGlite;

async function q(sql: string): Promise<any[]> {
  return (await db.query(sql)).rows as any[];
}

async function asUser(uid: string | null, sql: string): Promise<{ ok: boolean; rows?: any[]; err?: string }> {
  await db.exec(`SELECT set_config('ilwir.test_uid', '${uid ?? ""}', false);`);
  try {
    const rows = await q(sql);
    return { ok: true, rows };
  } catch (e) {
    return { ok: false, err: e instanceof Error ? e.message : "non-error" };
  }
}

async function setupLiveSession(): Promise<void> {
  await db.exec("DELETE FROM public.attendance_qr_challenges; DELETE FROM public.session_participants; DELETE FROM public.sessions;");
  await db.exec(
    `INSERT INTO public.sessions (id, host_id, title, start_at, end_at, fee_cents, status, qr_token)
     VALUES ('${SES}', '${HOST}', 'Live', now() - interval '10 minutes', now() + interval '2 hours', 0, 'scheduled', 'LIVE-TOKEN');`,
  );
  await db.exec(
    `INSERT INTO public.session_participants (id, session_id, user_id, status)
     VALUES ('22222222-2222-2222-2222-222222222222', '${SES}', '${P1}', 'joined'),
            ('33333333-3333-3333-3333-333333333333', '${SES}', '${CO}', 'joined');`,
  );
}

async function mintAs(uid: string) {
  const r = await asUser(uid, `SELECT challenge_id::text AS cid, nonce FROM public.mint_attendance_challenge('${SES}');`);
  if (r.ok) {
    // Normalize PGlite's row shape: rows may be objects or arrays.
    r.rows = (r.rows as any[]).map((row: any) =>
      Array.isArray(row) ? { cid: row[0], nonce: row[1] } : row,
    );
    if (!r.rows.length || !(r.rows[0] as any)?.cid) {
      return { ok: false, err: `mint returned no credential rows: ${JSON.stringify(r.rows).slice(0, 160)}` };
    }
  }
  return r;
}

function cred(m: { ok: boolean; rows?: any[]; err?: string }, what: string): { cid: string; nonce: string } {
  if (!m.ok) throw new Error(`${what}: mint refused: ${m.err}`);
  const row = (m.rows as any[])[0] as any;
  if (!row?.cid || !row?.nonce) throw new Error(`${what}: mint row missing credential: ${JSON.stringify(m.rows).slice(0, 160)}`);
  return { cid: String(row.cid), nonce: String(row.nonce) };
}

async function consumeAs(uid: string, cid: string, nonce: string, mode: string | null) {
  return asUser(
    uid,
    `SELECT public.consume_attendance_challenge('${cid}', '${nonce}', ${mode === null ? "NULL" : `'${mode}'`}) AS c;`,
  );
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec("DROP SCHEMA IF EXISTS auth CASCADE; CREATE SCHEMA auth;");
  await db.exec("CREATE TABLE auth.role_setting(v text NOT NULL DEFAULT 'anon');");
  await db.exec("INSERT INTO auth.role_setting(v) VALUES ('anon');");
  await db.exec(
    "CREATE OR REPLACE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$ SELECT v FROM auth.role_setting LIMIT 1 $$;",
  );
  await db.exec(
    "CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT NULLIF(current_setting('ilwir.test_uid', true), '')::uuid $$;",
  );
  await db.exec("CREATE TABLE auth.users (id uuid PRIMARY KEY DEFAULT gen_random_uuid());");
  await db.exec(
    `INSERT INTO auth.users (id) VALUES ('${HOST}'),('${P1}'),('${CO}'),('${OUT}');`,
  );
  await db.exec("CREATE SCHEMA IF NOT EXISTS extensions;");
  await db.exec(
    "CREATE OR REPLACE FUNCTION extensions.gen_random_bytes(n int) RETURNS bytea LANGUAGE sql AS $$ SELECT (gen_random_uuid()::text || gen_random_uuid()::text)::bytea $$;",
  );
  await db.exec(
    "CREATE OR REPLACE FUNCTION extensions.digest(data text, algo text) RETURNS bytea LANGUAGE sql AS $$ SELECT sha256(data::bytea) $$;",
  );
  await db.exec(
    "CREATE OR REPLACE FUNCTION extensions.digest(data bytea, algo text) RETURNS bytea LANGUAGE sql AS $$ SELECT sha256(data) $$;",
  );
  await db.exec(
    "DO $$ BEGIN CREATE TYPE public.app_role AS ENUM ('admin','moderator','organizer','store_manager','tournament_manager'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;",
  );
  await db.exec(
    "DO $$ BEGIN CREATE TYPE public.participant_status AS ENUM ('joined','waitlist','left','kicked','attended'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;",
  );
  await db.exec(`CREATE TABLE public.sessions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), host_id uuid, title text,
    start_at timestamptz, end_at timestamptz, fee_cents integer NOT NULL DEFAULT 0,
    status text NOT NULL DEFAULT 'scheduled', qr_token text);`);
  await db.exec(`CREATE TABLE public.session_participants (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), session_id uuid NOT NULL,
    user_id uuid NOT NULL, status public.participant_status NOT NULL DEFAULT 'joined',
    attended_at timestamptz, moderation_status text NOT NULL DEFAULT 'active');`);
  await db.exec(`CREATE TABLE public.session_co_hosts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), session_id uuid NOT NULL,
    user_id uuid NOT NULL, granted_by uuid, created_at timestamptz NOT NULL DEFAULT now(),
    revoked_at timestamptz NULL);`);
  await db.exec(`CREATE TABLE public.participant_payments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), session_id uuid NOT NULL,
    user_id uuid NOT NULL, status text NOT NULL DEFAULT 'pending');`);
  await db.exec(`CREATE TABLE public.attendance_audit_log (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), session_id uuid, participant_id uuid,
    actor_id uuid, action text, previous_status text, new_status text, note text, source text);`);
  await db.exec(`CREATE OR REPLACE FUNCTION public.is_session_unlocked(_session_id uuid, _user_id uuid)
    RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT EXISTS (SELECT 1 FROM public.sessions s WHERE s.id = _session_id AND s.host_id = _user_id)
      OR EXISTS (SELECT 1 FROM public.session_participants sp JOIN public.sessions s ON s.id = sp.session_id
        WHERE sp.session_id = _session_id AND sp.user_id = _user_id AND sp.status IN ('joined','attended')
        AND COALESCE(sp.moderation_status,'active') = 'active'
        AND (COALESCE(s.fee_cents,0) = 0 OR EXISTS (SELECT 1 FROM public.participant_payments pp
          WHERE pp.session_id = _session_id AND pp.user_id = _user_id AND pp.status = 'approved'))); $$;`);
  await db.exec(`CREATE OR REPLACE FUNCTION public.is_session_host(_session_id uuid, _user_id uuid)
    RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT EXISTS (SELECT 1 FROM public.sessions s WHERE s.id = _session_id AND s.host_id = _user_id); $$;`);
  await db.exec(`CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
    RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT false; $$;`);

  const norm = (sql: string) =>
    sql
      .replace(
        "CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;",
        "-- pgcrypto stubbed above for PGlite",
      )
      .replace(/FROM PUBLIC, anon;/g, "FROM PUBLIC;")
      .replace(/TO authenticated;/g, "TO PUBLIC;");
  const oldChallenge = norm(
    readFileSync("supabase/migrations/20260918090000_attendance_qr_challenge_authority.sql", "utf8"),
  );
  await db.exec(oldChallenge);
  await db.exec(
    "DROP TRIGGER IF EXISTS trg_guard_participant_attended_at ON public.session_participants;",
  );
}, 120_000);

describe("P1-3 repair — the forgery paths close (same engine, same fixtures)", () => {
  it("REPAIR: attended row cannot mint", async () => {
    const norm = (sql: string) =>
      sql
        .replace(/FROM PUBLIC, anon;/g, "FROM PUBLIC;")
        .replace(/TO authenticated;/g, "TO PUBLIC;");
    const repair = norm(
      readFileSync("supabase/migrations/20260923091000_attendance_challenge_p1_repair.sql", "utf8"),
    );
    await db.exec(repair);
    await setupLiveSession();
    await db.exec(
      `UPDATE public.session_participants SET status='attended', attended_at=now() WHERE user_id='${P1}';`,
    );
    const r = await mintAs(P1);
    expect(r.ok).toBe(false);
    expect(r.err).toMatch(/invalid_status_transition/);
  });

  it("REPAIR: future session cannot mint; live session mints; NULL mode refused; co-host scans; replay dies; locked refused", async () => {
    await setupLiveSession();
    // future
    await db.exec(
      `UPDATE public.sessions SET start_at = now() + interval '2 days', end_at = now() + interval '3 days' WHERE id='${SES}';`,
    );
    const fut = await mintAs(P1);
    expect(fut.ok).toBe(false);
    expect(fut.err).toMatch(/checkin_window_closed/);
    await db.exec(
      `UPDATE public.sessions SET start_at = now() - interval '10 minutes', end_at = now() + interval '2 hours' WHERE id='${SES}';`,
    );
    // NULL mode
    const m0 = await mintAs(P1);
    const { cid: cid0, nonce: n0 } = cred(m0, "null-mode setup");
    const nullMode = await consumeAs(P1, cid0, n0, null);
    expect(nullMode.ok).toBe(false);
    expect(nullMode.err).toMatch(/invalid_mode_null/);
    // co-host host_scan works
    await db.exec(`INSERT INTO public.session_co_hosts (session_id, user_id) VALUES ('${SES}', '${CO}');`);
    const m1 = await mintAs(P1);
    const { cid: c1, nonce: nn1 } = cred(m1, "cohost setup");
    const coScan = await consumeAs(CO, c1, nn1, "host_scan");
    expect(coScan.ok).toBe(true);
    expect(JSON.stringify((coScan.rows as any[])[0])).toContain("true");
    // revoked co-host refused — mint as the CO-HOST (still joined; only the
    // scan authority was revoked, not the participation).
    await db.exec(`UPDATE public.session_co_hosts SET revoked_at = now() WHERE user_id='${CO}';`);
    const m2 = await mintAs(CO);
    const { cid: c2, nonce: nn2 } = cred(m2, "revoked setup");
    const revScan = await consumeAs(CO, c2, nn2, "host_scan");
    expect(revScan.ok).toBe(false);
    expect(revScan.err).toMatch(/not_host/);
    // replay dies — fresh participant credential (P1 was attended by the
    // co-host scan above, so mint as the still-joined co-host... but the
    // co-host row is revoked; re-grant a fresh active co-host row first so
    // the fixture stays joined+scannable for the replay pair).
    await db.exec(`UPDATE public.session_co_hosts SET revoked_at = NULL WHERE user_id='${CO}';`);
    const m3 = await mintAs(CO);
    const { cid: c3, nonce: nn3 } = cred(m3, "replay setup");
    const first = await consumeAs(HOST, c3, nn3, "host_scan");
    expect(first.ok).toBe(true);
    const replay = await consumeAs(HOST, c3, nn3, "host_scan");
    expect(replay.ok).toBe(false);
    expect(replay.err).toMatch(/challenge_replayed/);
    // locked (unpaid) participant refused
    await db.exec("DELETE FROM public.attendance_qr_challenges;");
    await db.exec(`UPDATE public.sessions SET fee_cents = 5000 WHERE id='${SES}';`);
    await db.exec(
      `INSERT INTO public.session_participants (id, session_id, user_id, status)
       VALUES ('44444444-4444-4444-4444-444444444444', '${SES}', '${OUT}', 'joined');`,
    );
    const m4 = await mintAs(OUT);
    const { cid: c4, nonce: nn4 } = cred(m4, "locked setup");
    const locked = await consumeAs(HOST, c4, nn4, "host_scan");
    expect(locked.ok).toBe(false);
    expect(locked.err).toMatch(/not_unlocked/);
  });

  it("REPAIR: token accessor — host and active co-host read, outsider refused", async () => {
    await setupLiveSession();
    await db.exec(`INSERT INTO public.session_co_hosts (session_id, user_id) VALUES ('${SES}', '${CO}');`);
    const tH = await asUser(HOST, `SELECT public.get_session_qr_token('${SES}') AS t;`);
    expect(tH.ok).toBe(true);
    const tC = await asUser(CO, `SELECT public.get_session_qr_token('${SES}') AS t;`);
    expect(tC.ok).toBe(true);
    const tO = await asUser(OUT, `SELECT public.get_session_qr_token('${SES}') AS t;`);
    expect(tO.ok).toBe(false);
    expect(tO.err).toMatch(/not_authorized/);
  });
});
