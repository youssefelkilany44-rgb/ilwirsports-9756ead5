// @vitest-environment node
// 021 T060 / FR-047 (SES-FR-08 host action persistence and denied actor; PIP 03:S2.4 host-side writes). Shipped bodies on
// PGlite: decide_session_access_request_with_audit (20260703154524, whole file), cancel_session_with_audit (20260823190000,
// whole file), update_session_privacy_with_audit and update_session_sport_settings_with_audit (20260703160642, function
// bodies extracted byte-for-byte). Each action is run as the host and as a non-host. "Survives reload" is a fresh read.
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
const F_IS_HOST = "20260603053807_3f530cbf-6b92-49ae-98d3-e955d6b4cd6d.sql";
const F_DECIDE = "20260703154524_7b82358a-5db6-4cf3-a1e1-d59926f116d0.sql";
const F_HOST_SETTINGS = "20260703160642_5ce2addc-d3a7-4927-a052-1af6c81e1735.sql";
const F_CANCEL = "20260823190000_session_cancel_refund_ledger.sql";
const F_PRIVACY_CAST_FIX = "20261207220000_update_session_privacy_visibility_enum_cast.sql";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const HOST = id(1);
const P1 = id(2);
const P2 = id(3);
const CLUB = id(50);
const S1 = id(101);
const S2 = id(102);
const S3 = id(103);
const REQ1 = id(201);

let db: PGlite;

async function as(uid: string, sql: string): Promise<any[]> {
  await db.exec(`SELECT set_config('test.uid', '${uid}', false);`);
  await db.exec("SET ROLE authenticated;");
  try {
    return (await db.query(sql)).rows as any[];
  } finally {
    await db.exec("RESET ROLE;");
  }
}
async function reqStatus(reqId: string) {
  return (await db.query<{ status: string; decided_by: string | null }>(
    `SELECT status, decided_by FROM public.session_access_requests WHERE id = '${reqId}';`,
  )).rows[0];
}
async function auditCount(reqId: string, action?: string): Promise<number> {
  const extra = action ? ` AND action = '${action}'` : "";
  return Number((await db.query<{ n: string | number }>(
    `SELECT count(*) AS n FROM public.session_access_request_audit WHERE request_id = '${reqId}'${extra};`,
  )).rows[0].n);
}
async function logCount(sessionId: string, field: string): Promise<number> {
  return Number((await db.query<{ n: string | number }>(
    `SELECT count(*) AS n FROM public.session_change_log WHERE session_id = '${sessionId}' AND field = '${field}';`,
  )).rows[0].n);
}
async function sessionRow(sessionId: string) {
  return (await db.query<{ visibility: string; club_id: string | null; sport_settings: unknown; status: string }>(
    `SELECT visibility::text AS visibility, club_id, sport_settings, status::text AS status FROM public.sessions WHERE id = '${sessionId}';`,
  )).rows[0];
}

