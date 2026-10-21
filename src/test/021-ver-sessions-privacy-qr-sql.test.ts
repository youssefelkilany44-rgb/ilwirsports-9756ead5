// @vitest-environment node
// 021 T060 / FR-047 (SES-FR-07 private projections and QR trust; PIP 03:S2.1 and S2.2 grants). Shipped bodies on PGlite:
// the 20260930103000 column allowlist (payment_qr_url and qr_token are not selectable by anon or authenticated), the
// latest get_session_qr_token (20261003104000, host/co-host/admin only), verify_session_qr_token (20260523095859), and
// the attended_at guard trigger (20260918090000). The stub grants UPDATE on session_participants to authenticated, so
// the trigger is the only thing that can refuse a direct attended_at write. The test proves that by a negative control.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";

const MIGRATIONS = new URL("../../supabase/migrations/", import.meta.url);
const migration = (file: string) => readFileSync(new URL(file, MIGRATIONS), "utf8");
function extract(file: string, pattern: RegExp, label: string): string {
  const match = migration(file).match(pattern);
  if (!match) throw new Error(`${label} not found in ${file}`);
  return match[0];
}
const F_PROMOTE_RPC = "20260930103000_session_core_privacy_waitlist.sql";
const F_IS_HOST = "20260603053807_3f530cbf-6b92-49ae-98d3-e955d6b4cd6d.sql";
const F_QR_READ = "20261003104000_presence_attendance.sql";
const F_QR_VERIFY = "20260523095859_828c9937-1790-4fcc-a6e5-ccf929f0d7ca.sql";
const F_ATTEND_GUARD = "20260918090000_attendance_qr_challenge_authority.sql";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const HOST = id(1);
const P1 = id(2);
const CO = id(3);
const CO_REVOKED = id(4);
const S1 = id(101);
const TOKEN = "TOKEN-123";

let db: PGlite;

async function asRole(role: "anon" | "authenticated", uid: string | null, sql: string): Promise<any[]> {
  await db.exec(`SELECT set_config('test.uid', '${uid ?? ""}', false);`);
  await db.exec(`SET ROLE ${role};`);
  try {
    return (await db.query(sql)).rows as any[];
  } finally {
    await db.exec("RESET ROLE;");
  }
}