async function seed(): Promise<void> {
  await db.exec(`
    TRUNCATE public.session_change_log, public.session_access_request_audit, public.session_access_requests, public.sessions CASCADE;
    INSERT INTO public.sessions (id, host_id, title, visibility, club_id, sport_settings, status, fee_cents) VALUES
      ('${S1}', '${HOST}', 'Night game', 'public', NULL, '{}'::jsonb, 'scheduled', 0),
      ('${S2}', '${HOST}', 'To cancel', 'public', NULL, '{}'::jsonb, 'scheduled', 0),
      ('${S3}', '${HOST}', 'Non-host cancel target', 'public', NULL, '{}'::jsonb, 'scheduled', 0);
    INSERT INTO public.session_access_requests (id, session_id, user_id, status) VALUES ('${REQ1}', '${S1}', '${P1}', 'pending');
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
    CREATE TYPE public.session_visibility AS ENUM ('public', 'private', 'club', 'unlisted');
    CREATE TYPE public.session_status AS ENUM ('scheduled', 'live', 'completed', 'cancelled');
    CREATE TABLE public.sessions (
      id uuid PRIMARY KEY, host_id uuid NOT NULL, title text NOT NULL,
      visibility public.session_visibility NOT NULL DEFAULT 'public', club_id uuid,
      sport_settings jsonb NOT NULL DEFAULT '{}'::jsonb, status public.session_status NOT NULL DEFAULT 'scheduled',
      fee_cents integer NOT NULL DEFAULT 0
    );
    CREATE TABLE public.session_access_requests (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), session_id uuid NOT NULL REFERENCES public.sessions(id) ON DELETE CASCADE,
      user_id uuid NOT NULL, status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','cancelled')),
      message text, created_at timestamptz NOT NULL DEFAULT now(), decided_at timestamptz, decided_by uuid,
      UNIQUE (session_id, user_id)
    );
    CREATE TABLE public.session_change_log (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), session_id uuid NOT NULL REFERENCES public.sessions(id) ON DELETE CASCADE,
      actor_id uuid NOT NULL, field text NOT NULL, prev_value text, new_value text, summary text NOT NULL,
      priority text NOT NULL DEFAULT 'low' CHECK (priority IN ('low','medium','high')), created_at timestamptz NOT NULL DEFAULT now()
    );
  `);
  await db.exec(extract(F_IS_HOST, /CREATE OR REPLACE FUNCTION public\.is_session_host\(_session_id uuid, _user_id uuid\)[\s\S]*?\$\$;/, "is_session_host"));
  await db.exec(migration(F_DECIDE));
  await db.exec(extract(F_HOST_SETTINGS, /CREATE OR REPLACE FUNCTION public\.update_session_sport_settings_with_audit\([\s\S]*?\$\$;/, "sport settings fn"));
  await db.exec(extract(F_HOST_SETTINGS, /GRANT EXECUTE ON FUNCTION public\.update_session_sport_settings_with_audit\(uuid, jsonb\) TO authenticated;/, "sport settings grant"));
  await db.exec(extract(F_HOST_SETTINGS, /CREATE OR REPLACE FUNCTION public\.update_session_privacy_with_audit\([\s\S]*?\$\$;/, "privacy fn"));
  await db.exec(extract(F_HOST_SETTINGS, /GRANT EXECUTE ON FUNCTION public\.update_session_privacy_with_audit\(uuid, text, uuid, boolean, boolean\) TO authenticated;/, "privacy grant"));
  await db.exec(migration(F_PRIVACY_CAST_FIX));
  await db.exec(migration(F_CANCEL));
}, 60_000);
beforeEach(async () => { await seed(); });
afterAll(async () => { await db?.close(); });

describe("VER sessions T060 — join-request decisions (SES-FR-08)", () => {
  it("the host approves a pending request once; the decision survives a reload and writes one audit row", async () => {
    const first = (await as(HOST, `SELECT public.decide_session_access_request_with_audit('${REQ1}'::uuid, 'approved') AS r;`))[0].r;
    expect(first).toMatchObject({ ok: true, changed: true, previous_status: "pending", new_status: "approved" });
    expect(await reqStatus(REQ1)).toEqual({ status: "approved", decided_by: HOST });
    expect(await auditCount(REQ1, "approve")).toBe(1);
  });

  it("repeating the host's decision changes nothing and writes no second audit row", async () => {
    await as(HOST, `SELECT public.decide_session_access_request_with_audit('${REQ1}'::uuid, 'approved') AS r;`);
    const again = (await as(HOST, `SELECT public.decide_session_access_request_with_audit('${REQ1}'::uuid, 'rejected') AS r;`))[0].r;
    expect(again).toMatchObject({ changed: false, new_status: "approved" });
    expect(await reqStatus(REQ1)).toEqual({ status: "approved", decided_by: HOST });
    expect(await auditCount(REQ1)).toBe(1);
  });

  it("a non-host decision is refused, and the request stays pending with no audit row", async () => {
    await expect(as(P2, `SELECT public.decide_session_access_request_with_audit('${REQ1}'::uuid, 'approved') AS r;`)).rejects.toThrow(/not_host/);
    expect((await reqStatus(REQ1)).status).toBe("pending");
    expect(await auditCount(REQ1)).toBe(0);
  });

  it("an unknown decision value is refused before any row is touched", async () => {
    await expect(as(HOST, `SELECT public.decide_session_access_request_with_audit('${REQ1}'::uuid, 'maybe') AS r;`)).rejects.toThrow(/invalid_decision/);
    expect((await reqStatus(REQ1)).status).toBe("pending");
  });
});

describe("VER sessions T060 — host settings and cancel (SES-FR-08)", () => {
  it("the host links the session to a club once, the link survives a reload, and a repeat changes nothing", async () => {
    const first = (await as(HOST, `SELECT public.update_session_privacy_with_audit('${S1}'::uuid, NULL, '${CLUB}'::uuid, false, true) AS r;`))[0].r;
    expect(first).toEqual({ changed: true });
    expect((await sessionRow(S1)).club_id).toBe(CLUB);
    expect(await logCount(S1, "club_id")).toBe(1);
    const again = (await as(HOST, `SELECT public.update_session_privacy_with_audit('${S1}'::uuid, NULL, '${CLUB}'::uuid, false, true) AS r;`))[0].r;
    expect(again).toEqual({ changed: false });
    expect(await logCount(S1, "club_id")).toBe(1);
  });

  it("a non-host privacy change is refused and the session is unchanged", async () => {
    await expect(as(P1, `SELECT public.update_session_privacy_with_audit('${S1}'::uuid, 'private', NULL, true, false) AS r;`))
      .rejects.toThrow(/Only the host can edit privacy/);
    expect((await sessionRow(S1)).visibility).toBe("public");
    expect(await logCount(S1, "visibility")).toBe(0);
  });

  // FIXED (SES-FR-08 host action persistence). The shipped body assigned the text parameter straight into the
  // session_visibility enum column and PostgreSQL rejected the UPDATE (42804). 20261207220000 replaces the function
  // with `_visibility::public.session_visibility`; this suite now loads that fix and the host change persists.
  it("the host's visibility change persists once and writes one change-log row (SES-FR-08 fixed)", async () => {
    const result = (await as(HOST, `SELECT public.update_session_privacy_with_audit('${S1}'::uuid, 'private', NULL, true, false) AS r;`))[0].r;
    expect(result).toEqual({ changed: true });
    expect((await sessionRow(S1)).visibility).toBe("private");
    expect(await logCount(S1, "visibility")).toBe(1);
  });

  it("the host's sport-settings change persists once; a repeat changes nothing; a non-host change is refused", async () => {
    const first = (await as(HOST, `SELECT public.update_session_sport_settings_with_audit('${S1}'::uuid, '{"format":"5v5"}'::jsonb) AS r;`))[0].r;
    expect(first).toMatchObject({ changed: true });
    expect((await sessionRow(S1)).sport_settings).toEqual({ format: "5v5" });
    const again = (await as(HOST, `SELECT public.update_session_sport_settings_with_audit('${S1}'::uuid, '{"format":"5v5"}'::jsonb) AS r;`))[0].r;
    expect(again).toEqual({ changed: false });
    expect(await logCount(S1, "sport_settings")).toBe(1);
    await expect(as(P1, `SELECT public.update_session_sport_settings_with_audit('${S1}'::uuid, '{"format":"7v7"}'::jsonb) AS r;`))
      .rejects.toThrow(/Only the host can edit settings/);
  });

  it("the host's cancel persists once and a repeat reports already cancelled; a non-host cancel is refused", async () => {
    const first = (await as(HOST, `SELECT public.cancel_session_with_audit('${S2}'::uuid) AS r;`))[0].r;
    expect(first).toMatchObject({ changed: true, prev_status: "scheduled", refunds_owed: 0 });
    expect((await sessionRow(S2)).status).toBe("cancelled");
    const again = (await as(HOST, `SELECT public.cancel_session_with_audit('${S2}'::uuid) AS r;`))[0].r;
    expect(again).toMatchObject({ changed: false, alreadyCancelled: true });
    expect(await logCount(S2, "status")).toBe(1);
    await expect(as(P1, `SELECT public.cancel_session_with_audit('${S3}'::uuid) AS r;`)).rejects.toThrow(/Only the host can cancel/);
    expect((await sessionRow(S3)).status).toBe("scheduled");
  });
});