async function seed(): Promise<void> {
  await db.exec(`
    TRUNCATE public.session_co_hosts, public.session_participants, public.sessions, public.profiles CASCADE;
    INSERT INTO public.profiles (id) VALUES ('${HOST}'), ('${P1}'), ('${CO}'), ('${CO_REVOKED}');
    INSERT INTO public.sessions (id, host_id, title, slug, visibility, capacity, end_at, qr_token, payment_qr_url) VALUES
      ('${S1}', '${HOST}', 'Night game', 'night-game', 'public', 10, now() + interval '1 day', '${TOKEN}', 'https://pay.example/qr.png');
    INSERT INTO public.session_participants (session_id, user_id, status) VALUES ('${S1}', '${P1}', 'joined');
    INSERT INTO public.session_co_hosts (session_id, user_id, granted_by, revoked_at) VALUES
      ('${S1}', '${CO}', '${HOST}', NULL), ('${S1}', '${CO_REVOKED}', '${HOST}', now() - interval '1 hour');
  `);
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.uid', true), '')::uuid $$;
    CREATE TYPE public.app_role AS ENUM ('admin', 'super_admin', 'user');
    CREATE FUNCTION public.has_role(_user_id uuid, _role public.app_role) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
    CREATE TYPE public.participant_status AS ENUM ('joined', 'waitlist', 'left', 'kicked', 'attended');
    CREATE TYPE public.session_status AS ENUM ('scheduled', 'live', 'completed', 'cancelled');
    CREATE TABLE public.profiles (id uuid PRIMARY KEY);
    CREATE TABLE public.sessions (
      id uuid PRIMARY KEY, host_id uuid NOT NULL, title text NOT NULL, slug text, visibility text NOT NULL DEFAULT 'public',
      capacity integer NOT NULL DEFAULT 10, status public.session_status NOT NULL DEFAULT 'scheduled', end_at timestamptz,
      qr_token text UNIQUE, payment_qr_url text
    );
    CREATE UNIQUE INDEX sessions_slug_unique ON public.sessions (slug);
    CREATE TABLE public.session_participants (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), session_id uuid NOT NULL REFERENCES public.sessions(id) ON DELETE CASCADE,
      user_id uuid NOT NULL, status public.participant_status NOT NULL DEFAULT 'joined',
      joined_at timestamptz NOT NULL DEFAULT now(), attended_at timestamptz, UNIQUE (session_id, user_id)
    );
    CREATE TABLE public.session_co_hosts (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), session_id uuid NOT NULL REFERENCES public.sessions(id) ON DELETE CASCADE,
      user_id uuid NOT NULL REFERENCES public.profiles(id), granted_by uuid NOT NULL REFERENCES public.profiles(id),
      created_at timestamptz NOT NULL DEFAULT now(), revoked_at timestamptz NULL
    );
    -- Placeholder so the 20260930 preflight passes; the shipped body replaces it immediately below.
    CREATE FUNCTION public.promote_next_waitlist_player(p_session_id uuid) RETURNS uuid LANGUAGE sql AS $$ SELECT NULL::uuid $$;
    -- Prior state that 20260930 narrows: payment_qr_url was still readable by anon and authenticated.
    GRANT SELECT (id, title, status, visibility, capacity, end_at, payment_qr_url) ON public.sessions TO anon, authenticated;
    -- Lets the trigger, not the ACL, be the refusal under test. UPDATE ... WHERE also needs SELECT on the key columns.
    GRANT SELECT, UPDATE ON public.session_participants TO authenticated;
  `);
  await db.exec(migration(F_PROMOTE_RPC));
  await db.exec(extract(F_IS_HOST, /CREATE OR REPLACE FUNCTION public\.is_session_host\(_session_id uuid, _user_id uuid\)[\s\S]*?\$\$;/, "is_session_host"));
  await db.exec(extract(F_QR_READ, /CREATE OR REPLACE FUNCTION public\.get_session_qr_token\(_session_id uuid\)[\s\S]*?\$\$;/, "get_session_qr_token"));
  await db.exec(extract(F_QR_READ, /REVOKE ALL ON FUNCTION public\.get_session_qr_token\(uuid\) FROM PUBLIC, anon;/, "get_session_qr_token revoke"));
  await db.exec(extract(F_QR_READ, /GRANT EXECUTE ON FUNCTION public\.get_session_qr_token\(uuid\) TO authenticated;/, "get_session_qr_token grant"));
  await db.exec(extract(F_QR_VERIFY, /CREATE OR REPLACE FUNCTION public\.verify_session_qr_token\(_session_id uuid, _token text\)[\s\S]*?\$\$;/, "verify_session_qr_token"));
  await db.exec(extract(F_QR_VERIFY, /REVOKE EXECUTE ON FUNCTION public\.verify_session_qr_token\(uuid, text\) FROM anon, public;/, "verify revoke"));
  await db.exec(extract(F_QR_VERIFY, /GRANT EXECUTE ON FUNCTION public\.verify_session_qr_token\(uuid, text\) TO authenticated;/, "verify grant"));
  await db.exec(extract(F_ATTEND_GUARD, /CREATE OR REPLACE FUNCTION public\.guard_session_participant_attended_at\(\)[\s\S]*?\$\$;/, "attended guard"));
  await db.exec(extract(F_ATTEND_GUARD, /DROP TRIGGER IF EXISTS trg_guard_participant_attended_at[\s\S]*?FOR EACH ROW EXECUTE FUNCTION public\.guard_session_participant_attended_at\(\);/, "attended guard trigger"));
}, 60_000);
beforeEach(async () => {
  await seed();
  await db.exec("SELECT set_config('ilwir.attendance_stamp_authorized', 'off', false);");
});
afterAll(async () => { await db?.close(); });

describe("VER sessions T060 — private projections (SES-FR-07)", () => {
  it("anon cannot read the session QR token or the payment QR column, even on a public session", async () => {
    const grants = (await db.query<{ qr: boolean; pay: boolean }>(
      "SELECT has_column_privilege('anon', 'public.sessions', 'qr_token', 'SELECT') AS qr, " +
        "has_column_privilege('anon', 'public.sessions', 'payment_qr_url', 'SELECT') AS pay;",
    )).rows[0];
    expect(grants).toEqual({ qr: false, pay: false });
    await expect(asRole("anon", null, "SELECT qr_token FROM public.sessions;")).rejects.toThrow(/permission denied/);
    await expect(asRole("anon", null, "SELECT payment_qr_url FROM public.sessions;")).rejects.toThrow(/permission denied/);
  });

  it("a signed-in user reads public session columns but never the private QR columns", async () => {
    expect(await asRole("authenticated", P1, `SELECT id, title FROM public.sessions WHERE id = '${S1}';`))
      .toEqual([{ id: S1, title: "Night game" }]);
    await expect(asRole("authenticated", P1, "SELECT payment_qr_url FROM public.sessions;")).rejects.toThrow(/permission denied/);
    await expect(asRole("authenticated", P1, "SELECT qr_token FROM public.sessions;")).rejects.toThrow(/permission denied/);
  });
});

describe("VER sessions T060 — QR trust (SES-FR-07)", () => {
  it("the host reads the static check-in token only through the server RPC", async () => {
    expect(await asRole("authenticated", HOST, `SELECT public.get_session_qr_token('${S1}'::uuid) AS t;`)).toEqual([{ t: TOKEN }]);
  });

  it("a non-host participant is refused the static token, and an anonymous caller has no EXECUTE on the RPC", async () => {
    await expect(asRole("authenticated", P1, `SELECT public.get_session_qr_token('${S1}'::uuid);`)).rejects.toThrow(/not_authorized/);
    await expect(asRole("anon", null, `SELECT public.get_session_qr_token('${S1}'::uuid);`)).rejects.toThrow(/permission denied/);
  });

  it("an active co-host reads the token, and a revoked co-host is refused", async () => {
    expect(await asRole("authenticated", CO, `SELECT public.get_session_qr_token('${S1}'::uuid) AS t;`)).toEqual([{ t: TOKEN }]);
    await expect(asRole("authenticated", CO_REVOKED, `SELECT public.get_session_qr_token('${S1}'::uuid);`)).rejects.toThrow(/not_authorized/);
  });

  it("the verification RPC accepts the exact token and refuses a wrong one for a signed-in caller; anon has no EXECUTE", async () => {
    expect(await asRole("authenticated", P1, `SELECT public.verify_session_qr_token('${S1}'::uuid, '${TOKEN}') AS ok;`)).toEqual([{ ok: true }]);
    expect(await asRole("authenticated", P1, `SELECT public.verify_session_qr_token('${S1}'::uuid, 'WRONG') AS ok;`)).toEqual([{ ok: false }]);
    await expect(asRole("anon", null, `SELECT public.verify_session_qr_token('${S1}'::uuid, '${TOKEN}');`)).rejects.toThrow(/permission denied/);
  });

  it("attendance cannot be stamped by a direct write: the host and the participant are both refused by the guard", async () => {
    await expect(asRole("authenticated", HOST, `UPDATE public.session_participants SET attended_at = now() WHERE session_id = '${S1}' AND user_id = '${P1}';`))
      .rejects.toThrow(/participant_protected_fields/);
    await expect(asRole("authenticated", P1, `UPDATE public.session_participants SET attended_at = now() WHERE session_id = '${S1}' AND user_id = '${P1}';`))
      .rejects.toThrow(/participant_protected_fields/);
    const row = (await db.query<{ attended_at: unknown }>(`SELECT attended_at FROM public.session_participants WHERE user_id = '${P1}';`)).rows[0];
    expect(row.attended_at).toBeNull();
  });

  it("negative control: the same attended_at write is accepted once the stamp path sets its authorisation flag, so the guard is the gate", async () => {
    await db.exec("SELECT set_config('ilwir.attendance_stamp_authorized', 'on', false);");
    try {
      await db.exec(`UPDATE public.session_participants SET attended_at = now() WHERE session_id = '${S1}' AND user_id = '${P1}';`);
    } finally {
      await db.exec("SELECT set_config('ilwir.attendance_stamp_authorized', 'off', false);");
    }
    const row = (await db.query<{ attended_at: unknown }>(`SELECT attended_at FROM public.session_participants WHERE user_id = '${P1}';`)).rows[0];
    expect(row.attended_at).not.toBeNull();
  });
});
